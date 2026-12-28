import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step } from '../public/js/sim.js';
import { duelSetup, createNet, plainName, STATE_KEY } from '../public/js/net.js';
import { setRoute, use, setMove } from '../public/js/commands.js';

// A fake hub: two ptp.mp sessions in one process. Sends and state go straight to the other session, synchronously.
const HOST = { id: 'h1', name: 'Hal', choices: { class: 'ironsworn' } };
const GUEST = { id: 'g2', name: 'Gil', choices: { class: 'rimecaller' } };

function fakeHub(humans = [HOST, GUEST], hostId = HOST.id, settings = { map: 'cinderspan' }) {
  const sessions = new Map(), stored = new Map();
  const deliver = (to, type, data, from) => {
    for (const h of sessions.get(to).handlers.get(type) ?? []) h(data, from);
  };
  function make(me) {
    const sess = { handlers: new Map(), stateSubs: new Map(), leaveSubs: new Set(), ended: null };
    const players = humans.map(p => ({ ...p, bot: false, isMe: p.id === me.id, isHost: p.id === hostId }));
    const mp = {
      players, host: players.find(p => p.isHost), me: players.find(p => p.isMe), matchId: 'match-42', settings,
      send(type, data) {
        for (const id of sessions.keys()) if (id !== me.id) deliver(id, type, JSON.parse(JSON.stringify(data)), players.find(p => p.id === me.id));
        return true;
      },
      on(type, h) { if (!sess.handlers.has(type)) sess.handlers.set(type, new Set()); sess.handlers.get(type).add(h); return () => sess.handlers.get(type).delete(h); },
      state(key, value) {
        if (value === undefined) return stored.get(key);
        const copy = JSON.parse(JSON.stringify(value));
        stored.set(key, copy);
        for (const id of sessions.keys()) if (id !== me.id) for (const h of sessions.get(id).stateSubs.get(key) ?? []) h(copy, { from: me });
        return true;
      },
      onState(key, h) {
        if (!sess.stateSubs.has(key)) sess.stateSubs.set(key, new Set());
        sess.stateSubs.get(key).add(h);
        if (stored.has(key)) h(stored.get(key), { from: null });
        return () => sess.stateSubs.get(key).delete(h);
      },
      onPlayerLeave(h) { sess.leaveSubs.add(h); return () => sess.leaveSubs.delete(h); },
      end(reason) { sess.ended = reason; },
    };
    sessions.set(me.id, sess);
    sess.mp = mp;
    return mp;
  }
  const leave = (id) => {
    for (const [other, s] of sessions) if (other !== id) for (const h of s.leaveSubs) h(humans.find(p => p.id === id));
  };
  return { make, leave, sessions, stored };
}

function duel(opts) {
  const hub = fakeHub(opts?.humans, opts?.hostId, opts?.settings);
  const hostMp = hub.make(HOST), guestMp = hub.make(GUEST);
  const hs = duelSetup(hostMp), gs = duelSetup(guestMp);
  const hm = createMatch({ classes: hs.localClasses, prep: 0, map: hs.map, seed: hs.seed });
  const gm = createMatch({ classes: gs.localClasses, prep: 0, map: gs.map, seed: gs.seed });
  let clock = 1000;
  const host = createNet(hostMp, hs, hm, { now: () => clock });
  const guest = createNet(guestMp, gs, gm, { now: () => clock });
  setRoute(guest.route);
  // One frame: the guest reports its view, the host runs the rules and publishes, the guest draws.
  const frame = (ms = 16) => {
    clock += ms;
    guest.sendView(gm.units[0]);
    step(hm, ms / 1000);
    host.publish(hm, clock);
    guest.apply(gm, clock);
  };
  const run = (ms) => { for (let t = 0; t < ms; t += 16) frame(16); };
  return { hub, hm, gm, host, guest, hostMp, guestMp, hs, gs, run, frame, close() { setRoute(null); host.close(); guest.close(); } };
}

