# L63-finites

`src/builtins/finites.js` — the three /0 builtins `isfinite finites normals`: the last predicate and
the two stream filters defined through the predicates. Weight 1, layer builtins; parents L12-call
(landed) and L10-multiplicative; claim group G07-ieee with L62-ieee.

## Semantics

All probed against the real jq 1.8.2 binary.

- **`isfinite` is "a number that is not infinite" — NaN included.** It answers false for every
  non-number (like its L62 siblings, it never raises) and false for +Infinity and -Infinity, but
  **true for NaN**: `nan | isfinite` is true, as is `(infinite - infinite) | isfinite`. This is not
  C's `isfinite` macro, which refuses NaN; jq's predicate is exactly "number and not one of the two
  infinities", so the implementation is that, with the double read through core's `numberValue`.
- **`finites` and `normals` are jq's own definitions through the predicates** (src/builtin.jq:
  `def finites: select(isfinite)`, `def normals: select(isnormal)`), written as `gen` builtins in the
  shape L20-map-select set for the selectors: the input is yielded unchanged when the predicate holds
  and not at all when it does not. `finites` therefore passes NaN (a run prints it as `null`) along
  with every finite number, and drops the infinities and every non-number; `normals` passes only
  normal doubles — 0, -0 and the subnormals are dropped. `normals` calls L62's exported
  `isnormalValue`, so the group is defined through the predicates in code as well as in name.
- **Stream errors are the evaluator's.** An error raised while the input stream is being produced
  passes through untouched: `(1, error("boom"), 2) | finites` yields 1, then the error — the same
  record the binary gives, covered in the unit tests and the differential battery.

There is **no public examples file for L63** in the seed (`examples/L62-ieee.json` exists; no
`L63-finites.json`), so the leaf is pinned by its unit tests and the differential battery instead.

## Verification

- Unit tests `test/L63-finites.test.js`: 5 blocks, all passing in the bare tree.
- Differential battery vs the jq 1.8.2 binary (shared with L62): 148/148 canonical run-records
  byte-identical, including the mixed-type streams through `finites`/`normals`, the error-mid-stream
  records, and NaN passing `finites`. (One battery case was dropped as untestable, not failed: a
  NaN/±Infinity *input* cannot be carried by JSON text to the binary's stdin; the same values produced
  by filters inside the stream cases cover the behaviour.)
- Regression: L04-basics + L12-call public examples (16 records) byte-identical with this leaf in
  place vs its stub.

Path mode needs nothing extra: `isfinite` builds a fresh boolean, and `finites`/`normals` pass their
input on unchanged, so the identity rule of DESIGN.md "Path mode" covers all three.
