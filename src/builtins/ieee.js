// L62-ieee (claim group G07-ieee): the builtins infinite, nan, isinfinite, isnan and isnormal, all /0. Its
// row is in DESIGN.md "Leaves". The seed's stub registered the same five names with a body that threw this
// leaf's not-implemented JqError; this file replaces it whole.
//
// jq-1.8.2's two producers ignore their input entirely: `infinite` yields the double Infinity and `nan` the
// double NaN for any input of any type (probed: null, boolean, string, array, object and number inputs
// alike), and a run writes them as jq writes those doubles — the infinities as the largest double's text,
// NaN as null (core/dump.js). The three predicates are just as quiet: each answers false for every
// non-number and never raises (probed against the binary for null, boolean, string, array and object
// inputs). On a number each is the IEEE fact of its double:
//
//   isnan       the double is NaN
//   isinfinite  the double is +Infinity or -Infinity
//   isnormal    the double is finite, not zero and not subnormal: |x| >= 2.2250738585072014e-308, the
//               smallest normal double (so 5e-324 and the largest subnormal answer false, and NaN and
//               the infinities answer false through the finiteness check)
//
// The predicate helpers are exported because L63-finites (the other half of G07) defines its stream
// builtins through them, as DESIGN.md's claim-group note describes. Numbers are read through core's
// numberValue, so the leaf stays correct if a literal number ever reaches it after L81.

import { numberValue } from '../core/literal.js';
import { defineBuiltin } from '../core/registry.js';
import { typeOf } from '../core/value.js';

/** The smallest normal double: 2^-1022. A finite double of smaller magnitude is subnormal (or zero). */
const MIN_NORMAL = 2.2250738585072014e-308;

/** Whether `value` is a number whose double is NaN; false for every non-number. */
export function isnanValue(value) {
  return typeOf(value) === 'number' && Number.isNaN(numberValue(value));
}

/** Whether `value` is one of the two infinite doubles; false for every non-number. */
export function isinfiniteValue(value) {
  if (typeOf(value) !== 'number') return false;
  const x = numberValue(value);
  return x === Infinity || x === -Infinity;
}

/** Whether `value` is a normal double: finite, nonzero and not subnormal; false for every non-number. */
export function isnormalValue(value) {
  if (typeOf(value) !== 'number') return false;
  const x = Math.abs(numberValue(value));
  return Number.isFinite(x) && x >= MIN_NORMAL;
}

defineBuiltin({ name: 'infinite', arity: 0, fn: () => Infinity });
defineBuiltin({ name: 'nan', arity: 0, fn: () => NaN });
defineBuiltin({ name: 'isinfinite', arity: 0, fn: (input) => isinfiniteValue(input) });
defineBuiltin({ name: 'isnan', arity: 0, fn: (input) => isnanValue(input) });
defineBuiltin({ name: 'isnormal', arity: 0, fn: (input) => isnormalValue(input) });
