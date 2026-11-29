// L70-regex: test and match over the Oniguruma subset, with jq's match objects, code point offsets, flag
// handling and argument errors.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const plain = (v) => (v !== null && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
const run = (filter, input) => [...jq(filter, input)].map(plain);
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
const R = String.raw;

test('test returns one boolean; match reports offset, length, string and captures in code points', () => {
  assert.deepEqual(run('test("l+")', 'hello'), [true]);
  assert.deepEqual(run('test("z")', 'abc'), [false]);
  assert.deepEqual(run(R`match("llo")`, 'héllo'), [{ offset: 2, length: 3, string: 'llo', captures: [] }]);
  assert.deepEqual(run(R`match("b")`, '𝄞b'), [{ offset: 1, length: 1, string: 'b', captures: [] }]);
  assert.deepEqual(run('match("z")', 'abc'), []);
  assert.deepEqual(run(R`match("(a)(b)?")`, 'xa'), [{
    offset: 1, length: 1, string: 'a',
    captures: [
      { offset: 1, length: 1, string: 'a', name: null },
      { offset: -1, length: 0, string: null, name: null },
    ],
  }]);
  assert.deepEqual(run(R`match("(?<n>a)")`, 'a'), [{
    offset: 0, length: 1, string: 'a',
    captures: [{ offset: 0, length: 1, string: 'a', name: 'n' }],
  }]);
});

test('global iteration advances past empty matches, and n skips them', () => {
  assert.deepEqual(run(R`match("a*";"g")`, 'baab').map((m) => [m.offset, m.string]), [[0, ''], [1, 'aa'], [3, ''], [4, '']]);
  assert.deepEqual(run(R`match("a*";"gn")`, 'baab').map((m) => m.string), ['aa']);
  assert.deepEqual(run('test("";"n")', 'a'), [false]);
  assert.deepEqual(run(R`match("o";"g")`, 'foo boo').map((m) => m.offset), [1, 2, 5, 6]);
});

test('anchors and dot: ^ and $ are string anchors, m is dotall, (?m:) is line anchors', () => {
  assert.deepEqual(run('test("^b")', 'a\nb'), [false]);
  assert.deepEqual(run('test("(?m:^b)")', 'a\nb'), [true]);
  assert.deepEqual(run('test("a.b")', 'a\nb'), [false]);
  assert.deepEqual(run('test("a.b";"m")', 'a\nb'), [true]);
  assert.deepEqual(run('test("a.b";"p")', 'a\nb'), [true]);
  assert.deepEqual(run(R`test("\\Aa\\z")`, 'a'), [true]);
  assert.deepEqual(run(R`test("a\\Z")`, 'a\n'), [true]);
});

test('flags i and x, and inline options', () => {
  assert.deepEqual(run('test("abc";"i")', 'AbC'), [true]);
  assert.deepEqual(run('test("é";"i")', 'É'), [true]);
  assert.deepEqual(run('test("a b c";"x")', 'abc'), [true]);
  assert.deepEqual(run('test("[a ]";"x")', ' '), [true]);
  assert.deepEqual(run('test("(?i)a(?-i)b")', 'Ab'), [true]);
  assert.deepEqual(run('test("(?i)a(?-i)b")', 'AB'), [false]);
});

test('classes and escapes are Unicode-aware, as in Oniguruma', () => {
  assert.deepEqual(run(R`test("\\d")`, '٣'), [true]);
  assert.deepEqual(run(R`test("\\w")`, 'é'), [true]);
  assert.deepEqual(run(R`test("\\s")`, ' '), [true]);
  assert.deepEqual(run('test("[[:digit:]]")', '٣'), [true]);
  assert.deepEqual(run('test("[[:alpha:]]")', 'é'), [true]);
  assert.deepEqual(run('test("[[:^alpha:]]")', '5'), [true]);
  assert.deepEqual(run(R`test("\\p{Greek}")`, 'α'), [true]);
  assert.deepEqual(run(R`test("\\h")`, 'F'), [false]);
  assert.deepEqual(run(R`test("\\h")`, 'h'), [true]);
  assert.deepEqual(run(R`test("\\x{41}\\101")`, 'AA'), [true]);
  assert.deepEqual(run(R`test("\\Q.\\E")`, '.'), [true]);
  assert.deepEqual(run(R`test("\\Q.\\E")`, 'x'), [false]);
});

test('quantifiers: lazy, possessive, atomic, stacked, braces', () => {
  assert.deepEqual(run('test("a+?a")', 'aa'), [true]);
  assert.deepEqual(run('test("a++a")', 'aa'), [false]);
  assert.deepEqual(run('test("(?>a+)a")', 'aa'), [false]);
  assert.deepEqual(run('test("a**")', 'a'), [true]);
  assert.deepEqual(run('test("a{2,3}")', 'aa'), [true]);
  assert.deepEqual(run('test("a{,3}")', 'aa'), [false]);
  assert.deepEqual(run('test("a{,3}")', 'a{,3}'), [true]);
});

test('backreferences, named and numeric', () => {
  assert.deepEqual(run(R`test("(a)\\1")`, 'aa'), [true]);
  assert.deepEqual(run(R`test("(?<n>a)\\k<n>")`, 'aa'), [true]);
  assert.deepEqual(run(R`match("(?<y>\\d{4})-(?<m>\\d{2})")`, '2026-11')[0].captures.map((c) => c.name), ['y', 'm']);
  assert.throws(() => run(R`test("(a|b)\\2")`, 'ab'), (e) => e.name === 'JqError' && /^Regex failure: /.test(e.value));
});

test('the array form of the regex argument, and ignored extra elements', () => {
  assert.deepEqual(run('test(["A","i"])', 'a'), [true]);
  assert.deepEqual(run('test(["a","i","x"])', 'A'), [true]);
  assert.deepEqual(run(R`match(["a+","g"])`, 'baab').map((m) => m.string), ['aa']);
});

test('argument errors carry jq values, in jq order', () => {
  fails('test(1)', 'a', 'number not a string or array');
  fails('test(true)', 'a', 'boolean not a string or array');
  fails('test("a")', 1, 'number (1) cannot be matched, as it is not a string');
  fails('test("a";1)', 'a', 'number (1) is not a string');
  fails('test("a";"q")', 'a', 'q is not a valid modifier string');
  fails('test("a";"aq")', 'a', 'aq is not a valid modifier string');
  fails('test([])', 'a', 'array not a string or array');
  fails('test([1])', 'a', 'number (1) is not a string');
  fails('test(["a",1])', 'a', 'number (1) is not a string');
  assert.throws(() => run('test("(")', 'a'), (e) => e.name === 'JqError' && /^Regex failure: /.test(e.value));
});

test('multiple argument outputs give multiple results', () => {
  assert.deepEqual(run('test(("a","b"))', 'b'), [false, true]);
  assert.deepEqual(run(R`match(("x","a"))`, 'a').map((m) => m.string), ['a']);
});