test('duelSetup needs exactly two humans and gives both sides the same picture', () => {
  const solo = fakeHub([HOST]).make(HOST);
  assert.equal(duelSetup(solo), null);
  assert.equal(duelSetup(null), null);
  const three = fakeHub([HOST, GUEST, { id: 'x', name: 'X', choices: {} }]).make(HOST);
  assert.equal(duelSetup(three), null);
  const bots = fakeHub([HOST, GUEST]).make(HOST);
  bots.players.push({ id: 'b', name: 'Bot', bot: true }); // bots are not humans: the two players still duel
  assert.notEqual(duelSetup(bots), null);

  const a = duelSetup(fakeHub().make(HOST)), b = duelSetup(fakeHub().make(GUEST));
  assert.equal(a.isHost, true); assert.equal(b.isHost, false);
  assert.deepEqual(a.localClasses, ['ironsworn', 'rimecaller']);
  assert.deepEqual(b.localClasses, ['rimecaller', 'ironsworn']);
  assert.equal(a.map, 'cinderspan'); assert.equal(a.map, b.map);
  assert.equal(a.seed, b.seed);
  assert.equal(b.otherName, 'Hal');
});

test('another player\'s name is kept to plain text', () => {
  assert.equal(plainName('<img src=x onerror=alert(1)>'), 'img srcx onerroralert1');
  assert.equal(plainName('Gil'), 'Gil');
  assert.equal(plainName({}), 'Opponent');
  assert.equal(plainName('a'.repeat(40)).length, 24);
});

test('a random or unknown map is the same on both phones, picked from the match id', () => {
  const r1 = duelSetup(fakeHub([HOST, GUEST], HOST.id, { map: 'random' }).make(HOST));
  const r2 = duelSetup(fakeHub([HOST, GUEST], HOST.id, { map: 'random' }).make(GUEST));
  assert.equal(r1.map, r2.map);
  const bad = duelSetup(fakeHub([HOST, GUEST], HOST.id, { map: 'nowhere' }).make(GUEST));
  assert.equal(bad.map, r1.map);
  const cls = duelSetup(fakeHub([{ ...HOST, choices: { class: 'paladin' } }, GUEST]).make(HOST), { fallback: 'druid' });
  assert.equal(cls.hostClass, 'druid'); // a class the game does not have falls back
});

test('the guest sees the host\'s fight from its own side', () => {
  const d = duel();
  const { hm, gm } = d;
  Object.assign(hm.units[0], { x: 0, z: -2, facing: 0 });
  Object.assign(hm.units[1], { x: 0, z: 2, facing: Math.PI });
  d.frame();
  d.run(3000);
  assert.equal(gm.units[0].cls, 'rimecaller'); // the guest is the local unit 0
  assert.equal(gm.units[1].cls, 'ironsworn');
  assert.equal(gm.units[0].hp, hm.units[1].hp);
  assert.equal(gm.units[1].hp, hm.units[0].hp);
  assert.equal(gm.units[0].team, 0); assert.equal(gm.units[1].team, 1);
  d.close();
});

test('the guest\'s commands are run by the host, and its movement is seen back', () => {
  const d = duel();
  const { hm, gm } = d;
  Object.assign(hm.units[0], { x: 0, z: -6, facing: 0 });
  Object.assign(hm.units[1], { x: 0, z: 6, facing: Math.PI });
  d.frame();
  // The guest walks towards -z (the host's side): the host moves its unit 1, the guest draws it back.
  setMove(gm, 0, 0, -1);
  d.run(1000);
  setMove(gm, 0, 0, 0);
  d.run(200);
  assert.ok(hm.units[1].z < 6 - 1, 'host moved the guest');
  assert.ok(Math.abs(gm.units[0].z - hm.units[1].z) < 1e-6, 'guest draws the host\'s position');
  d.close();
});

test('a cast from the guest lands on the host\'s picture, and the guest sees the damage event', () => {
  const d = duel();
  const { hm, gm } = d;
  Object.assign(hm.units[0], { x: 0, z: -2, facing: 0 });
  Object.assign(hm.units[1], { x: 0, z: 2, facing: Math.PI });
  d.frame();
  const r = use(gm, 0, 'rimeLance', { target: 1 });
  assert.equal(r.ok, true);
  d.run(4000);
  assert.ok(hm.units[0].hp < hm.units[0].maxHp, 'the host took the hit');
  assert.equal(gm.units[1].hp, hm.units[0].hp);
  const seen = gm.events.filter(e => e.type === 'damage' && e.tgt === 1);
  assert.ok(seen.length > 0, 'the guest got the damage event, mapped to its view');
  d.close();
});

