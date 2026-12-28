import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLASSES } from '../public/js/sim.js';
import { MAP_IDS } from '../public/js/maps.js';
import { applyLobby, attachHub, HUB_MODES, LEVELS } from '../public/js/hub.js';

const manifest = JSON.parse(readFileSync(new URL('../public/pushtoplay.json', import.meta.url), 'utf8'));
const have = { classes: Object.keys(CLASSES), maps: MAP_IDS };
const fresh = () => ({ mode: '1v1', map: 'random', level: 'normal', me: 'rimecaller' });

test('pushtoplay.json offers exactly the modes, maps, levels and classes this game has, and no multiplayer', () => {
  assert.deepEqual(manifest.modes.map(m => m.id).sort(), Object.keys(HUB_MODES).sort());
  for (const m of manifest.modes) {
    // The 1 v 1 duel is a hub match for two players (ptp.mp); the 2 v 2 with a bot teammate is solo.
    if (m.id === 'duel') { assert.equal(m.kind, 'versus'); assert.deepEqual(m.players, { min: 1, max: 2 }); }
    else { assert.equal(m.kind, 'solo'); assert.deepEqual(m.players, { min: 1, max: 1 }); }
    const set = Object.fromEntries(m.lobby.settings.map(s => [s.id, s.choices.map(c => c.id)]));
    assert.deepEqual(set.map, [...MAP_IDS, 'random']); assert.deepEqual(set.level, LEVELS);
    assert.deepEqual(m.lobby.choices[0].options.map(o => o.id), have.classes);
  }
});

test('the lobby\'s picks become the menu\'s choices, and anything this game does not have is ignored', () => {
  const c = fresh();
  assert.equal(applyLobby(c, { mode: 'team', settings: { map: MAP_IDS[1], level: 'hard' }, choices: { class: 'druid' } }, have), true);
  assert.deepEqual(c, { mode: '2v2', map: MAP_IDS[1], level: 'hard', me: 'druid' });
  const d = fresh();
  assert.equal(applyLobby(d, { mode: '__proto__', settings: { map: 'nowhere', level: 9 }, choices: { class: 'paladin' } }, have), false);
  assert.deepEqual(d, fresh());
});

function hubApi(lobby) {
  const l = { change: [], start: [] }, calls = [];
  return { l, calls, ready: (o) => (calls.push(['ready', o]), Promise.resolve({ inHub: true })), session: async () => ({ player: { id: 'me' }, mode: { id: 'duel' }, lobby }),
    lobby: { onChange: (f) => l.change.push(f), onMatchStart: (f) => l.start.push(f), setChoice: (id, v) => (calls.push(['setChoice', id, v]), Promise.resolve(true)) } };
}
function ctxOf() { const c = fresh(), log = []; return { choice: c, log, start: () => log.push('start'), mark: () => log.push('mark'), ...have }; }

test('a hub lobby waits for the hub\'s start, then starts the match with the lobby\'s picks and hands off', async () => {
  const lobby = { mode: 'duel', phase: 'open', settings: { map: MAP_IDS[2], level: 'easy' }, members: [{ id: 'me', choices: {} }] }, api = hubApi(lobby), ctx = ctxOf();
  await attachHub(ctx, api);
  assert.equal(ctx.log.includes('start'), false); assert.equal(ctx.choice.map, MAP_IDS[2]);
  assert.deepEqual(api.calls.filter(c => c[0] === 'setChoice'), []); // before the first change nothing is suggested
  api.l.change[0]({ ...lobby, members: [{ id: 'me', choices: {} }] }); assert.deepEqual(api.calls.filter(c => c[0] === 'setChoice'), [['setChoice', 'class', 'rimecaller']]);
  api.l.start[0]({ matchId: 'm', settings: { map: MAP_IDS[1], level: 'hard' }, members: [{ id: 'me', choices: { class: 'rogue' } }] });
  api.l.start[0]({ matchId: 'again', settings: {}, members: [] });
  assert.deepEqual(ctx.choice, { mode: '1v1', map: MAP_IDS[1], level: 'hard', me: 'rogue' });
  assert.equal(ctx.log.filter(x => x === 'start').length, 1);
  assert.deepEqual(api.calls.at(-1), ['ready', { handoff: true }]);
});

test('with no lobby the hub only picks the mode; outside the hub nothing happens', async () => {
  const api = hubApi(null), ctx = ctxOf(); await attachHub(ctx, api);
  assert.equal(ctx.choice.mode, '1v1'); assert.equal(api.l.start.length, 0); assert.equal(ctx.log.includes('start'), false);
  const out = ctxOf(); await attachHub(out, undefined); await attachHub(out, { ready: async () => ({ inHub: false }) });
  assert.deepEqual(out.log, []);
});

test('the 1 v 1 duel joins ptp.mp (held), starts with the session when the hub starts, and then hands off with matchReady', async () => {
  const lobby = { mode: 'duel', phase: 'open', settings: { map: MAP_IDS[2], level: 'easy' }, members: [{ id: 'me', choices: {} }] };
  const api = hubApi(lobby), calls = api.calls, started = [];
  const session = { matchId: 'm1', players: [{ id: 'me', isMe: true }, { id: 'other' }] }; // a duel has two humans
  api.mp = { join: (o) => (calls.push(['join', o]), Promise.resolve(session)) };
  api.matchReady = () => (calls.push(['matchReady']), Promise.resolve(true));
  const ctx = { ...ctxOf(), start: (mp) => started.push(mp) };
  await attachHub(ctx, api);
  assert.deepEqual(calls.filter(c => c[0] !== 'ready'), [['join', { hold: true }]]); // ready() alone is the load, as before
  api.l.start[0]({ matchId: 'm1', settings: { map: MAP_IDS[1], level: 'hard' }, members: [{ id: 'me', choices: { class: 'rogue' } }] });
  await new Promise(r => setImmediate(r));
  assert.deepEqual(started, [session]);
  assert.deepEqual(calls.at(-1), ['matchReady']);
  assert.equal(calls.some(c => c[0] === 'ready' && c[1]?.handoff), false);
});
