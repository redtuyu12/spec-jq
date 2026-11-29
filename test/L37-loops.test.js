// L37-loops: while(cond; update), until(cond; next) and repeat(f).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
// jq's objects have a null prototype, which deepStrictEqual distinguishes from a literal's; compare by JSON.
const same = (actual, expected) => assert.equal(JSON.stringify(actual), JSON.stringify(expected));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

/** The outputs before the error, and the error's value: [outputs, value]. */
const partial = (filter, input) => {
  const outputs = [];
  try {
    for (const value of jq(filter, input)) outputs.push(value);
  } catch (e) {
    assert.equal(e.name, 'JqError');
    return [outputs, e.value];
  }
  throw new Error('expected an error');
};

/** The first n outputs of a stream that may not end. */
const take = (n, filter, input) => {
  const outputs = [];
  const it = jq(filter, input);
  for (let i = 0; i < n; i += 1) {
    const step = it.next();
    assert.equal(step.done, false);
    outputs.push(step.value);
  }
  return outputs;
};

test('while emits the value, then steps with update while cond holds on the current value', () => {
  same(run('while(.<3; .+1)', 0), [0, 1, 2]);
  same(run('while(.<100; .+.)', 1), [1, 2, 4, 8, 16, 32, 64]);
  same(run('while(false; .+1)', 0), []);
  same(run('while(.<0; .+1)', 0), []);
  same(run('while(.; .+1)', null), []);
  same(run('while(.; .+1)', false), []);
  same(run('while(.; empty)', ''), ['']);
  same(run('while(.; empty)', 0), [0]);
});

test('while forks on every output of cond and of update, depth-first', () => {
  same(run('while(empty; .+1)', 0), []);
  same(run('while(true; empty)', 0), [0]);
  same(run('while((true, true); empty)', 5), [5, 5]);
  same(run('while((false, true); empty)', 5), [5]);
  same(run('while(.<3; .+1, .+2)', 0), [0, 1, 2, 2]);
  same(run('while(.<3; .+1) | . + 100', 0), [100, 101, 102]);
});

test('until emits only the first value cond holds on, once per truthy output', () => {
  same(run('until(.>5; .+1)', 0), [6]);
  same(run('until(true; .+1)', 7), [7]);
  same(run('until(.<1; .-1)', 3), [0]);
  same(run('until(empty; .+1)', 0), []);
  same(run('until((true, true); .+1)', 5), [5, 5]);
  same(run('until(if .<2 then (false, true) else true end; .+1)', 0), [2, 1, 0]);
});

test('errors of cond and update raise where they stand, after the outputs before them', () => {
  fails('while(error("x"); .)', 0, 'x');
  fails('until(error("x"); .)', 0, 'x');
  fails('repeat(error("x"))', 0, 'x');
  same(partial('while(true; error("x"))', 0), [[0], 'x']);
  same(partial('until(.>2; if .==1 then error("mid") else .+1 end)', 0), [[], 'mid']);
  same(partial('while(if .==0 then (true, error("c")) else false end; .+1)', 0), [[0], 'c']);
});

test('repeat cycles f on the same input, lazily and without end', () => {
  same(take(5, 'repeat(.+1)', 0), [1, 1, 1, 1, 1]);
  same(take(5, 'repeat((1, 2))', null), [1, 2, 1, 2, 1]);
  same(take(3, 'repeat(.)', 'a'), ['a', 'a', 'a']);
  same(take(4, 'while(true; .+1)', 0), [0, 1, 2, 3]);
});

test('nothing runs before the consumer pulls, and a long loop does not nest', () => {
  const it = jq('while((true, error("later")); .+1)', 0);
  assert.equal(it.next().value, 0);
  assert.equal(run('while(.<2000; .+1)', 0).length, 2000);
  assert.equal(run('until(.>=2000; .+1)', 0)[0], 2000);
});
