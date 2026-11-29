// L84-literal-parse: `tonumber` of a string and `fromjson` make literals of the numbers they read, and
// `tonumber` of a literal gives it back as it is; the words and the values neither accepts stay plain, and the
// messages either raises stay L48's and L49's, quoted against the input as it is. There is no public example
// file for this leaf; these tests pin the behaviour DESIGN.md "Wave 4: conformance" specifies, checked against
// jq 1.8.2. Run in a tree where the parents (L81, L48, L49) have landed.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { jq } from '../src/index.js';

function run(filter, input = null) {
  return [...jq(filter, input)];
}

test('tonumber of a string makes the literal of its text', () => {
  assert.deepEqual(run('"1.000" | tonumber | tojson'), ['1.000']);
  assert.deepEqual(run('"1e3" | tonumber | tojson'), ['1E+3']);
  assert.deepEqual(run('"100e-2" | tonumber | tojson'), ['1.00']);
  assert.deepEqual(run('"+1.50" | tonumber | tojson'), ['1.50']);
  assert.deepEqual(run('"-0" | tonumber | tojson'), ['-0']);
  assert.deepEqual(run('".5" | tonumber | tojson'), ['0.5']);
  assert.deepEqual(run('"1." | tonumber | tojson'), ['1']);
  assert.deepEqual(run('"0.0000001" | tonumber | tojson'), ['1E-7']);
  assert.deepEqual(run('"007" | tonumber | tojson'), ['7']);
  assert.deepEqual(run('"123456789012345678901234567890" | tonumber | tojson'), ['123456789012345678901234567890']);
});

test('tonumber of a literal gives it back as it is; its double is the literal one', () => {
  assert.deepEqual(run('1.000 | tonumber | tojson'), ['1.000']);
  assert.deepEqual(run('"1.000" | tonumber | tonumber | tojson'), ['1.000']);
  assert.deepEqual(run('"1e17" | tonumber | . + 0 | tojson'), ['1e+17']);
  assert.deepEqual(run('"1.000" | tonumber | tostring'), ['1.000']);
  assert.deepEqual(run('"1.000" | tonumber | "x\\(.)y"'), ['x1.000y']);
});

test('the words tonumber accepts stay plain doubles', () => {
  assert.deepEqual(run('"inf" | tonumber | tojson'), ['1.7976931348623157e+308']);
  assert.deepEqual(run('"-Infinity" | tonumber | tojson'), ['-1.7976931348623157e+308']);
  assert.deepEqual(run('"nan" | tonumber | tojson'), ['null']);
  assert.deepEqual(run('"snan" | tonumber | tojson'), ['null']);
});

test('decNumber range: overflow is a plain infinity, underflow rounds away at the smallest exponent', () => {
  assert.deepEqual(run('"1e1000000000" | tonumber | tojson'), ['1.7976931348623157e+308']);
  assert.deepEqual(run('"10e999999999" | tonumber | tojson'), ['1.7976931348623157e+308']);
  assert.deepEqual(run('"0e9999999999" | tonumber | tojson'), ['0E+999999999']);
  assert.deepEqual(run('"1e-9999999999" | tonumber | tojson'), ['0E-1147483646']);
  assert.deepEqual(run('"25e-1147483647" | tonumber | tojson'), ['3E-1147483646']);
  assert.deepEqual(run('"5e-1147483647" | tonumber | tojson'), ['1E-1147483646']);
  assert.deepEqual(run('"4e-1147483647" | tonumber | tojson'), ['0E-1147483646']);
});

test('tonumber refuses the rest with L48\'s message, a literal quoted by its text', () => {
  assert.deepEqual(run('"abc" | try tonumber catch .'), ['string ("abc") cannot be parsed as a number']);
  assert.deepEqual(run('true | try tonumber catch .'), ['boolean (true) cannot be parsed as a number']);
  assert.deepEqual(run('[1.000] | try tonumber catch .'), ['array ([1.000]) cannot be parsed as a number']);
  assert.deepEqual(run('(1.000 + 0) | tonumber'), [1]);
});

test('fromjson makes literals of the numbers it reads, at any depth', () => {
  assert.deepEqual(run('"[1e3]" | fromjson | tojson'), ['[1E+3]']);
  assert.deepEqual(run('"1.000" | fromjson | tojson'), ['1.000']);
  assert.deepEqual(run('"{\\"a\\": 1.50, \\"b\\": [2.500, {\\"c\\": 3e2}]}" | fromjson | tojson'),
    ['{"a":1.50,"b":[2.500,{"c":3E+2}]}']);
  assert.deepEqual(run('"[0e3, -0, +12.500e-1]" | fromjson | tojson'), ['[0E+3,-0,1.2500]']);
  assert.deepEqual(run('"[[[[1.250]]]]" | fromjson | .[0][0][0][0] | tojson'), ['1.250']);
  assert.deepEqual(run('"  [1.000]  " | fromjson | tojson'), ['[1.000]']);
});

test('fromjson: a repeated key keeps its last value and its text; the words stay plain', () => {
  assert.deepEqual(run('"{\\"a\\": 1.0, \\"a\\": 2.00}" | fromjson | tojson'), ['{"a":2.00}']);
  assert.deepEqual(run('"{\\"a\\": [1.0], \\"a\\": 5}" | fromjson | tojson'), ['{"a":5}']);
  assert.deepEqual(run('"[inf, nan]" | fromjson | tojson'), ['[1.7976931348623157e+308,null]']);
  assert.deepEqual(run('"[1e1000000000]" | fromjson | tojson'), ['[1.7976931348623157e+308]']);
});

test('fromjson refuses with L49\'s messages, a literal quoted by its text', () => {
  assert.deepEqual(run('"x" | try fromjson catch .'),
    ["Invalid numeric literal at EOF at line 1, column 1 (while parsing 'x')"]);
  assert.deepEqual(run('1.000 | try fromjson catch .'), ['number (1.000) only strings can be parsed']);
  assert.deepEqual(run('[1.000] | try fromjson catch .'), ['array ([1.000]) only strings can be parsed']);
});
