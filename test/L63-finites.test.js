// L63-finites: isfinite is "a number that is not infinite" (NaN included); finites and normals pass
// their input through unchanged exactly when the matching predicate holds.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];

test('isfinite on numbers: everything but the infinities, NaN included', () => {
  for (const input of [0, -0, 1, -1, 0.5, 5e-324, 1e308]) {
    assert.deepEqual(run('isfinite', input), [true], `isfinite of ${input}`);
  }
  assert.deepEqual(run('infinite | isfinite', null), [false]);
  assert.deepEqual(run('-infinite | isfinite', null), [false]);
  assert.deepEqual(run('nan | isfinite', null), [true]);
  assert.deepEqual(run('(infinite - infinite) | isfinite', null), [true]);
});

test('isfinite answers false for every non-number, never an error', () => {
  for (const input of [null, true, false, 'a', '', [], [1], {}]) {
    assert.deepEqual(run('isfinite', input), [false], `isfinite of ${JSON.stringify(input)}`);
  }
});

test('finites passes finite numbers and NaN, drops the rest', () => {
  const out = run('.[] | finites', [1, Infinity, -Infinity, NaN, 'a', null, true, [], {}, 5e-324, 0, 2.5]);
  assert.equal(out.length, 5);
  assert.equal(out[0], 1);
  assert.ok(Number.isNaN(out[1]), 'NaN passes finites');
  assert.deepEqual(out.slice(2), [5e-324, 0, 2.5]);
  assert.deepEqual(run('infinite | finites', null), []);
  assert.deepEqual(run('"a" | finites', null), []);
});

test('normals passes normal doubles only', () => {
  const out = run('(1, infinite, nan, "a", null, 5e-324, 0, -0, 2.5, -7, 2.2250738585072014e-308) | normals', null);
  assert.deepEqual(out, [1, 2.5, -7, 2.2250738585072014e-308]);
  assert.deepEqual(run('5e-324 | normals', null), []);
  assert.deepEqual(run('0 | normals', null), []);
});

test('an error in the input stream is the evaluator\'s, untouched', () => {
  const seen = [];
  assert.throws(() => {
    for (const value of jq('(1, error("boom"), 2) | finites', null)) seen.push(value);
  }, (e) => e.name === 'JqError' && e.value === 'boom');
  assert.deepEqual(seen, [1]);
});
