import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeName, makeOpponent, cleanName, BLOCKED, rng } from '../public/js/names.js';

const many = (n = 600) => { const r = rng(7); return Array.from({ length: n }, () => makeName(r)); };

test('names fit an MMO: letters only, 3 to 12 long', () => {
  for (const n of many()) assert.match(n, /^\p{L}{3,12}$/u, n);
});

test('names come in several styles and rarely repeat', () => {
  const all = many();
  assert.ok(all.some(n => n === n.toLowerCase()), 'no lowercase names');
  assert.ok(all.some(n => /^\p{Lu}/u.test(n)), 'no capitalised names');
  assert.ok(all.some(n => /[^a-z]/i.test(n)), 'no alt-code letters');
  assert.ok(all.filter(n => /[^a-z]/i.test(n)).length < all.length / 4, 'too many alt-code letters');
  assert.ok(new Set(all).size > 350, String(new Set(all).size));
});

test('names never borrow a known character or streamer', () => {
  const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  for (const n of many(3000)) assert.ok(!BLOCKED.some(b => plain(n).includes(b)), n);
});

test('rating follows bot skill', () => {
  const r = rng(3);
  for (let i = 0; i < 50; i++) {
    const [e, n, h] = ['easy', 'normal', 'hard'].map(l => makeOpponent(l, r).rating);
    assert.ok(e < n && n < h, `${e} ${n} ${h}`);
  }
});

test('a typed player name is made safe', () => {
  assert.equal(cleanName('  <b>Zo ë</b>!! '), 'bZoëb');
  assert.equal(cleanName('Abcdefghijklmnop'), 'Abcdefghijkl');
  assert.equal(cleanName('a'), '');
  assert.equal(cleanName(null), '');
});
