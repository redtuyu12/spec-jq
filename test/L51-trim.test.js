// L51-trim: `trim`, `ltrim` and `rtrim` over jq's whitespace set (the Unicode White_Space property), and
// jq's message for a non-string input.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

// Every code point of jq's whitespace set, in order: U+0009–U+000D, U+0020, U+0085, U+00A0, U+1680,
// U+2000–U+200A, U+2028, U+2029, U+202F, U+205F, U+3000.
const WS = '\t\n\u000b\f\r \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000';

test('strips ASCII whitespace from the ends each builtin owns', () => {
  assert.deepEqual(run('trim', '  abc  '), ['abc']);
  assert.deepEqual(run('ltrim', '  abc  '), ['abc  ']);
  assert.deepEqual(run('rtrim', '  abc  '), ['  abc']);
  assert.deepEqual(run('trim', '\n\t\r\f\u000babc\u000b\f\r\t\n'), ['abc']);
  assert.deepEqual(run('trim, ltrim, rtrim', ' a '), ['a', 'a ', ' a']);
});

test('strips the whole Unicode whitespace set, and nothing else', () => {
  assert.deepEqual(run('trim', WS + 'abc' + WS), ['abc']);
  assert.deepEqual(run('ltrim', WS + 'abc' + WS), ['abc' + WS]);
  assert.deepEqual(run('rtrim', WS + 'abc' + WS), [WS + 'abc']);
  // Not whitespace in jq: U+FEFF, U+200B, U+180E, U+2060, the other controls, DEL.
  for (const kept of ['\ufeff', '\u200b', '\u180e', '\u2060', '\u0007', '\u001f', '\u007f', '\u0086']) {
    assert.deepEqual(run('trim', kept + 'a' + kept), [kept + 'a' + kept]);
  }
});

test('empty, all-whitespace and interior cases', () => {
  assert.deepEqual(run('trim', ''), ['']);
  assert.deepEqual(run('trim', WS), ['']);
  assert.deepEqual(run('ltrim', WS), ['']);
  assert.deepEqual(run('rtrim', WS), ['']);
  assert.deepEqual(run('trim', 'a b\tc'), ['a b\tc']);
  assert.deepEqual(run('trim', 'abc'), ['abc']);
});

test('non-BMP characters at the ends are never split or stripped', () => {
  assert.deepEqual(run('trim', ' \u{1f600} '), ['\u{1f600}']);
  assert.deepEqual(run('rtrim', 'a\u{1f600}\u3000'), ['a\u{1f600}']);
  assert.deepEqual(run('ltrim', '\u3000\u{1f600}a'), ['\u{1f600}a']);
});

test('a non-string input raises jq\'s message, the same for all three', () => {
  for (const input of [123, null, true, [1], { a: 1 }]) {
    fails('trim', input, 'trim input must be a string');
    fails('ltrim', input, 'trim input must be a string');
    fails('rtrim', input, 'trim input must be a string');
  }
  assert.deepEqual(run('try trim catch .', 123), ['trim input must be a string']);
});
