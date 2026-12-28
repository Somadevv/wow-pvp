// The 1 v 1 hub duel as the page runs it: hub.js (attachHub) and net.js on the REAL ptp.mp (this game's public/sdk.js in a vm,
// one page per player) against a fake hub. Two players: the host (the lobby's host) and the guest. Nothing is mocked on the game's side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeHub, gamePage, until, wait } from './vendor/ptp/harness.mjs';
import { attachHub } from '../public/js/hub.js';
import { duelSetup, createNet } from '../public/js/net.js';
import { createMatch, step, CLASSES } from '../public/js/sim.js';
import { MAP_IDS } from '../public/js/maps.js';

// One player's page: the real SDK, attachHub as index page wires it, and the duel's start as main.js does it.
async function seat(hub, user, cls) {
  const page = gamePage(hub, user), api = page.ptp;
  const me = hub.lobby.members.find(m => m.id === user);
  me.choices = { class: cls };
  const seated = { user, page, api, started: null, mp: null, net: null, match: null, marks: 0, duel: null };
  const ctx = {
    choice: { mode: '1v1', me: cls, map: 'random', level: 'normal' },
    classes: Object.keys(CLASSES), maps: MAP_IDS,
    mark: () => { seated.marks++; },
    start(mp = null) {
      seated.started = mp;
      seated.mp = mp;
      seated.duel = mp ? duelSetup(mp, { fallback: ctx.choice.me }) : null;
      if (!seated.duel) return;
      seated.match = createMatch({ classes: seated.duel.localClasses, prep: 0, map: seated.duel.map, seed: seated.duel.seed });
      seated.net = createNet(mp, seated.duel, seated.match, { now: () => Date.now() });
    },
  };
  hub.lobby.mode = 'duel';
  await attachHub(ctx, api);
  return seated;
}


test('hub duel: two players join, the hub starts the match, both sides get the same fight, state syncs, and a leave ends it', async () => {
  const hub = fakeHub({ users: ['u1', 'u2'], hostId: 'u1', settings: { map: 'emberpit', level: 'normal' } });
  const host = await seat(hub, 'u1', 'ironsworn');
  const guest = await seat(hub, 'u2', 'rimecaller');

  // join: each page has a held ptp.mp session waiting for the hub's go; nothing has started yet
  await wait(30);
  assert.equal(host.started, null, 'no match before the hub says go');
  assert.equal(guest.started, null);

  hub.start('m-duel-1');
  await until(() => host.net && guest.net, 'both sides to start the duel');
  assert.equal(host.mp.matchId, 'm-duel-1');
  assert.equal(host.mp.players.length, 2, 'two humans in the session');
  assert.equal(host.duel.isHost, true);
  assert.equal(guest.duel.isHost, false);
  assert.equal(host.duel.hostId, 'u1');
  assert.equal(guest.duel.guestId, 'u2');
  assert.equal(host.duel.map, guest.duel.map, 'same map on both phones');

  // the guest's commands reach the host's sim as the guest's unit; the host publishes, the guest draws the host's unit at its place
  guest.net.route({ c: 'move', x: 1, z: 0 });
  // the host publishes at most every 50 ms (SNAP_MS), so the test steps at that pace to publish each step
  for (let i = 0; i < 8; i++) { await wait(60); step(host.match, 0.05); host.net.publish(host.match); }
  await wait(100); // the guest glides its view between snapshots (GLIDE_MS 60): let the last glide finish
  guest.net.apply(guest.match);
  assert.ok(host.match.units[1].x > 0, 'the host ran the guest\'s move on the guest\'s own unit');
  assert.equal(guest.match.units[1].x, host.match.units[0].x, 'guest view: the host is index 1 and is drawn where the host has it');
  assert.equal(guest.match.units[0].x, host.match.units[1].x, 'guest view: its own unit is index 0 and matches the host\'s copy');

  // leave: the guest leaves; the host's match ends and the host wins
  const hostLeft = host.match.winner;
  guest.mp.leave?.();
  await until(() => host.match.winner !== hostLeft || host.match.winner === 0, 'the host to see the guest leave');
  assert.equal(host.match.winner, 0, 'the one left wins');
});

test('hub duel: the host leaves, and the guest is told it won (its own view, index 0)', async () => {
  const hub = fakeHub({ users: ['u1', 'u2'], hostId: 'u1', settings: { map: 'emberpit', level: 'normal' } });
  const host = await seat(hub, 'u1', 'ironsworn');
  const guest = await seat(hub, 'u2', 'rimecaller');
  await wait(60); // both sockets are up before the hub says go
  hub.start('m-duel-2');
  await until(() => host.net && guest.net, 'both sides to start the duel');
  host.mp.leave?.();
  await until(() => guest.match.winner !== null, 'the guest to see the host leave');
  assert.equal(guest.match.winner, 0, 'the guest is index 0 in its own view, so 0 is the guest winning');
});

test('hub duel: a guest whose page opens after the hub has started the match still gets the fight (no match event for a late page)', async () => {
  const hub = fakeHub({ users: ['u1', 'u2'], hostId: 'u1', settings: { map: 'emberpit', level: 'normal' } });
  const host = await seat(hub, 'u1', 'ironsworn');
  await wait(60); // the host's socket is up before the hub says go
  hub.start('m-duel-late');
  await wait(40); // the host has no guest yet: it waits for the second player (GUEST_WAIT_MS) rather than fight a bot
  assert.equal(host.net, null, 'the host does not start a one-player duel');
  const guest = await seat(hub, 'u2', 'rimecaller'); // the guest's page connects after Start
  await until(() => host.net && guest.net, 'both sides to start the late duel', 3000);
  assert.equal(guest.mp.matchId, 'm-duel-late', 'the late page joins the match the hub started');
  host.net.publish(host.match);
  await wait(100);
  guest.net.apply(guest.match);
  assert.equal(guest.match.units[1].x, host.match.units[0].x, 'the late guest sees the host\'s fight');
});
