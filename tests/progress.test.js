import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadProfile, saveProfile, recordResult, equippedFor, buy, equip, unequip, itemStatus, CATALOG, ITEMS } from '../public/js/progress.js';
import { CLASSES } from '../public/js/sim.js';

const store = new Map();
globalThis.localStorage = {
  getItem: k => store.get(k) ?? null,
  setItem: (k, v) => void store.set(k, String(v)),
  removeItem: k => void store.delete(k),
};
beforeEach(() => store.clear());
const give = changes => saveProfile({ ...loadProfile(), ...changes });

test('a new profile starts at 1500 with nothing bought', () => {
  const p = loadProfile();
  assert.deepEqual([p.rating, p.best, p.marks, p.wins, p.losses, p.owned], [1500, 1500, 0, 0, 0, []]);
  assert.deepEqual(equippedFor('ironsworn'), { enchant: null, armour: null, aura: null, title: null });
});

test('a broken or tampered save falls back to sane values', () => {
  store.set('emberpit-profile', '{nope');
  assert.equal(loadProfile().rating, 1500);
  store.set('emberpit-profile', JSON.stringify({ rating: 'x', marks: -5, owned: ['blood', 'made-up', 'blood'], equipped: { ironsworn: { enchant: 'frost', armour: 'starwright' } }, title: 'title-emberlord' }));
  const p = loadProfile();
  assert.deepEqual([p.rating, p.marks, p.owned], [1500, 0, ['blood']]);
  assert.deepEqual(equippedFor('ironsworn'), { enchant: null, armour: null, aura: null, title: null }, 'unowned or wrong-class items are not worn');
});

test('wins raise rating and pay marks; losses lower rating and pay a little', () => {
  const w = recordResult({ mode: '1v1', won: true });
  assert.ok(w.delta > 0 && w.rating === 1500 + w.delta);
  assert.ok(w.marks > 0);
  const l = recordResult({ mode: '2v2', won: false });
  assert.ok(l.delta < 0 && l.rating === w.rating + l.delta);
  assert.ok(l.marks > 0 && l.marks < w.marks);
  const p = loadProfile();
  assert.deepEqual([p.wins, p.losses, p.marks, p.rating], [1, 1, w.marks + l.marks, l.rating]);
  assert.equal(p.best, w.rating, 'best rating is remembered');
});

test('beating stronger bots is worth more, and farming easy ones tapers off', () => {
  const gain = level => { store.clear(); return recordResult({ mode: '1v1', won: true, level }); };
  const [easy, normal, hard] = ['easy', 'normal', 'hard'].map(gain);
  assert.ok(easy.delta < normal.delta && normal.delta < hard.delta);
  assert.ok(easy.marks < normal.marks && normal.marks < hard.marks);
  store.clear();
  for (let i = 0; i < 300; i++) recordResult({ mode: '1v1', won: true, level: 'easy' });
  assert.ok(loadProfile().rating < 1900, 'easy bots cannot carry you to the top gear');
});

test('rating never drops below the floor', () => {
  for (let i = 0; i < 200; i++) recordResult({ mode: '1v1', won: false, opponent: 500 });
  assert.ok(loadProfile().rating >= 500);
});

test('buying needs the rating and the marks, and only charges once', () => {
  const gated = CATALOG.find(i => i.rating > 1500);
  assert.equal(buy('blood').ok, false, 'no marks');
  give({ marks: 5000 });
  assert.equal(buy(gated.id).ok, false, 'rating too low');
  assert.equal(itemStatus(gated.id).locked, true);
  assert.equal(buy('nothing').ok, false);
  assert.equal(buy('blood').ok, true);
  assert.equal(loadProfile().marks, 5000 - ITEMS.blood.price);
  assert.equal(buy('blood').ok, false, 'already owned');
  assert.equal(loadProfile().marks, 5000 - ITEMS.blood.price);
});

test('a rating reached once keeps the vendor open even after losses', () => {
  const gated = CATALOG.find(i => i.rating > 1500);
  give({ marks: 5000, best: gated.rating, rating: 1200 });
  assert.equal(buy(gated.id).ok, true);
});

