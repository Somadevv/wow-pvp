import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChat } from '../public/js/chat.js';
import { callout, hitClass, lowHealth } from '../public/js/feel.js';
import { rng } from '../public/js/names.js';

test('chat is sparing, clean and delayed like typing', () => {
  for (let seed = 1; seed < 60; seed++) {
    const chat = createChat(rng(seed));
    let said = [];
    for (let t = 0; t < 120; t += 0.5) {
      for (const what of ['gates', 'gotKicked', 'kickedThem', 'bigCrit']) chat.hear(what, t);
      const line = chat.poll(t);
      if (line) said.push([t, line]);
    }
    assert.ok(said.length <= 3, `${said.length} lines`);
    said.forEach(([t], i) => i && assert.ok(t - said[i - 1][0] >= 12));
  }
});

test('the bot says something like gg when the match ends', () => {
  for (const what of ['won', 'lost']) {
    const chat = createChat(rng(5));
    chat.hear(what, 40);
    assert.equal(chat.poll(40), null);
    const line = chat.poll(42.4);
    assert.match(line.text, /gg|wp|nt|salutes|bows|waves/);
  }
});

const you = 0;
test('callouts mark interrupts, control and killing blows', () => {
  assert.equal(callout({ type: 'interrupt', src: 0, tgt: 1, school: 'frost' }, you).kind, 'good');
  assert.equal(callout({ type: 'interrupt', src: 1, tgt: 0, school: 'frost' }, you).kind, 'bad');
  assert.match(callout({ type: 'aura', src: 0, tgt: 1, kind: 'stun', name: 'Kidney Shot' }, you, 5).text, /Kidney Shot.*5s/);
  assert.equal(callout({ type: 'aura', src: 1, tgt: 0, kind: 'stun', name: 'x' }, you, 5), null);
  assert.equal(callout({ type: 'aura', src: 0, tgt: 1, kind: 'slow', name: 'x' }, you, 5), null);
  assert.match(callout({ type: 'death', tgt: 1 }, you).text, /killing blow/i);
  assert.equal(callout({ type: 'death', tgt: 0 }, you).kind, 'bad');
});

test('damage numbers grow with crits and big hits', () => {
  assert.equal(hitClass({ crit: true, amount: 900 }), 'crit');
  assert.equal(hitClass({ crit: true, amount: 3000 }), 'crit huge');
  assert.equal(hitClass({ amount: 200, periodic: true }), 'small');
  assert.equal(hitClass({ amount: 500, name: 'Melee' }), 'small');
  assert.equal(hitClass({ amount: 2200 }), 'big');
});

test('low health warns once per drop and not when dead', () => {
  assert.equal(lowHealth(false, 0.29), true);
  assert.equal(lowHealth(true, 0.33), true);
  assert.equal(lowHealth(true, 0.4), false);
  assert.equal(lowHealth(false, 0.33), false);
  assert.equal(lowHealth(true, 0), false);
});
