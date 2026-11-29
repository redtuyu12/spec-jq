// L70-regex, the pattern parser: an Oniguruma-subset pattern (DESIGN.md "Leaves", L70-regex) read into a small
// tree the emitter (./emit.js) turns into a JavaScript RegExp. The subset is the one jq's manual documents:
// classes with POSIX names and \d \s \w (all Unicode-aware in Oniguruma), \p{...}, anchors, groups of every
// kind, backreferences, quantifiers greedy, lazy and possessive, \Q...\E, and inline options (?i), (?x),
// (?m:...) (line anchors), (?s:...) (dot matches newline). Letters Oniguruma leaves undefined here (\h, \u,
// \y, ...) are the literal letter, as in jq. Subroutine calls \g<name> are refused: JavaScript has no group
// call, and a copy would report the wrong captures.

import { CP, NAME_OK, readGroupName, regexError } from './defs.js';
import { parseEscape } from './escapes.js';
import { parseClass } from './classes.js';

export function parsePattern(pattern, flags) {
  const st = {
    cps: [...pattern].map((c) => c.codePointAt(0)),
    i: 0,
    groups: 0,
    names: new Map(),
    numRefs: [],
    quoting: false,
  };
  const ast = parseAlt(st, { i: false, x: flags.x, dotall: flags.dotall, line: false }, false);
  st.root = ast;
  if (st.i < st.cps.length) throw regexError('unmatched close parenthesis');
  resolveRefs(st);
  return { ast, groupCount: st.groups, names: st.names };
}

function resolveRefs(st) {
  for (const node of st.numRefs) {
    const { digits, value } = node;
    if (value >= 1 && value <= st.groups) {
      node.t = 'backref';
      node.index = value;
    } else if (digits.length > 1 && [...digits].every((d) => d >= '0' && d <= '7')) {
      // A multi-digit escape that names no group is an octal character; a lone digit is always a backreference.
      node.t = 'char';
      node.cp = parseInt(digits, 8);
    } else {
      throw regexError('invalid backref number/name');
    }
    delete node.digits;
    delete node.value;
  }
  // Named backreferences are checked against the names the pattern defined.
  const walk = (node) => {
    if (node === null || typeof node !== 'object') return;
    if (node.t === 'backrefName' && !st.names.has(node.name)) throw regexError(`undefined name <${node.name}> reference`);
    for (const key of Object.keys(node)) {
      const v = node[key];
      if (Array.isArray(v)) v.forEach(walk);
      else walk(v);
    }
  };
  walk(st.root);
}

function skipExtended(st) {
  while (st.i < st.cps.length) {
    const cp = st.cps[st.i];
    if (cp === 0x23) {
      while (st.i < st.cps.length && st.cps[st.i] !== 10) st.i++;
    } else if (cp === 0x20 || (cp >= 0x09 && cp <= 0x0d)) {
      st.i++;
    } else {
      return;
    }
  }
}

function parseAlt(st, fl, inGroup) {
  const branches = [[]];
  const done = (list) => ({ t: 'alt', branches: list.map((items) => ({ t: 'seq', items })) });
  while (st.i < st.cps.length) {
    if (fl.x && !st.quoting) skipExtended(st);
    if (st.i >= st.cps.length) break;
    const cp = st.cps[st.i];
    if (cp === CP.close) break;
    if (cp === CP.pipe) {
      branches.push([]);
      st.i++;
      continue;
    }
    if (st.quoting) {
      branches[branches.length - 1].push(readQuoted(st));
      continue;
    }
    const r = parseQuantified(st, fl);
    if (r.directive !== undefined) {
      // A bare (?flags) governs the rest of this group: the rest of this branch, then every later branch.
      const rest = parseAlt(st, r.directive, inGroup);
      const wrap = (seq) => ({ t: 'flags', i: r.directive.i, child: seq });
      branches[branches.length - 1].push(wrap(rest.branches[0]));
      for (const extra of rest.branches.slice(1)) branches.push([wrap(extra)]);
      return done(branches);
    }
    if (r.node !== undefined) branches[branches.length - 1].push(r.node);
  }
  if (inGroup && st.i >= st.cps.length) throw regexError('end pattern with unmatched parenthesis');
  return done(branches);
}

function readQuoted(st) {
  const cp = st.cps[st.i];
  if (cp === CP.backslash && st.cps[st.i + 1] === 0x45) {
    st.i += 2;
    st.quoting = false;
    return { t: 'empty' };
  }
  st.i++;
  return { t: 'char', cp };
}

function parseQuantified(st, fl) {
  const a = parseAtom(st, fl);
  if (a.directive !== undefined || a.node === undefined) return a;
  let node = a.node;
  for (;;) {
    const q = tryQuantifier(st, fl);
    if (q === null) return { node };
    if (!quantifiable(node)) throw regexError('target of repeat operator is invalid');
    node = { t: 'quant', child: node, min: q.min, max: q.max, lazy: q.lazy, possessive: q.possessive };
  }
}

function quantifiable(node) {
  return node.t !== 'anchor' && node.t !== 'look';
}

const QUANT_RE = /^\{(\d+)(,(\d*))?\}/;