test('only owned items can be worn, armour only by its own class', () => {
  assert.equal(equip('blood', 'ironsworn').ok, false);
  give({ marks: 9000, best: 3000 });
  for (const id of ['blood', 'starwright']) buy(id);
  assert.equal(equip('starwright', 'ironsworn').ok, false);
  assert.equal(equip('starwright', 'rimecaller').ok, true);
  assert.equal(equip('blood', 'ironsworn').ok, true);
  assert.equal(equippedFor('ironsworn').enchant, 'blood');
  assert.equal(equippedFor('rimecaller').armour, 'starwright');
  assert.equal(equippedFor('rimecaller').enchant, null, 'worn per class');
  assert.equal(itemStatus('blood', 'ironsworn').equipped, true);
  unequip('enchant', 'ironsworn');
  assert.equal(equippedFor('ironsworn').enchant, null);
});

test('a title is worn by every class', () => {
  give({ marks: 9000, best: 3000 });
  const title = CATALOG.find(i => i.kind === 'title');
  buy(title.id);
  equip(title.id);
  for (const cls in CLASSES) assert.equal(equippedFor(cls).title, title.name);
});

test('the vendor sells cosmetics only, with armour for every class', () => {
  assert.equal(new Set(CATALOG.map(i => i.id)).size, CATALOG.length);
  for (const i of CATALOG) {
    assert.ok(['enchant', 'armour', 'aura', 'title'].includes(i.kind));
    assert.ok(i.price > 0 && i.rating >= 0);
    assert.deepEqual(Object.keys(i).filter(k => !['id', 'kind', 'cls', 'name', 'desc', 'price', 'rating', 'color'].includes(k)), [], 'no stat fields');
  }
  for (const cls in CLASSES) assert.ok(CATALOG.filter(i => i.kind === 'armour' && i.cls === cls).length >= 2);
  const before = JSON.stringify(CLASSES);
  give({ marks: 99999, best: 3000 });
  for (const i of CATALOG) { buy(i.id); equip(i.id, i.cls ?? 'druid'); }
  assert.equal(JSON.stringify(CLASSES), before);
});

test('works without any storage at all', () => {
  const real = globalThis.localStorage;
  globalThis.localStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  try {
    const r = recordResult({ mode: '1v1', won: true });
    assert.equal(loadProfile().rating, r.rating, 'kept for the session');
  } finally { globalThis.localStorage = real; }
});

/* ---------- the models, against a stand-in for WebGL ---------- */
let buffers = 0;
const drawn = [];
async function models() {
  const gl = new Proxy({}, { get: (_, k) => k === 'createBuffer' ? () => (buffers++, {}) : k === 'drawArrays' ? (a, b, n) => drawn.push(n)
    : /^[A-Z_]+$/.test(k) ? 1 : () => ({}) });
  globalThis.document = { getElementById: () => ({ getContext: () => gl }), body: {} };
  return import('../public/js/characters.js');
}
const pose = (skin, extra = {}) => ({ id: 1, t: 1, team: 0, speed: 0, walk: 0, swing: 0, dead: 0, skin, ...extra });

test('every cosmetic draws, adds geometry and is built only once', async () => {
  const { drawCharacter } = await models();
  let t = 1;
  const look = (cls, skin, form) => { drawn.length = 0; drawCharacter(cls, 0, 0, 0, 0, pose(skin, { t: t += 1, form }), 1); return drawn.reduce((a, b) => a + b, 0); };
  for (const cls in CLASSES) for (const form of cls === 'druid' ? [undefined, 'bear', 'cat', 'travel'] : [undefined]) {
    const plain = look(cls, undefined, form);
    assert.equal(look(cls, { enchant: null, armour: null, aura: null, title: null }, form), plain, 'no skin is the old look');
    for (const item of CATALOG.filter(i => i.kind !== 'title' && (!i.cls || i.cls === cls))) {
      const skin = { [item.kind]: item.id };
      assert.notEqual(look(cls, skin, form), plain, `${item.id} shows on ${cls} ${form ?? ''}`);
    }
  }
  const skin = { enchant: 'blood', armour: 'magpie', aura: 'aura-snow' };
  look('rogue', skin);
  const before = buffers;
  for (let i = 0; i < 30; i++) look('rogue', skin);
  assert.equal(buffers, before, 'no rebuilding per frame');
});
