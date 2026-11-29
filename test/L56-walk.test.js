// L56-walk: walk(f) rebuilds a value bottom-up — children first, then f at every node — with objects taking
// only the first output of each child's walk (map_values) and arrays collecting them all (map).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('identity and constant filters, f at every node', () => {
  assert.deepEqual(run('walk(.)', { x: 0 }), [{ x: 0 }]);
  assert.deepEqual(run('walk(.)', [1, [2, { a: 's' }], null, true]), [[1, [2, { a: 's' }], null, true]]);
  assert.deepEqual(run('walk(1)', { x: 0 }), [1]);
  assert.deepEqual(run('[walk(.,1)]', { x: 0 }), [[{ x: 0 }, 1]]);
  assert.deepEqual(run('walk(.)', null), [null]);
  assert.deepEqual(run('walk(.)', 'leaf'), ['leaf']);
});

test('bottom-up: children are walked before f sees the parent', () => {
  const bump = 'walk(if type == "number" then . + 1 else . end)';
  assert.deepEqual(run(bump, { a: [1, 2], b: { c: 3 } }), [{ a: [2, 3], b: { c: 4 } }]);
  // f sees the rebuilt container: the sums are over already-bumped elements, 3+4 below and 2+7 at the root.
  assert.deepEqual(run('walk(if type == "array" then .[0] + .[-1] else . + 1 end)', [1, [2, 3]]), [9]);
  // A type f changes is not walked again: the new array's 100 is not revisited as a number node.
  assert.deepEqual(run('walk(if type == "number" then [.] else . end)', { a: 1 }), [{ a: [1] }]);
});

test('multi-output f: arrays collect every output, objects keep the first', () => {
  const two = 'walk(if type == "number" then (., . * 10) else . end)';
  assert.deepEqual(run(two, [1, [2]]), [[1, 10, [2, 20]]]);
  assert.deepEqual(run(two, { a: { x: 1 }, b: [1, 2] }), [{ a: { x: 1 }, b: [1, 10, 2, 20] }]);
});

test('empty f: object keys are deleted, array elements dropped', () => {
  const drop = 'walk(if type == "number" then empty else . end)';
  assert.deepEqual(run(drop, { a: 1, b: { c: 2, d: 's' } }), [{ b: { d: 's' } }]);
  assert.deepEqual(run(drop, [1, 's', [2, null]]), [['s', [null]]]);
  assert.deepEqual(run('walk(empty)', { a: 1 }), []);
});

test('errors: raised inside a container abort it; behind an object value\'s first output they never surface', () => {
  fails('walk(if type == "number" then (., error("boom")) else . end)', [1], 'boom');
  fails('walk(if type == "string" then error("leaf") else . end)', { a: ['s'] }, 'leaf');
  assert.deepEqual(run('walk(if type == "number" then (., error("boom")) else . end)', { a: 1 }), [{ a: 1 }]);
  fails('walk(error("root"))', 1, 'root');
});

test('empty containers and immutability', () => {
  assert.deepEqual(run('walk(if type == "number" then . + 1 else . end)', { a: [], b: {} }), [{ a: [], b: {} }]);
  const input = { a: [1, { b: 2 }] };
  run('walk(if type == "number" then . * 100 else . end)', input);
  assert.deepEqual(input, { a: [1, { b: 2 }] });
});
