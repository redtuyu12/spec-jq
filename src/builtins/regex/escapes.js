// L70-regex, pattern escapes: what a backslash means outside and inside a character class, in the Oniguruma
// subset jq uses. Sets become class items in a class and class nodes outside one.

import { CP, NAME_OK, SIMPLE_ESCAPES, isDigit, isHexDigit, propertyItems, readGroupName, regexError } from './defs.js';

export function setNode(set, negated) {
  return { t: 'class', negated: false, items: [{ k: negated ? 'negset' : 'set', set }] };
}

export function propNode(items) {
  return { t: 'class', negated: false, items };
}

/** Parses one escape after the backslash; `inClass` selects the class-item result shape. */
export function parseEscape(st, inClass) {
  st.i++; // backslash
  if (st.i >= st.cps.length) throw regexError('end pattern after backslash');
  const cp = st.cps[st.i];
  const ch = String.fromCodePoint(cp);
  if (Object.hasOwn(SIMPLE_ESCAPES, ch)) {
    st.i++;
    return escapeResult(inClass, { t: 'char', cp: SIMPLE_ESCAPES[ch] });
  }
  if (isDigit(cp)) return escapeResult(inClass, digitEscape(st, inClass));
  const handler = ESCAPE_HANDLERS[ch];
  if (handler !== undefined) {
    st.i++;
    return handler(st, inClass);
  }
  st.i++;
  return escapeResult(inClass, { t: 'char', cp });
}

function escapeResult(inClass, node, classCp) {
  if (!inClass) return { node };
  if (node.t === 'char') return { item: { k: 'char', cp: node.cp } };
  if (node.t === 'class') {
    if (node.items.length === 1) return { item: node.items[0] };
    return { item: { k: 'items', items: node.items } };
  }
  return { item: { k: 'char', cp: classCp } };
}

function digitEscape(st, inClass) {
  let digits = '';
  while (st.i < st.cps.length && isDigit(st.cps[st.i]) && digits.length < 3) {
    digits += String.fromCodePoint(st.cps[st.i]);
    st.i++;
  }
  if (inClass) {
    if (/^[0-7]+$/.test(digits)) return { t: 'char', cp: parseInt(digits, 8) };
    st.i -= digits.length - 1;
    return { t: 'char', cp: digits.codePointAt(0) };
  }
  if (digits.startsWith('0')) {
    const oct = /^[0-7]{0,2}/.exec(digits.slice(1))[0];
    return { t: 'char', cp: parseInt('0' + oct, 8) };
  }
  const node = { t: 'numref', digits, value: Number(digits) };
  st.numRefs.push(node);
  return node;
}

function hexEscape(st, inClass) {
  if (st.cps[st.i] === 0x7b) {
    st.i++;
    let hex = '';
    while (st.i < st.cps.length && st.cps[st.i] !== 0x7d) {
      hex += String.fromCodePoint(st.cps[st.i]);
      st.i++;
    }
    if (st.i >= st.cps.length) throw regexError('end pattern in hex escape');
    st.i++;
    const parts = hex.split(/\s+/).filter((s) => s !== '');
    const chars = parts.map((p) => {
      if (!/^[0-9A-Fa-f]+$/.test(p)) throw regexError('invalid hex digit');
      const v = parseInt(p, 16);
      if (v > 0x10ffff) throw regexError('invalid code point');
      return { t: 'char', cp: v };
    });
    if (chars.length === 1) return escapeResult(inClass, chars[0]);
    return escapeResult(inClass, { t: 'nc', child: { t: 'alt', branches: [{ t: 'seq', items: chars }] } });
  }
  let hex = '';
  while (hex.length < 2 && st.i < st.cps.length && isHexDigit(st.cps[st.i])) {
    hex += String.fromCodePoint(st.cps[st.i]);
    st.i++;
  }
  if (hex.length !== 2) throw regexError('invalid hex digit');
  return escapeResult(inClass, { t: 'char', cp: parseInt(hex, 16) });
}

function controlChar(cp) {
  if (cp === 0x3f) return 0x7f;
  if (cp >= 0x40 && cp <= 0x5f) return cp - 0x40;
  if (cp >= 0x60 && cp <= 0x7e) return cp - 0x60;
  throw regexError('invalid control character');
}