function tryQuantifier(st, fl) {
  if (fl.x) skipExtended(st);
  const cp = st.cps[st.i];
  let min;
  let max;
  if (cp === 0x2a) min = 0, max = Infinity;
  else if (cp === 0x2b) min = 1, max = Infinity;
  else if (cp === 0x3f) min = 0, max = 1;
  else if (cp === 0x7b) {
    const rest = String.fromCodePoint(...st.cps.slice(st.i, st.i + 24));
    const m = QUANT_RE.exec(rest);
    if (m === null) return null;
    min = Number(m[1]);
    max = m[2] === undefined ? min : m[3] === '' ? Infinity : Number(m[3]);
    if (max < min) throw regexError('upper is smaller than lower in repeat range');
    st.i += m[0].length;
    return quantifierTail(st, min, max);
  } else {
    return null;
  }
  st.i++;
  return quantifierTail(st, min, max);
}

function quantifierTail(st, min, max) {
  let lazy = false;
  let possessive = false;
  if (st.cps[st.i] === 0x3f) lazy = true, st.i++;
  else if (st.cps[st.i] === 0x2b) possessive = true, st.i++;
  return { min, max, lazy, possessive };
}

function parseAtom(st, fl) {
  const cp = st.cps[st.i];
  if (cp === CP.open) return parseGroup(st, fl);
  if (cp === CP.openSq) return { node: parseClass(st) };
  if (cp === CP.dot) {
    st.i++;
    return { node: { t: 'dot', all: fl.dotall } };
  }
  if (cp === CP.caret) {
    st.i++;
    return { node: { t: 'anchor', kind: fl.line ? 'startLine' : 'start' } };
  }
  if (cp === CP.dollar) {
    st.i++;
    return { node: { t: 'anchor', kind: fl.line ? 'endLine' : 'end' } };
  }
  if (cp === CP.backslash) return parseEscape(st, false);
  if (cp === 0x2a || cp === 0x2b || cp === 0x3f) throw regexError('target of repeat operator is invalid');
  st.i++;
  return { node: { t: 'char', cp } };
}

function expectClose(st) {
  if (st.cps[st.i] !== CP.close) throw regexError('end pattern with unmatched parenthesis');
  st.i++;
}

function registerGroup(st, name) {
  const index = ++st.groups;
  if (name !== null) {
    if (!st.names.has(name)) st.names.set(name, []);
    st.names.get(name).push(index);
  }
  return index;
}


function applyMods(fl, mods) {
  const out = { ...fl };
  let neg = false;
  for (const ch of mods) {
    if (ch === '-') neg = true;
    else if (ch === 'i') out.i = !neg;
    else if (ch === 'x') out.x = !neg;
    else if (ch === 'm') out.line = !neg;
    else if (ch === 's') out.dotall = !neg;
    else throw regexError('undefined group option');
  }
  return out;
}

function parseGroup(st, fl) {
  st.i++; // (
  if (st.cps[st.i] !== 0x3f) {
    const index = registerGroup(st, null);
    const child = parseAlt(st, { ...fl }, true);
    expectClose(st);
    return { node: { t: 'group', index, name: null, child } };
  }
  st.i++; // ?
  const c = st.cps[st.i];
  if (c === 0x3a) {
    st.i++;
    const child = parseAlt(st, { ...fl }, true);
    expectClose(st);
    return { node: { t: 'nc', child } };
  }
  if (c === 0x3d || c === 0x21) {
    st.i++;
    const child = parseAlt(st, { ...fl }, true);
    expectClose(st);
    return { node: { t: 'look', kind: c === 0x3d ? 'a+' : 'a-', child } };
  }
  if (c === 0x3e) {
    st.i++;
    const child = parseAlt(st, { ...fl }, true);
    expectClose(st);
    return { node: { t: 'atomic', child } };
  }
  if (c === 0x23) {
    while (st.i < st.cps.length && st.cps[st.i] !== CP.close) st.i++;
    expectClose(st);
    return {};
  }
  if (c === 0x3c) {
    st.i++;
    const d = st.cps[st.i];
    if (d === 0x3d || d === 0x21) {
      st.i++;
      const child = parseAlt(st, { ...fl }, true);
      expectClose(st);
      return { node: { t: 'look', kind: d === 0x3d ? 'b+' : 'b-', child } };
    }
    const name = readGroupName(st, 0x3e);
    const index = registerGroup(st, name);
    const child = parseAlt(st, { ...fl }, true);
    expectClose(st);
    return { node: { t: 'group', index, name, child } };
  }
  if (c === 0x27) {
    st.i++;
    const name = readGroupName(st, 0x27);
    const index = registerGroup(st, name);
    const child = parseAlt(st, { ...fl }, true);
    expectClose(st);
    return { node: { t: 'group', index, name, child } };
  }
  // An option spec: (?imsx-imsx) or (?imsx-imsx:...).
  let mods = '';
  while (st.i < st.cps.length && st.cps[st.i] !== 0x3a && st.cps[st.i] !== CP.close) {
    mods += String.fromCodePoint(st.cps[st.i]);
    st.i++;
  }
  const scoped = applyMods(fl, mods);
  if (st.cps[st.i] === 0x3a) {
    st.i++;
    const child = parseAlt(st, scoped, true);
    expectClose(st);
    return { node: scoped.i === fl.i ? { t: 'nc', child } : { t: 'flags', i: scoped.i, child } };
  }
  expectClose(st);
  return { directive: scoped };
}
