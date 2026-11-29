# L84-literal-parse

`tonumber` of a string and `fromjson` make literals of the numbers they read, as jq 1.8.2 does.
`src/conformance/literal-parse.js` is the whole leaf; it registers nothing and refines the two builtins
L48-convert and L49-fromjson registered, per DESIGN.md "Wave 4: conformance".

## The refinements

- Both refinements wrap outside the plain shim L81 put round every builtin, so each sees its input as it is
  and calls the entry it wraps for what it leaves alone. What either builtin accepts, and the wording of the
  messages either raises, stay L48's and L49's.
- `tonumber/0`: a literal input is given back as it is. A string the wrapped builtin accepts as a decimal
  becomes the literal of the string's text. A number input goes to the wrapped builtin, which returns it.
  Anything else is refused here with L48's message (core/messages.js `typeError`) quoted against the input
  as it is — behind the shim the message would quote a literal by its double, where jq quotes it by its
  text (`[1.000] | tonumber` is `array ([1.000]) cannot be parsed as a number`).
- `fromjson/0`: a non-string input is refused here with L49's message, quoted the same way
  (`1.000 | fromjson` is `number (1.000) only strings can be parsed`). A string goes to the wrapped builtin,
  whose parser reads it with jq's own messages; the numbers it read are then made literals in its answer.

## The literal of a read number

A read number becomes a literal through L81's `parseDecimal` and `literalOf`, with the one correction
decNumber itself applies (jq reads a literal through `decNumberFromString` in its context):

- the words `inf`, `infinity`, `nan`, `snan` make no literal: jq answers the plain double for them;
- a coefficient of zero keeps its sign and has its exponent clamped into range (`0e9999999999` is
  `0E+999999999`);
- a nonzero number whose adjusted exponent passes 999999999 overflows: no literal, the plain double
  (an infinity) stands (`1e1000000000`);
- a number whose exponent falls below −1147483646 is rounded away digit by digit at that exponent, half
  up, to zero when nothing is left (`25e-1147483647` is `3E-1147483646`, `4e-1147483647` is
  `0E-1147483646`).

## fromjson: finding the numbers again

The wrapped builtin has already validated the text and built the plain value, losing each number's text.
A scan of the text (valid JSON, since the parse succeeded) records every decimal token under the path of
the value it became: an object's member under its decoded key, an array's under its index, a repeated key
keeping its last token, as the parser keeps its last value. The answer is then rebuilt along those paths
with each number replaced by its token's literal, and every container that gains a literal is marked
(`noteContainer`), so the mark core keeps — every container that holds a literal is marked — holds for
`fromjson`'s answers too. A token the scan and the value disagree on (the rebuilt number's token does not
read back to the value) is left plain.
