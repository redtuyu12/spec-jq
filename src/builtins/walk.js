// L56-walk: the builtin walk(f), bottom-up, objects as map_values treats them. Its row is in DESIGN.md "Leaves".
//
// jq defines walk in jq itself (src/builtin.jq):
//
//   def walk(f): def _walk: if type == "object" then map_values(_walk)
//                           elif type == "array" then map(_walk)
//                           else . end | f;
//                _walk;
//
// This is that definition written as a `gen` builtin, standing on its landed parents alone (L12-call for the
// closure convention, L07-iterate's entriesOf for the walk, L08-collections' world for the values), because
// map_values itself is a later leaf. The two container cases differ exactly as jq's def differs:
//
// - An array is rebuilt by map: every output of the walk of each element is collected, in order, so an
//   element multiplies when f multiplies it, vanishes when f yields nothing for it, and an error anywhere in
//   an element's walk raises the whole construction before anything is yielded.
// - An object is rebuilt as map_values (`.[] |= _walk`) rebuilds it: for each key only the FIRST output of the
//   child's walk is taken — the rest of that child's outputs are never pulled, so an error hiding behind a
//   first output never surfaces — and a child whose walk yields nothing loses its key.
// - A scalar stands as it is.
//
// Either way the rebuilt value then goes through f, whose outputs are walk's outputs for that node; f runs at
// every node, leaves and root alike, children before parents, and sees the rebuilt container, so a type f
// changes is not walked again. The input is never changed: both containers are built new.

import { evaluate } from '../core/eval.js';
import { defineBuiltin } from '../core/registry.js';
import { isObject, newObject } from '../core/value.js';
import { entriesOf } from '../eval/iterate.js';

/** The outputs of jq's `_walk` on `value` under the filter closure `f`: the walked children, then `f`. */
function* walkValue(f, value) {
  let rebuilt = value;
  if (Array.isArray(value)) {
    rebuilt = [];
    for (const element of value) {
      for (const out of walkValue(f, element)) rebuilt.push(out);
    }
  } else if (isObject(value)) {
    rebuilt = newObject();
    for (const [key, element] of entriesOf(value)) {
      const first = walkValue(f, element).next();
      if (!first.done) rebuilt[key] = first.value;
    }
  }
  yield* evaluate(f.node, rebuilt, f.env);
}

function* walkOutputs(input, args) {
  const [f] = args;
  yield* walkValue(f, input);
}

defineBuiltin({ name: 'walk', arity: 1, gen: walkOutputs });
