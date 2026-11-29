// L51-trim: the builtins trim, ltrim and rtrim, over jq's whitespace set. Its row is in DESIGN.md "Leaves".
//
// jq's whitespace set is the Unicode White_Space property, all 25 code points of it, and nothing else:
// U+0009–U+000D, U+0020, U+0085, U+00A0, U+1680, U+2000–U+200A, U+2028, U+2029, U+202F, U+205F and U+3000.
// Not in the set, and so never stripped: the other C0 and C1 controls, U+180E, U+200B, U+2060 and U+FEFF.
// Every code point of the set is in the BMP, so a scan by code point from each end meets them singly; a
// non-BMP character is a surrogate pair whose code point is never in the set. A non-string input raises
// jq's own error, the same message for all three builtins: `trim input must be a string`.

import { JqError } from '../core/errors.js';
import { defineBuiltin } from '../core/registry.js';

const WHITESPACE = new Set([
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, 0x1680,
  0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a,
  0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
]);

/** The UTF-16 offset just past the code point that starts at `offset` in `text`. */
function past(text, offset) {
  return offset + (text.codePointAt(offset) > 0xffff ? 2 : 1);
}

/** The UTF-16 offset where the code point that ends at `end` in `text` starts. */
function before(text, end) {
  let start = end - 1;
  const unit = text.charCodeAt(start);
  if (unit >= 0xdc00 && unit <= 0xdfff && start > 0) {
    const high = text.charCodeAt(start - 1);
    if (high >= 0xd800 && high <= 0xdbff) start -= 1;
  }
  return start;
}

function trimEnds(input, left, right) {
  if (typeof input !== 'string') throw new JqError('trim input must be a string');
  let start = 0;
  let end = input.length;
  if (left) {
    while (start < end && WHITESPACE.has(input.codePointAt(start))) start = past(input, start);
  }
  if (right) {
    while (end > start && WHITESPACE.has(input.codePointAt(before(input, end)))) end = before(input, end);
  }
  return input.slice(start, end);
}

defineBuiltin({ name: 'trim', arity: 0, fn: (input) => trimEnds(input, true, true) });
defineBuiltin({ name: 'ltrim', arity: 0, fn: (input) => trimEnds(input, true, false) });
defineBuiltin({ name: 'rtrim', arity: 0, fn: (input) => trimEnds(input, false, true) });
