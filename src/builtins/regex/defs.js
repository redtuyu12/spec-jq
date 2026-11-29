// L70-regex, shared vocabulary for the pattern parser: the error value every regex failure carries, the code
// points the parser dispatches on, and the class/property tables Oniguruma and JavaScript name differently.

import { JqError } from '../../core/errors.js';

export function regexError(message) {
  return new JqError(`Regex failure: ${message}`);
}

export const CP = { pipe: 0x7c, open: 0x28, close: 0x29, dot: 0x2e, caret: 0x5e, dollar: 0x24, backslash: 0x5c, openSq: 0x5b };

export const SIMPLE_ESCAPES = { n: 10, r: 13, t: 9, f: 12, v: 11, e: 27, a: 7 };

export const NAME_OK = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function isDigit(cp) {
  return cp >= 0x30 && cp <= 0x39;
}

export function isHexDigit(cp) {
  return isDigit(cp) || (cp >= 0x41 && cp <= 0x46) || (cp >= 0x61 && cp <= 0x66);
}


export const POSIX_CLASSES = {
  alpha: () => [{ k: 'prop', name: 'Alphabetic', neg: false }],
  alnum: () => [{ k: 'prop', name: 'Alphabetic', neg: false }, { k: 'prop', name: 'N', neg: false }],
  blank: () => [{ k: 'char', cp: 9 }, { k: 'prop', name: 'Zs', neg: false }],
  cntrl: () => [{ k: 'prop', name: 'Cc', neg: false }],
  digit: () => [{ k: 'prop', name: 'Nd', neg: false }],
  graph: () => [{ k: 'negitems', items: [{ k: 'prop', name: 'White_Space', neg: false }, { k: 'prop', name: 'C', neg: false }] }],
  lower: () => [{ k: 'prop', name: 'Lowercase', neg: false }],
  print: () => [{ k: 'negitems', items: [{ k: 'prop', name: 'C', neg: false }] }],
  punct: () => [{ k: 'prop', name: 'P', neg: false }, { k: 'prop', name: 'S', neg: false }],
  space: () => [{ k: 'prop', name: 'White_Space', neg: false }],
  upper: () => [{ k: 'prop', name: 'Uppercase', neg: false }],
  word: () => [{ k: 'set', set: 'word' }],
  xdigit: () => [{ k: 'set', set: 'hex' }],
  ascii: () => [{ k: 'range', a: 0, b: 0x7f }],
};

export function negateItems(items) {
  if (items.length === 1 && items[0].k === 'prop') return [{ k: 'prop', name: items[0].name, neg: true }];
  if (items.length === 1 && items[0].k === 'set') return [{ k: 'negset', set: items[0].set }];
  if (items.length === 1 && items[0].k === 'negitems') return items[0].items;
  return [{ k: 'negitems', items }];
}

/** The class items of a Unicode property name (Oniguruma's \p{...} names mapped onto JavaScript's). */
export function propertyItems(name, negated) {
  const make = (items) => (negated ? negateItems(items) : items);
  if (Object.hasOwn(POSIX_CLASSES, name)) return make(POSIX_CLASSES[name]());
  const aliases = {
    Alpha: 'Alphabetic', Alphabetic: 'Alphabetic', Lower: 'Lowercase', Upper: 'Uppercase',
    Digit: 'Nd', Space: 'White_Space', Cntrl: 'Cc', Punct: null, Word: null, XDigit: null, Hex_Digit: 'Hex_Digit',
  };
  if (Object.hasOwn(aliases, name)) {
    if (name === 'Word') return make([{ k: 'set', set: 'word' }]);
    if (name === 'XDigit') return make([{ k: 'set', set: 'hex' }]);
    if (name === 'Punct') return make(POSIX_CLASSES.punct());
    return make([{ k: 'prop', name: aliases[name], neg: false }]);
  }
  if (/^[A-Za-z][A-Za-z0-9_=-]*$/.test(name)) {
    const clean = name.replace(/-/g, '_');
    // Oniguruma takes a bare script name (\p{Greek}); JavaScript wants \p{Script=Greek}.
    if (!clean.includes('=') && !BARE_PROPERTIES.has(clean)) return make([{ k: 'prop', name: `Script=${clean}`, neg: false }]);
    return make([{ k: 'prop', name: clean, neg: false }]);
  }
  throw regexError(`invalid Unicode property: ${name}`);
}

// Names JavaScript accepts bare in \p{...}: general categories and binary properties.
const BARE_PROPERTIES = new Set([
  'Letter', 'Mark', 'Number', 'Punctuation', 'Symbol', 'Separator', 'Other', 'Alphabetic', 'White_Space',
  'ASCII_Hex_Digit', 'Hex_Digit', 'ID_Start', 'ID_Continue', 'Uppercase_Letter', 'Lowercase_Letter',
  'Titlecase_Letter', 'Cased_Letter', 'Modifier_Letter', 'Other_Letter', 'Nonspacing_Mark', 'Spacing_Mark',
  'Enclosing_Mark', 'Decimal_Number', 'Letter_Number', 'Other_Number', 'Connector_Punctuation',
  'Dash_Punctuation', 'Open_Punctuation', 'Close_Punctuation', 'Initial_Punctuation', 'Final_Punctuation',
  'Other_Punctuation', 'Math_Symbol', 'Currency_Symbol', 'Modifier_Symbol', 'Other_Symbol', 'Space_Separator',
  'Line_Separator', 'Paragraph_Separator', 'Control', 'Format', 'Surrogate', 'Private_Use', 'Unassigned',
  'Cc', 'Cf', 'Cn', 'Co', 'Cs', 'Ll', 'Lm', 'Lo', 'Lt', 'Lu', 'Mc', 'Me', 'Mn', 'Nd', 'Nl', 'No', 'Pc', 'Pd',
  'Pe', 'Pf', 'Pi', 'Po', 'Ps', 'Sc', 'Sk', 'Sm', 'So', 'Zl', 'Zp', 'Zs',
  'C', 'L', 'M', 'N', 'P', 'S', 'Z',
]);

/** A group name after (?<, (?', \k< or \k': letters up to the closing code point. */
export function readGroupName(st, endCp) {
  let name = '';
  while (st.i < st.cps.length && st.cps[st.i] !== endCp) {
    name += String.fromCodePoint(st.cps[st.i]);
    st.i++;
  }
  if (st.i >= st.cps.length) throw regexError('end pattern with unmatched parenthesis');
  st.i++;
  if (!NAME_OK.test(name)) throw regexError(`invalid group name <${name}>`);
  return name;
}
