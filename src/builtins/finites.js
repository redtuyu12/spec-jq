// L63-finites (claim group G07-ieee): the builtins isfinite, finites and normals, all /0. Its row is in
// DESIGN.md "Leaves". The seed's stub registered the same three names with a body that threw this leaf's
// not-implemented JqError; this file replaces it whole.
//
// jq-1.8.2's isfinite is "a number that is not infinite" — and nothing more (all probed against the
// binary): it answers false for every non-number, like its sibling predicates in L62-ieee, and it answers
// TRUE for NaN, because NaN is a number and is not one of the infinities (`nan | isfinite` is true, and
// NaN passes the `finites` stream below). It is not C's isfinite macro, which would refuse NaN.
//
// finites and normals are jq's own definitions through the predicates (src/builtin.jq:
// `def finites: select(isfinite)` and `def normals: select(isnormal)`), written as `gen` builtins in the
// shape L20-map-select set for the selectors: the input is yielded unchanged when the predicate holds and
// not at all when it does not, and an error raised while the input stream is being produced is the
// evaluator's, untouched by either builtin (probed: `(1, error("boom"), 2) | finites` yields 1, then the
// error). In path mode the yielded value is the input itself, so the identity rule of DESIGN.md
// "Path mode" covers both.

import { numberValue } from '../core/literal.js';
import { defineBuiltin } from '../core/registry.js';
import { typeOf } from '../core/value.js';
import { isnormalValue } from './ieee.js';

/** Whether `value` is a number other than the two infinities — NaN included; false for every non-number. */
export function isfiniteValue(value) {
  if (typeOf(value) !== 'number') return false;
  const x = numberValue(value);
  return x !== Infinity && x !== -Infinity;
}

function* finitesOutputs(input) {
  if (isfiniteValue(input)) yield input;
}

function* normalsOutputs(input) {
  if (isnormalValue(input)) yield input;
}

defineBuiltin({ name: 'isfinite', arity: 0, fn: (input) => isfiniteValue(input) });
defineBuiltin({ name: 'finites', arity: 0, gen: finitesOutputs });
defineBuiltin({ name: 'normals', arity: 0, gen: normalsOutputs });
