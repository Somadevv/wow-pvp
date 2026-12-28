import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSettings, defaultsFor, KEYS, localBackend } from '../public/js/settings.js';

const memory = (seed = {}) => { const m = new Map(Object.entries(seed)); return { m, get: k => m.get(k) ?? null, set: (k, v) => m.set(k, v) }; };

test('settings use the game\'s own emberpit- keys and fall back to defaults', () => {
  assert.deepEqual(Object.values(KEYS), ['emberpit-volume', 'emberpit-touch', 'emberpit-haptics']);
  const s = createSettings({ backend: memory() });
  assert.deepEqual(s.all(), { volume: 1, touch: 'auto', haptics: 'on' });
});
test('reduced motion starts with haptics off', () => {
  assert.equal(createSettings({ backend: memory(), defaults: defaultsFor({ reducedMotion: true }) }).get('haptics'), 'off');
});
test('stored values are read, and junk is replaced by the default', () => {
  const s = createSettings({ backend: memory({ 'emberpit-volume': '0.4', 'emberpit-touch': 'large', 'emberpit-haptics': 'banana' }) });
  assert.deepEqual(s.all(), { volume: 0.4, touch: 'large', haptics: 'on' });
  const t = createSettings({ backend: memory({ 'emberpit-volume': 'loud' }) });
  assert.equal(t.get('volume'), 1);
  assert.equal(createSettings({ backend: memory({ 'emberpit-volume': '7' }) }).get('volume'), 1);   // clamped
  assert.equal(createSettings({ backend: memory({ 'emberpit-volume': '-3' }) }).get('volume'), 0);
});
test('set stores, validates, and tells listeners only about real changes', () => {
  const b = memory(), s = createSettings({ backend: b }), seen = [];
  s.onChange((n, v) => seen.push([n, v]));
  assert.equal(s.set('volume', 0.5), 0.5);
  assert.equal(b.m.get('emberpit-volume'), '0.5');
  assert.equal(s.set('volume', 0.5), 0.5);                  // same value: silent
  assert.equal(s.set('touch', 'sideways'), 'auto');         // invalid: ignored
  assert.equal(s.set('touch', 'off'), 'off');
  assert.equal(s.set('nope', 1), undefined);
  assert.deepEqual(seen, [['volume', 0.5], ['touch', 'off']]);
});
test('refresh picks up what the menu wrote straight to storage', () => {
  const b = memory(), s = createSettings({ backend: b }), seen = [];
  s.onChange((n, v) => seen.push([n, v]));
  b.m.set('emberpit-touch', 'small');
  s.refresh(); s.refresh();
  assert.equal(s.get('touch'), 'small');
  assert.deepEqual(seen, [['touch', 'small']]);
});
test('one bad listener does not stop the others; unsubscribe works', () => {
  const s = createSettings({ backend: memory() }); let n = 0;
  s.onChange(() => { throw new Error('x'); });
  const off = s.onChange(() => n++);
  s.set('volume', 0.2); off(); s.set('volume', 0.3);
  assert.equal(n, 1);
});
test('a blocked or missing localStorage still works in memory', () => {
  const blocked = localBackend({ getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } });
  const s = createSettings({ backend: blocked });
  assert.equal(s.set('volume', 0.7), 0.7); assert.equal(s.get('volume'), 0.7);
  assert.equal(createSettings({ backend: localBackend(undefined) }).get('touch'), 'auto');
});
