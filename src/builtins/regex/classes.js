// L70-regex, character classes: [...] with ranges, nested classes, POSIX [:name:] forms and escapes, read
// into the item lists the emitter partitions into positive and complement parts.

import { CP, POSIX_CLASSES, negateItems, regexError } from './defs.js';
import { parseEscape } from './escapes.js';

const POSIX_RE = /^\[:(\^?)([a-z]+):\]/;

export function parseClass(st) {
  st.i++; // [
  let negated = false;
  if (st.cps[st.i] === CP.caret) {
    negated = true;
    st.i++;
  }
  const items = [];
  let first = true;
  for (;;) {
    if (st.i >= st.cps.length) throw regexError('unclosed character class');
    if (st.cps[st.i] === 0x5d && !first) {
      st.i++;
      return { t: 'class', negated, items };
    }
    first = false;
    const item = parseClassItem(st);
    if (st.cps[st.i] === 0x2d && st.i + 1 < st.cps.length && st.cps[st.i + 1] !== 0x5d) {
      st.i++;
      const hi = parseClassItem(st);
      if (item.k !== 'char' || hi.k !== 'char') throw regexError('char-class value at end of range');
      if (hi.cp < item.cp) throw regexError('invalid character class range');
      items.push({ k: 'range', a: item.cp, b: hi.cp });
    } else if (item.k === 'items') {
      items.push(...item.items);
    } else {
      items.push(item);
    }
  }
}

export function parseClassItem(st) {
  const cp = st.cps[st.i];
  if (cp === CP.backslash) {
    const r = parseEscape(st, true);
    return r.item;
  }
  if (cp === CP.openSq) {
    const rest = String.fromCodePoint(...st.cps.slice(st.i, st.i + 20));
    const m = POSIX_RE.exec(rest);
    if (m !== null) {
      st.i += m[0].length;
      const make = POSIX_CLASSES[m[2]];
      if (make === undefined) throw regexError(`invalid POSIX character class: ${m[2]}`);
      const items = make();
      if (m[1] === '^') return { k: 'items', items: negateItems(items) };
      return items.length === 1 ? items[0] : { k: 'items', items };
    }
    const nested = parseClass(st);
    if (nested.negated) return { k: 'negitems', items: nested.items };
    return { k: 'items', items: nested.items };
  }
  st.i++;
  return { k: 'char', cp };
}

