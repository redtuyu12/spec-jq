# L51-trim

`src/builtins/trim.js` — the builtins `trim/0`, `ltrim/0` and `rtrim/0`: each strips jq's whitespace from
the ends of a string, `trim` from both, `ltrim` from the left only, `rtrim` from the right only. Weight 2,
layer builtins; parents L12-call and L15-try, both landed.

## The whitespace set

jq's set is exactly the Unicode **White_Space** property — 25 code points, no more, no fewer:

- U+0009–U+000D (tab, LF, VT, FF, CR) and U+0020 (space);
- U+0085 (NEL) and U+00A0 (no-break space);
- U+1680, U+2000–U+200A, U+2028, U+2029, U+202F, U+205F and U+3000.

Probed against a real jq-1.8.2 binary, one candidate at a time at each end for each of the three builtins:
every code point above is stripped, and these are **kept** — the other C0 controls (U+0000–U+0008,
U+000E–U+001F), DEL, the other C1 controls (U+0080–U+0084, U+0086–U+009F), U+180E, U+200B, U+2060 and
U+FEFF (the BOM is not whitespace to jq). The set is held as a `Set` of code points and the scan runs by
code point from each end, so interior whitespace is never touched and a non-BMP character at an end is
met whole — its code point is never in the set, and its surrogate pair is never split.

## Errors

A non-string input raises a `JqError` whose value is the plain string `trim input must be a string` —
the same message for `ltrim` and `rtrim` too (it is not the `<type> (<value>) …` type-error shape; jq
words this one directly, and `try trim catch .` on `123` answers exactly that string in jq-1.8.2).

Path mode needs nothing extra: these builtins build a fresh string from their input, so the identity rule
of DESIGN.md "Path mode" covers them.

## Verification

- Public examples (`examples/L51-trim.json`, 3 cases): **3/3** through `tools/run.mjs`, run with the
  finished L08-collections, L10-multiplicative and L20-map-select files overlaid (ex1's `map` is L20;
  that is the submission state once the parents land; overlays restored afterwards). In the bare checkout
  ex2 and ex3 pass and ex1 waits on L20's stub, not on this leaf.
- Differential battery against a real jq-1.8.2 binary (`/tmp/jq182`): **157/157 identical**, outputs and
  error values alike — every stripped and kept candidate code point at each end for each builtin, the
  full set at both ends, empty and all-whitespace strings, interior whitespace, non-BMP characters at
  the ends, `map(trim)` / `.[] | ltrim` / `.[] | rtrim` compositions, and `try … catch .` over number,
  null, boolean, array and object inputs for all three builtins.
- Unit tests (`test/L51-trim.test.js`, `node --test`): 5/5 pass in the bare checkout.
- Regression: the examples of L04, L12 and L18 (19 cases) all match expect with this leaf in place, and
  the record set is byte-identical to the one with the stub restored — zero regressions.
