// L70-regex, the engine: flag parsing, compilation (cached) of an Oniguruma-subset pattern to a JavaScript
// RegExp over ./parse.js and ./emit.js, and the search loop that produces jq's match objects with offsets and
// lengths in code points. The `n` flag (Oniguruma's FIND_NOT_EMPTY) skips empty matches by resuming the
// search one code point past an empty match's start; the `l` flag (FIND_LONGEST) is accepted but the search
// keeps JavaScript's leftmost-first order, the one divergence of this leaf (see docs/leaves/L70-regex.md).

import { JqError } from '../../core/errors.js';
import { objectOf } from '../../core/value.js';
import { parsePattern } from './parse.js';
import { regexError } from './defs.js';

export { regexError };
import { emitPattern } from './emit.js';

const FLAG_CHARS = 'gixmslnp';

/** Validates a modifiers string the way jq does, and reads it into a flags record. */
export function parseFlags(flags) {
  const out = { global: false, ignoreCase: false, extended: false, dotAll: false, longest: false, notEmpty: false };
  if (flags === null) return out;
  for (const ch of flags) {
    if (!FLAG_CHARS.includes(ch)) throw new JqError(`${flags} is not a valid modifier string`);
  }
  for (const ch of flags) {
    if (ch === 'g') out.global = true;
    else if (ch === 'i') out.ignoreCase = true;
    else if (ch === 'x') out.extended = true;
    else if (ch === 'm' || ch === 'p') out.dotAll = true;
    else if (ch === 'l') out.longest = true;
    else if (ch === 'n') out.notEmpty = true;
  }
  return out;
}

const cache = new Map();

function compile(pattern, fl) {
  const key = `${fl.ignoreCase ? 'i' : ''}${fl.extended ? 'x' : ''}${fl.dotAll ? 'm' : ''}\n${pattern}`;
  let hit = cache.get(key);
  if (hit !== undefined) return hit;
  const { ast, groupCount, names } = parsePattern(pattern, { x: fl.extended, dotall: fl.dotAll });
  const root = fl.ignoreCase ? { t: 'flags', i: true, child: ast } : ast;
  const { source, groups, onigToJs } = emitPattern(root, names);
  let re;
  try {
    re = new RegExp(source, 'gud');
  } catch (e) {
    throw regexError(e.message);
  }
  hit = { re, groups, onigToJs, groupCount };
  if (cache.size > 256) cache.clear();
  cache.set(key, hit);
  return hit;
}

/**
 * jq's `_match_impl`: the match objects of `pattern` on `input` under the modifiers string `flags` (or null),
 * or one boolean when `testOnly`. A non-global search yields at most one object; no match yields none.
 */
export function runMatches(input, pattern, flags, testOnly) {
  const fl = parseFlags(flags);
  const compiled = compile(pattern, fl);
  const starts = codePointStarts(input);
  const toCp = (u16) => toCodePoint(starts, u16);
  const out = [];
  let pos = 0;
  while (pos <= starts.length - 1) {
    compiled.re.lastIndex = starts[pos];
    const m = compiled.re.exec(input);
    if (m === null) break;
    const sCp = toCp(m.index);
    const eCp = toCp(m.index + m[0].length);
    if (fl.notEmpty && sCp === eCp) {
      pos = sCp + 1;
      continue;
    }
    if (testOnly) return true;
    out.push(buildMatch(input, m, compiled, toCp));
    if (!fl.global) break;
    pos = sCp === eCp ? eCp + 1 : eCp;
  }
  return testOnly ? false : out;
}

/** starts[i] is the UTF-16 index at which code point i of `input` begins; starts[count] is the length. */
function codePointStarts(input) {
  const starts = [0];
  let u = 0;
  for (const ch of input) {
    u += ch.length;
    starts.push(u);
  }
  return starts;
}

function toCodePoint(starts, u16) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= u16) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function buildMatch(input, m, compiled, toCp) {
  const idx = m.indices;
  const captures = [];
  for (let g = 1; g <= compiled.groupCount; g++) {
    const js = compiled.onigToJs.get(g);
    const name = compiled.groups[js - 1].name;
    const span = idx[js];
    if (span === undefined) {
      captures.push(objectOf([['offset', -1], ['length', 0], ['string', null], ['name', name]]));
    } else {
      const offset = toCp(span[0]);
      captures.push(objectOf([
        ['offset', offset],
        ['length', toCp(span[1]) - offset],
        ['string', input.slice(span[0], span[1])],
        ['name', name],
      ]));
    }
  }
  const offset = toCp(idx[0][0]);
  return objectOf([
    ['offset', offset],
    ['length', toCp(idx[0][1]) - offset],
    ['string', m[0]],
    ['captures', captures],
  ]);
}
