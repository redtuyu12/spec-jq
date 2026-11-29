// L70-regex: regular expressions, the builtins test and match over the Oniguruma subset jq's manual documents
// (flags g, i, x, n, s, l, p; offsets and lengths in code points). Its row is in DESIGN.md "Leaves". The engine
// is a translation of the subset onto JavaScript's RegExp (DESIGN.md "Out of scope": the cases keep to what
// can be written that way): ./regex/parse.js reads a pattern into a tree, ./regex/emit.js writes it back as a
// JavaScript pattern with every group renamed, ./regex/engine.js runs the search and builds the match objects.

import { JqError } from '../core/errors.js';
import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { evaluate } from '../core/eval.js';
import { typeOf } from '../core/value.js';
import { runMatches } from './regex/engine.js';

/**
 * matches(input, regex, flags, testOnly): jq's `_match_impl`, the match objects ({offset, length, string,
 * captures}) of `regex` on the string `input` under `flags` (a string or null), or one boolean when
 * `testOnly`. `regex` may also be jq's array form [pattern] or [pattern, flags], in which case `flags` must
 * be null. The argument checks are jq's own, in jq's order: the pattern first, then the input, then the flags.
 */
export function matches(input, regex, flags, testOnly) {
  let pattern = regex;
  let mods = flags === undefined ? null : flags;
  if (Array.isArray(regex)) {
    if (mods !== null) throw typeError(regex, 'is not a string');
    if (regex.length === 0) throw new JqError('array not a string or array');
    pattern = regex[0];
    if (typeof pattern !== 'string') throw typeError(pattern, 'is not a string');
    mods = regex.length > 1 ? regex[1] : null;
    if (mods !== null && typeof mods !== 'string') throw typeError(mods, 'is not a string');
  } else if (typeof regex !== 'string') {
    throw new JqError(`${typeOf(regex)} not a string or array`);
  }
  if (typeof input !== 'string') throw typeError(input, 'cannot be matched, as it is not a string');
  if (mods !== null && typeof mods !== 'string') throw typeError(mods, 'is not a string');
  return runMatches(input, pattern, mods, testOnly);
}

function* combos(lists, i, acc) {
  if (i === lists.length) {
    yield acc;
    return;
  }
  for (const value of lists[i]) {
    acc.push(value);
    yield* combos(lists, i + 1, acc);
    acc.pop();
  }
}

function* matchAll(input, args) {
  const lists = args.map((arg) => evaluate(arg.node, input, arg.env));
  for (const combo of combos(lists, 0, [])) {
    yield* matches(input, combo[0], combo.length > 1 ? combo[1] : null, false);
  }
}

defineBuiltin({ name: 'test', arity: 1, fn: (input, re) => matches(input, re, null, true) });
defineBuiltin({ name: 'test', arity: 2, fn: (input, re, flags) => matches(input, re, flags, true) });
defineBuiltin({ name: 'match', arity: 1, gen: (input, args) => matchAll(input, args) });
defineBuiltin({ name: 'match', arity: 2, gen: (input, args) => matchAll(input, args) });