test('the host runs only the guest\'s own, well-formed commands', () => {
  const d = duel();
  const { hm, hub } = d;
  const fire = (type, data, from) => { for (const h of hub.sessions.get(HOST.id).handlers.get(type) ?? []) h(data, from); };
  fire('duel.in', { c: 'move', x: 1, z: 0 }, { id: HOST.id }); // not from the guest
  fire('duel.in', { c: 'move', x: Number.NaN, z: 0 }, { id: GUEST.id });
  fire('duel.in', { c: 'use', key: '__proto__' }, { id: GUEST.id });
  fire('duel.in', { c: 'use', key: 'heroicStrike' }, { id: GUEST.id }); // not in the mage's bar
  fire('duel.view', { f: Number.NaN }, { id: GUEST.id });
  assert.equal(hm.units[1].move, null);
  assert.equal(hm.units[1].cast, null);
  assert.ok(Number.isFinite(hm.units[1].facing));
  d.close();
});

test('a forged or broken snapshot is ignored by the guest', () => {
  const d = duel();
  const { gm, hub } = d;
  d.frame();
  const before = gm.units.map(u => [u.x, u.z, u.hp]);
  // The host's state key written by someone else (the guest) and a malformed value from the host.
  const subs = hub.sessions.get(GUEST.id).stateSubs.get(STATE_KEY);
  for (const h of subs) h({ n: 999999, t: 1, p: 0, w: 0, u: 'nope', e: [] }, { from: null });
  for (const h of subs) h({ n: 1000000, t: 1, p: 0, w: 0, u: [{ x: 'x', z: 0 }, { x: 0, z: 0 }], e: [] }, { from: null });
  assert.deepEqual(gm.units.map(u => [u.x, u.z, u.hp]), before);
  assert.equal(gm.winner, null);
  d.close();
});

test('a player leaving ends the duel: the one left wins', () => {
  const d = duel();
  d.frame();
  d.hub.leave(GUEST.id); // the host sees the guest go
  assert.equal(d.hm.winner, 0);
  d.close();
  const e = duel();
  e.frame();
  e.hub.leave(HOST.id); // the guest sees the host go
  assert.equal(e.gm.winner, 0);
  e.close();
});

test('the winner is mapped to the guest\'s own view', () => {
  const d = duel();
  d.frame();
  d.hm.winner = 1; // the guest won, on the host's side
  d.frame(100);
  assert.equal(d.gm.winner, 0);
  const e = duel();
  e.frame();
  e.hm.winner = 0; // the host won
  e.frame(100);
  assert.equal(e.gm.winner, 1);
  d.close(); e.close();
});

test('a long fight never writes a value over the relay\'s 8 KB limit', () => {
  const d = duel();
  const { hm, gm } = d;
  Object.assign(hm.units[0], { x: 0, z: -3, facing: 0 });
  Object.assign(hm.units[1], { x: 0, z: 3, facing: Math.PI });
  d.frame();
  let most = 0;
  for (let i = 0; i < 1200; i++) {
    if (i % 40 === 0) use(gm, 0, ['rimeLance', 'shard', 'cinderSnap', 'glacialRing'][(i / 40) % 4], { target: 1 });
    d.frame();
    most = Math.max(most, JSON.stringify(d.hub.stored.get(STATE_KEY) ?? {}).length);
  }
  assert.ok(most > 0 && most < 8000, `snapshot ${most} bytes`);
  d.close();
});

test('commands reach the sim unless a route takes them; dry runs never do', () => {
  const m = createMatch({ classes: ['rimecaller', 'ironsworn'], prep: 0, seed: 5 });
  const seen = [];
  setRoute((cmd) => { seen.push(cmd); return { ok: true, routed: true }; });
  try {
    assert.deepEqual(use(m, 0, 'rimeLance', { dry: true }).routed, undefined);
    assert.equal(seen.length, 0);
    assert.equal(use(m, 0, 'rimeLance', { target: 1 }).routed, true);
    use(m, 1, 'heroicStrike', { dry: true });
    setMove(m, 0, 1, 0);
    assert.deepEqual(seen.map(c => c.c), ['use', 'move']);
    assert.equal(seen[0].key, 'rimeLance');
  } finally { setRoute(null); }
  assert.equal(use(m, 0, 'rimeLance', { dry: true }).reason, 'Out of range'); // dry runs ask the local sim
});