function controlEscape(st, inClass) {
  if (st.cps[st.i - 1] === 0x43 && st.cps[st.i] === 0x2d) st.i++;
  if (st.i >= st.cps.length) throw regexError('end pattern at control');
  const cp = st.cps[st.i];
  st.i++;
  return escapeResult(inClass, { t: 'char', cp: controlChar(cp) });
}

function metaEscape(st, inClass) {
  if (st.cps[st.i] !== 0x2d) return escapeResult(inClass, { t: 'char', cp: 0x4d });
  st.i++;
  if (st.i >= st.cps.length) throw regexError('end pattern at meta');
  const cp = st.cps[st.i];
  st.i++;
  return escapeResult(inClass, { t: 'char', cp: cp < 0x80 ? cp | 0x80 : cp });
}

function namedRef(st, inClass) {
  const open = st.cps[st.i];
  if (open !== 0x3c && open !== 0x27) throw regexError('invalid name reference');
  st.i++;
  const name = readGroupName(st, open === 0x3c ? 0x3e : 0x27);
  if (inClass) return { item: { k: 'char', cp: 0x6b } };
  return { node: { t: 'backrefName', name } };
}

function propEscape(st, inClass, negated, letter) {
  if (st.cps[st.i] !== 0x7b) return escapeResult(inClass, { t: 'char', cp: letter });
  st.i++;
  let name = '';
  while (st.i < st.cps.length && st.cps[st.i] !== 0x7d) {
    name += String.fromCodePoint(st.cps[st.i]);
    st.i++;
  }
  if (st.i >= st.cps.length) throw regexError('end pattern in property');
  st.i++;
  const items = propertyItems(name, negated);
  if (inClass) return items.length === 1 ? { item: items[0] } : { item: { k: 'items', items } };
  return { node: propNode(items) };
}

const ESCAPE_HANDLERS = {
  d: (st, inClass) => escapeResult(inClass, setNode('digit', false)),
  D: (st, inClass) => escapeResult(inClass, setNode('digit', true)),
  s: (st, inClass) => escapeResult(inClass, setNode('space', false)),
  S: (st, inClass) => escapeResult(inClass, setNode('space', true)),
  w: (st, inClass) => escapeResult(inClass, setNode('word', false)),
  W: (st, inClass) => escapeResult(inClass, setNode('word', true)),
  x: hexEscape,
  c: controlEscape,
  C: controlEscape,
  M: metaEscape,
  k: namedRef,
  p: (st, inClass) => propEscape(st, inClass, false, 0x70),
  P: (st, inClass) => propEscape(st, inClass, true, 0x50),
  b: (st, inClass) => {
    return inClass ? { item: { k: 'char', cp: 8 } } : { node: { t: 'anchor', kind: 'boundary' } };
  },
  B: (st, inClass) => {
    return inClass ? { item: { k: 'char', cp: 0x42 } } : { node: { t: 'anchor', kind: 'nboundary' } };
  },
  A: (st, inClass) => escapeResult(inClass, { t: 'anchor', kind: 'start' }, 0x41),
  z: (st, inClass) => escapeResult(inClass, { t: 'anchor', kind: 'endStrict' }, 0x7a),
  Z: (st, inClass) => escapeResult(inClass, { t: 'anchor', kind: 'end' }, 0x5a),
  G: (st, inClass) => escapeResult(inClass, { t: 'anchor', kind: 'start' }, 0x47),
  R: (st, inClass) => {
    if (inClass) return { item: { k: 'char', cp: 0x52 } };
    return {
      node: {
        t: 'nc',
        child: {
          t: 'alt',
          branches: [
            { t: 'seq', items: [{ t: 'char', cp: 13 }, { t: 'char', cp: 10 }] },
            { t: 'seq', items: [{ t: 'class', negated: false, items: [{ k: 'range', a: 10, b: 13 }, { k: 'char', cp: 0x85 }, { k: 'char', cp: 0x2028 }, { k: 'char', cp: 0x2029 }] }] },
          ],
        },
      },
    };
  },
  Q: (st, inClass) => {
    if (inClass) return { item: { k: 'char', cp: 0x51 } };
    st.quoting = true;
    return {};
  },
  g: () => {
    throw regexError('group call is not in the documented subset');
  },
};
