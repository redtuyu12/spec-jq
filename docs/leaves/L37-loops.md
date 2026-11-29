# L37-loops

`src/builtins/loops.js` — the builtins `while/2`, `until/2` and `repeat/1`. Weight 2, layer builtins;
parents L12-call, L11-compare and L09-additive, all landed.

## What it does

jq defines all three in jq itself (`src/builtin.jq`), and this leaf registers them as `gen` builtins
that carry out those definitions directly on L12's closures:

```jq
def while(cond; update): def _while: if cond then ., (update | _while) else empty end; _while;
def until(cond; update): def _until: if cond then . else (update | _until) end; _until;
def repeat(f):           def _repeat: f, _repeat; _repeat;
```

- **The `if` forks on every output of `cond`.** Each output selects its branch, and that branch is
  walked to its end before the next output of `cond` is read; `cond` is re-run from scratch on every
  value the walk reaches. So `while` emits its value once for each truthy output of `cond` — only
  `false` and `null` are falsy, so `0` and `""` keep looping — and then walks `update`'s outputs
  depth-first. `until` emits its value once for each truthy output and walks `update`'s outputs for
  each falsy one, emitting nothing until some deeper value's `cond` holds: `until(.>5; .+1)` on 0 is
  just `6`. A `cond` that yields nothing yields nothing at all, not even the input.
- **Errors stand where they are raised**, after the outputs before them: `while(true; error("x"))`
  emits its input and then raises `x`; an error in a later output of `cond` (`(true, error("c"))`)
  raises after the first branch has been walked. Nothing is caught or reworded here.
- **repeat(f)** runs `f` on the input again and again, each cycle's outputs in order. `f` always sees
  the same input, so `repeat(.+1)` on 0 is `1, 1, 1, ...`. The stream never ends on its own —
  `repeat(empty)` turns forever without yielding, exactly as in jq — and everything is lazy: nothing
  runs until the consumer pulls, and a consumer that stops pulling stops the walk.

The walk is an explicit stack of frames rather than recursion — a frame holds one value, the `cond`
stream opened on it, and the `update` stream its last selected branch opened — so a loop of ten
thousand steps nests no deeper in the call stack than a loop of three. In path mode the three need
nothing extra: they yield their input unchanged or nothing, and the identity rule of DESIGN.md
"Path mode" covers them.

## Verification

- Public examples (`examples/L37-loops.json`, 2 cases): 2/2 through `tools/run.mjs` with the finished
  L08-collections and L10-multiplicative files overlaid (both are in the cases' `needs` lists and are
  stubs in this checkout); on a head with them landed the file passes as written.
- Differential battery against `/usr/bin/jq` (1.7; these semantics are unchanged in 1.8.2): 37 filters —
  plain and nested traces, multi-output `cond` and `update` in depth-first order (`while(.<3; .+1, .+2)`
  on 0 is `0, 1, 2, 2`; `until(if .<2 then (false, true) else true end; .+1)` on 0 is `2, 1, 0`), empty
  and falsy conditions, string and array walks, errors of `cond` and `update` in every position,
  including non-string error values — outputs and error values byte-identical, 37/37. Five of the
  filters were capped on the tree side by pulling the iterator directly, because `limit` is
  L35-limit-skip, still a stub in this checkout; against jq's own `limit` they match.
- Regression: the examples of L04, L12 and L17 (22 cases) give records byte-identical with this leaf
  in place and with its stub restored, and all 22 match their expected records.
- `test/L37-loops.test.js` covers the behaviours above with direct assertions, including laziness
  (a first pull of `while((true, error); .+1)` answers without raising) and a 2,000-step loop.
