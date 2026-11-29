# L62-ieee

`src/builtins/ieee.js` — the five /0 builtins `infinite nan isinfinite isnan isnormal`: the two
producers of jq's non-finite doubles and three of its predicates. Weight 1, layer builtins; parents
L12-call (landed) and L10-multiplicative; claim group G07-ieee with L63-finites.

## Semantics

Everything below was probed against the real jq 1.8.2 binary; several points contradict the guesses
the names suggest.

- **The producers ignore their input.** `infinite` yields the double +Infinity and `nan` the double
  NaN for an input of any type — null, boolean, string, array, object or number (all probed). They are
  `fn` builtins returning the constant double; a run writes +Infinity as the largest double's text and
  NaN as `null`, which is core dump's business, not this leaf's. `-infinite` and `-nan` are the landed
  unary minus over them.
- **The predicates never raise.** `isnan`, `isinfinite` and `isnormal` answer `false` for every
  non-number (null, boolean, string, array and object all probed) — there is no "number required"
  refusal here, unlike the math leaves.
- **On a number each predicate is the IEEE fact of the double**, read through core's `numberValue`:
  - `isnan`: the double is NaN (including NaN made by arithmetic, e.g. `infinite - infinite`);
  - `isinfinite`: the double is +Infinity or -Infinity;
  - `isnormal`: the double is finite, nonzero and not subnormal — |x| >= 2.2250738585072014e-308
    (2^-1022, the smallest normal double). So 0 and -0, 5e-324 and the largest subnormal
    2.225073858507201e-308 answer false, the smallest normal and -1 answer true, and NaN and the
    infinities answer false through the finiteness check.

The three predicate helpers (`isnanValue`, `isinfiniteValue`, `isnormalValue`) are exported because
L63-finites defines `normals` through `isnormal`, as DESIGN.md's claim-group note describes G07.

## Verification

- Unit tests `test/L62-ieee.test.js`: 6 blocks, all passing in the bare tree.
- Public examples (`examples/L62-ieee.json`, 12 cases): 1/12 in the bare tree (ex6, the only one whose
  `needs` are all landed) and 9/12 with the finished L08/L10/L26/L28/L30/L34/L49 files overlaid. The
  three overlay failures are not this leaf — each was reproduced with an arithmetic-made double in
  place of this leaf's producer, so the divergence sits in the other leaf's operator:
  - ex1 (`%` of infinities) and ex5 (`"abc" * nan` answering `""`): L10-multiplicative's operators on
    non-finite doubles (jq answers 0 / -1 and NaN respectively);
  - ex12 (`.[nan] = 9` answering `[9,1,2]`): L28-setpath-del / L30-assign treat a NaN path key as
    index 0 instead of raising `Cannot set array element at NaN index`.
- Differential battery vs the jq 1.8.2 binary (shared with L63): 148/148 canonical run-records
  byte-identical, producers and predicates over every input type included.
- Regression: L04-basics + L12-call public examples (16 records) byte-identical with this leaf in
  place vs its stub.

Path mode needs nothing extra: the producers build a fresh double and the predicates a fresh boolean,
so the identity rule of DESIGN.md "Path mode" covers all five.
