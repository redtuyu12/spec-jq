// L37-loops: the builtins while(cond; update), until(cond; next) and repeat(f). Its row is in DESIGN.md
// "Leaves".
//
// jq defines all three in jq itself (src/builtin.jq), and these are those definitions carried out
// directly on the landed machinery (L12-call's closures, evaluated lazily through core's evaluate):
//
//   def while(cond; update): def _while: if cond then ., (update | _while) else empty end; _while;
//   def until(cond; update): def _until: if cond then . else (update | _until) end; _until;
//   def repeat(f):           def _repeat: f, _repeat; _repeat;
//
// - The `if` of the first two forks on every output of cond, in order: the branch an output selects is
//   walked to its end before the next output of cond is read, and cond is re-run from scratch on every
//   value the walk reaches. So while emits its value once for each truthy output of cond (0 and "" are
//   truthy; only false and null are not), then walks update's outputs depth-first; until emits its
//   value once for each truthy output and walks update's outputs for each falsy one. A cond that
//   yields nothing yields nothing — not even the input. Errors of cond or update raise where they
//   stand, after the outputs before them: while(true; error) emits its input and then raises.
// - repeat(f) runs f on the input again and again, each cycle's outputs in order; f always sees the
//   same input, so repeat(.+1) on 0 is 1, 1, 1, ... The stream never ends on its own — repeat(empty)
//   turns forever without yielding, exactly as in jq — and an error of f raises on the cycle that
//   reaches it. Everything is lazy: nothing runs until the consumer pulls, and pulling stops the walk.
//
// The walk is an explicit stack of frames, not recursion, so a long loop (while over ten thousand
// steps) nests no deeper in the call stack than a short one. A frame holds one value, the cond stream
// opened on it, and the update stream its last selected branch opened. In path mode these need nothing
// extra: they yield their input unchanged or nothing, and the identity rule of DESIGN.md "Path mode"
// covers them.

import { evaluate } from '../core/eval.js';
import { defineBuiltin } from '../core/registry.js';
import { truthy } from '../core/value.js';

/** A fresh frame for `value`: its cond stream, and no update stream open yet. */
function frame(value, cond) {
  return { value, conds: evaluate(cond.node, value, cond.env)[Symbol.iterator](), updates: null };
}

/**
 * The one walk of while and until, depth-first over an explicit stack of frames. A truthy outcome
 * of cond emits the frame's value in both. They differ in which outcome opens the update stream:
 * `emitFirst` (while) opens it on a truthy outcome, before the next outcome of cond is read; until
 * opens it on a falsy one, emitting nothing until some deeper value's cond holds.
 */
function* walk(input, args, emitFirst) {
  const [cond, update] = args;
  const stack = [frame(input, cond)];
  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    if (top.updates !== null) {
      const step = top.updates.next();
      if (step.done) top.updates = null;
      else stack.push(frame(step.value, cond));
      continue;
    }
    const outcome = top.conds.next();
    if (outcome.done) {
      stack.pop();
      continue;
    }
    if (truthy(outcome.value)) {
      // Both emit the value; while then walks its update stream before the next outcome is read.
      if (emitFirst) top.updates = evaluate(update.node, top.value, update.env)[Symbol.iterator]();
      yield top.value;
    } else if (!emitFirst) {
      // until on a falsy outcome walks its update stream, emitting nothing yet.
      top.updates = evaluate(update.node, top.value, update.env)[Symbol.iterator]();
    }
  }
}

function* whileOutputs(input, args) {
  yield* walk(input, args, true);
}

function* untilOutputs(input, args) {
  yield* walk(input, args, false);
}

/** repeat(f): f's outputs on the input, then f run on the input again, forever. */
function* repeatOutputs(input, args) {
  const [f] = args;
  for (;;) {
    yield* evaluate(f.node, input, f.env);
  }
}

defineBuiltin({ name: 'while', arity: 2, gen: whileOutputs });
defineBuiltin({ name: 'until', arity: 2, gen: untilOutputs });
defineBuiltin({ name: 'repeat', arity: 1, gen: repeatOutputs });
