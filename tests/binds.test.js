import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bindPress, saveKeys, resetKeys } from '../public/js/binds.js';
import { loadKeys, defaultKeys, slotFor } from '../public/js/controls.js';

const keys = ['1', '2', 'shift+1'];

test('the hovered slot takes the key, shift combos included', () => {
  assert.deepEqual(bindPress(keys, 1, 'shift+q').keys, ['1', 'shift+q', 'shift+1']);
  assert.deepEqual(keys, ['1', '2', 'shift+1'], 'input untouched');
});

test('a key already in use swaps places', () => {
  assert.deepEqual(bindPress(keys, 0, 'shift+1').keys, ['shift+1', '2', '1']);
  assert.deepEqual(bindPress(keys, 0, '1').keys, keys);
});

test('escape clears the hovered slot, or leaves bind mode', () => {
  assert.deepEqual(bindPress(keys, 1, 'escape').keys, ['1', '', 'shift+1']);
  assert.equal(bindPress(keys, null, 'escape').exit, true);
  assert.deepEqual(bindPress(keys, null, 'q'), {});
  assert.equal(slotFor(['1', '', '3'], '2', false), -1);
});

test('movement and system keys cannot be taken', () => {
  for (const k of ['w', 'shift+a', 'd', ' ', 'tab', 'x', 'arrowup', 'enter', '[', ']']) {
    const r = bindPress(keys, 0, k);
    assert.ok(r.error && !r.keys, k);
  }
});

test('bindings are saved per class and can be reset', () => {
  const store = new Map();
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
  const mine = bindPress(defaultKeys('rogue'), 0, 'shift+q').keys;
  saveKeys('rogue', mine);
  assert.deepEqual(loadKeys('rogue'), mine);
  assert.deepEqual(loadKeys('rimecaller'), defaultKeys('rimecaller'));
  assert.deepEqual(resetKeys('rogue'), defaultKeys('rogue'));
  assert.deepEqual(loadKeys('rogue'), defaultKeys('rogue'));
});
