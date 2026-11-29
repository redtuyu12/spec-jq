# L70-regex — test and match

`test/1`, `test/2`, `match/1` and `match/2` over the Oniguruma subset jq documents, with jq's argument
handling, match objects and error values. The pattern is parsed into a small tree
(`src/builtins/regex/parse.js`, with `defs.js`, `escapes.js` and `classes.js`) and emitted as a JavaScript
`RegExp` (`emit.js`); `engine.js` runs it and shapes the results. DESIGN.md keeps the cases to the subset
"that can be written over JavaScript's `RegExp` with code point offsets", and invalid-regex error messages
are not compared — only the `Regex failure: ` prefix is jq's.

## Behaviour

- A match is `{offset, length, string, captures}`, offsets and lengths in **code points**. A capture is
  `{offset, length, string, name}`; a group that did not take part reports `offset: -1, length: 0,
  string: null`, and `name` is `null` for unnamed groups. Duplicate group names are allowed and reported as
  separate captures, as in jq. `match` with no match is the empty stream; `test` is one boolean.
- Without `g`, the first match; with `g`, every match, advancing one code point past an empty match. The
  `n` flag skips empty matches (Oniguruma's FIND_NOT_EMPTY).
- The regex argument may be an array `[pattern]` or `[pattern, flags]`; elements past index 1 are ignored.
  A separate flags argument combines with the array's. Errors, in jq's order and wording: a regex that is
  not a string or array (`<type> not a string or array`), a non-string input (`<input> cannot be matched, as
  it is not a string`), a non-string flags value (`<flags> is not a string`), an unknown flag character
  (`<flags> is not a valid modifier string`), then any compile failure as `Regex failure: <message>`.

## The subset

- Classes: ranges, negation, nested classes, POSIX `[:name:]` and `[:^name:]`, and the escapes `\d \s \w`
  (and negations) — all **Unicode-aware**, as in Oniguruma: `\d` is `\p{Nd}`, `\s` is Unicode White_Space,
  `\w` is letters, marks, numbers, connector punctuation and ZWNJ/ZWJ, `\b`/`\B` use the same word set.
  `\p{...}`/`\P{...}` take Oniguruma's names, including bare script names (`\p{Greek}`).
- Anchors: `^` and `$` are string anchors (`$` also matches before a final newline); `\A`, `\z`, `\Z`, `\b`,
  `\B`. The flag `m` is Oniguruma's dotall (`.` matches newline) and `s` has no observable effect; `p` is
  both. Line anchors come from the inline form `(?m:...)`, dotall from `(?s:...)`. Inline options `(?i)`,
  `(?i:...)`, `(?-i)`, `(?x)` (extended: whitespace and `#` comments ignored, also the `x` flag) work per
  group and per branch, as in Oniguruma.
- Groups: capturing, `(?:...)`, named `(?<name>...)` and `(?'name'...)`, lookaheads, atomic `(?>...)`;
  backreferences `\1`–`\99`, `\k<name>`, `\k'name'` (a backreference to a duplicate name tries each group in
  turn). Quantifiers greedy, lazy and possessive (`a++`, `(?>...)` and possessives share one emulation:
  match once inside a lookahead, then require the same text back), stacked quantifiers (`a**`), `{n}`,
  `{n,}`, `{n,m}` (`{,m}` is literal text, as in jq). Escapes: `\xHH`, `\x{...}`, octal, `\cX`, `\M-x`,
  `\Q...\E`, `\R` (a newline sequence), `\e \a \f \v \0`. Letters Oniguruma leaves undefined here (`\h`,
  `\u`, `\y`, ...) are the literal letter, as in jq — `\h` is **not** a hex-digit class in jq's build.
- Flags: `g i x m s n p l`. `l` (FIND_LONGEST) is accepted; see the boundary below.

## Boundaries (verified against jq, kept honest)

- **`l` / FIND_LONGEST is not emulated.** The flag is accepted, but matching stays leftmost-first:
  `match("a|ab";"l")` reports `"a"` where jq reports `"ab"`. JavaScript has no longest-match mode.
- **A backreference to a group that has not taken part matches empty** (JavaScript semantics) where
  Oniguruma fails the match: `test("(a)?\\1")` on `"b"` is `true` here, `false` in jq.
- **Captures inside a repeated group reflect the last iteration only.** JavaScript clears a repeated
  term's captures each iteration; Oniguruma keeps the most recent participation from any iteration:
  `match("(?:(a)|b)+")` on `"ab"` reports the group as not taken part here, `"a"` in jq.
- **Subroutine calls `\g<name>` are refused** with a `Regex failure:` error: JavaScript has no group call,
  and inlining a copy would report the wrong captures.
- The `n` flag's empty-match skip resumes one code point past an empty match's start, an approximation of
  FIND_NOT_EMPTY for patterns that could match empty in more than one way at one position.
- Case-insensitive matching uses JavaScript's Unicode simple case folding, which agreed with Oniguruma on
  every probed pair (including `K`/Kelvin sign, `ſ`/`s`, `ß`/`ẞ`, `σ`/`Σ`).

## Verification

No public examples file exists for this leaf. A 164-case differential battery against the system `jq`
(outputs and error values compared byte-exactly) passes 161; the 3 divergences are the first three
boundaries above. The examples of L04, L12, L15, L18 and L19 still produce their expected records with
this leaf in the tree (the two L15 records that differ from their `expect` differ identically without it —
pre-existing gaps in string repetition and `try`, not this leaf).
