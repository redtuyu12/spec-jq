// L62-ieee: the producers infinite/nan ignore their input and yield the two doubles; the predicates
// isnan/isinfinite/isnormal answer false for every non-number and the IEEE fact for a number.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];

test('the producers yield their double for any input', () => {
  for (const input of [null, true, false, 0, 1.5, 'a', '', [], [1], {}]) {
    assert.deepEqual(run('infinite', input), [Infinity]);
    const [nan] = run('nan', input);
    assert.ok(Number.isNaN(nan), `nan on ${JSON.stringify(input)}`);
  }
  assert.deepEqual(run('-infinite', null), [-Infinity]);
  assert.deepEqual(run('infinite | type', null), ['number']);
  assert.deepEqual(run('nan | type', null), ['number']);
});

test('the predicates on ordinary numbers', () => {
  assert.deepEqual(run('isnan', 1), [false]);
  assert.deepEqual(run('isinfinite', 1), [false]);
  assert.deepEqual(run('isnormal', 1), [true]);
  assert.deepEqual(run('isnormal', -0.5), [true]);
  assert.deepEqual(run('isnormal', 1e308), [true]);
});

test('zero and the subnormals are finite but not normal', () => {
  for (const input of [0, -0, 5e-324, -5e-324, 2.225073858507201e-308]) {
    assert.deepEqual(run('isnormal', input), [false], `isnormal of ${input}`);
    assert.deepEqual(run('isinfinite', input), [false]);
    assert.deepEqual(run('isnan', input), [false]);
  }
  assert.deepEqual(run('isnormal', 2.2250738585072014e-308), [true]);
  assert.deepEqual(run('isnormal', -2.2250738585072014e-308), [true]);
});

test('the predicates on the produced doubles', () => {
  assert.deepEqual(run('infinite | isnan', null), [false]);
  assert.deepEqual(run('infinite | isinfinite', null), [true]);
  assert.deepEqual(run('infinite | isnormal', null), [false]);
  assert.deepEqual(run('-infinite | isinfinite', null), [true]);
  assert.deepEqual(run('nan | isnan', null), [true]);
  assert.deepEqual(run('nan | isinfinite', null), [false]);
  assert.deepEqual(run('nan | isnormal', null), [false]);
  assert.deepEqual(run('(infinite - infinite) | isnan', null), [true]);
});

test('the predicates answer false for every non-number, never an error', () => {
  for (const input of [null, true, false, 'a', '', [], [1], {}]) {
    for (const name of ['isnan', 'isinfinite', 'isnormal']) {
      assert.deepEqual(run(name, input), [false], `${name} of ${JSON.stringify(input)}`);
    }
  }
});

test('the produced doubles compare as doubles', () => {
  assert.deepEqual(run('infinite | . > 1e308', null), [true]);
  assert.deepEqual(run('-infinite | . < -1e308', null), [true]);
  assert.deepEqual(run('nan | . == .', null), [false]);
  assert.deepEqual(run('infinite | . + 1 | isinfinite', null), [true]);
  assert.deepEqual(run('nan | . + 1 | isnan', null), [true]);
});
