// Hub duel: two hub players in one 1 v 1 match, through ptp.mp. The host runs the rules for both players and publishes a snapshot;
// the guest sends its commands and draws the host's picture. Only the duel with exactly two humans goes this way. Anything else
// (solo, bots only, a lobby of one) is the solo game, unchanged.
//
// Indices: the host's simulation has the host at 0 and the guest at 1. A guest's view puts itself at 0 (the game reads "me" there),
// so the guest's view index is 1 - simulation index. The host's view and simulation are the same.
import { CLASSES, ABILITIES, createMatch, use, setMove, dashMove, jump, stopCast } from './sim.js';
import { MAPS, pickMap } from './maps.js';

export const STATE_KEY = 'host.duel';
const SNAP_MS = 50;       // snapshots at most 20 a second (ptp.mp batches state at the same rate)
const VIEW_MS = 100;      // the guest's facing and target
const MOVE_KEEP_MS = 250; // a steady stick is repeated this often, so a dropped move heals
const MOVE_MIN_MS = 50;  // moves at most 20 a second, well inside the relay's budget
const GLIDE_MS = 60;      // the guest draws positions this far behind, moving smoothly between snapshots
const END_AFTER_MS = 4000; // the host closes the hub match this long after the winner (the results stay on screen)
const MAX_VALUE = 7000;   // ptp.mp keeps a state value at 8 KB
const RING = 24;          // events carried in each snapshot, so one dropped write does not lose them
// The guest's own controls: its view keeps what it has, the host's copy is for the host only.
const OWN = new Set(['facing', 'target', 'focus', 'move']);
const POS = ['x', 'z', 'y', 'h'];
const REF = new Set(['src', 'tgt', 'target', 'focus', 'queuedTarget']); // fields holding unit indices
const SKIP = new Set(['home', 'id', 'team']);

const finite = x => typeof x === 'number' && Number.isFinite(x);
const clamp = x => Math.max(-1, Math.min(1, x));
const swap = x => (x === 0 || x === 1 ? 1 - x : x);
const live = bag => Object.fromEntries(Object.entries(bag || {}).filter(([, v]) => v > 0));

// Same text, same number, on both phones.
export function hashText(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return (h % 2147483646) + 1;
}
const rng = seed => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

// The hub's data are hints: each class falls back to the player's own choice, and a bad map id falls back to a map picked from the match id.
// Returns null unless exactly two humans are in the match, which is the only case that is networked.
export function duelSetup(mp, { fallback = 'rimecaller' } = {}) {
  if (!mp || !Array.isArray(mp.players)) return null;
  const humans = mp.players.filter(p => p && typeof p === 'object' && p.bot !== true && typeof p.id === 'string');
  if (humans.length !== 2) return null;
  const hostId = mp.host?.id ?? humans.find(p => p.isHost)?.id;
  const host = humans.find(p => p.id === hostId), guest = humans.find(p => p.id !== hostId);
  if (!host || !guest) return null;
  const me = humans.find(p => p.isMe);
  if (!me) return null;
  const cls = p => (Object.hasOwn(CLASSES, p.choices?.class) ? p.choices.class : fallback);
  const seed = hashText(String(mp.matchId || 'duel'));
  const mapId = typeof mp.settings?.map === 'string' ? mp.settings.map : 'random';
  const map = MAPS[mapId] ? mapId : pickMap('random', rng(seed));
  const isHost = me.id === host.id;
  const hostClass = cls(host), guestClass = cls(guest);
  return {
    isHost, hostId: host.id, guestId: guest.id, hostClass, guestClass, map, seed,
    localClasses: isHost ? [hostClass, guestClass] : [guestClass, hostClass],
    otherName: plainName((isHost ? guest : host).name),
  };
}

// Another player's name is untrusted and the HUD draws some names as HTML: keep letters, digits, spaces and a few marks only.
export function plainName(name) {
  const t = typeof name === 'string' ? name.replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 24) : '';
  return t || 'Opponent';
}

// Snapshot of one unit: everything the sim keeps, minus what the sides do not share.
function packUnit(u) {
  const o = {};
  for (const k in u) if (!SKIP.has(k)) o[k] = u[k];
  o.cooldowns = live(u.cooldowns);
  o.locks = live(u.locks);
  return o;
}
// Unit indices inside a value are remapped for the receiver's view. Nothing else changes.
function remap(v, sw) {
  if (Array.isArray(v)) return v.map(x => remap(x, sw));
  if (v && typeof v === 'object') {
    const o = {};
    for (const k in v) o[k] = REF.has(k) && typeof v[k] === 'number' ? sw(v[k]) : remap(v[k], sw);
    return o;
  }
  return v;
}

// ---- the host: runs both players, publishes the picture ----
function hostNet(mp, match, setup, now) {
  const m1 = match.units[1];
  m1.assist = true; // the guest's unit gets the same queueing help as the local player
  let ringSeq = 0, outSeq = 0, last = -Infinity, pubWinner = null, winAt = null, ended = false;
  const ring = [];
  const offs = [
    mp.on('duel.in', (d, from) => { if (from?.id === setup.guestId) applyIn(match, d); }),
    mp.on('duel.view', (d, from) => { if (from?.id === setup.guestId) applyView(match, d); }),
    mp.onPlayerLeave((p) => { if (p?.id === setup.guestId) forfeit(match); }),
  ];
  function publish(m, at = now()) {
    for (const e of m.events) ring.push({ ...e, q: ++ringSeq });
    if (ring.length > RING) ring.splice(0, ring.length - RING);
    if (at - last < SNAP_MS && m.winner === pubWinner) return;
    last = at; pubWinner = m.winner;
    const snap = { n: ++outSeq, t: Math.round(m.time * 1000) / 1000, p: Math.round(m.prep * 100) / 100, w: m.winner, u: m.units.map(packUnit), e: ring.slice() };
    while (snap.e.length && JSON.stringify(snap).length > MAX_VALUE) snap.e.shift();
    mp.state(STATE_KEY, snap);
    if (m.winner !== null && winAt === null) winAt = at;
    if (winAt !== null && !ended && at - winAt > END_AFTER_MS) { ended = true; mp.end?.('finished'); }
  }
  return {
    host: true, guest: false,
    publish, sendView() {},
    apply() {},
    route: null,
    forfeit: (m) => forfeit(m),
    close() { offs.forEach(f => f()); },
  };
}

function applyIn(m, d) {
  if (!d || typeof d !== 'object') return;
  const me = m.units[1];
  if (d.c === 'move') { if (finite(d.x) && finite(d.z)) setMove(m, 1, clamp(d.x), clamp(d.z)); }
  else if (d.c === 'use') { if (typeof d.key === 'string' && CLASSES[me.cls].bar.includes(d.key) && Object.hasOwn(ABILITIES, d.key)) use(m, 1, d.key, { target: d.target === 0 ? 0 : undefined }); }
  else if (d.c === 'dash') { if (finite(d.x) && finite(d.z)) dashMove(m, 1, clamp(d.x), clamp(d.z)); }
  else if (d.c === 'jump') jump(m, 1);
  else if (d.c === 'stop') stopCast(m, 1);
}
function applyView(m, d) {
  if (!d || typeof d !== 'object') return;
  const me = m.units[1];
  if (finite(d.f)) me.facing = d.f;
  if (d.t === 0) me.target = 0;
  if (d.fo === 0 || d.fo === null) me.focus = d.fo;
}

// A player left the match: the other one wins, the match ends.
function forfeit(m) { if (m.winner === null) m.winner = 0; }

// ---- the guest: sends its commands, draws the host's snapshots ----
function guestNet(mp, match, setup, now) {
  const sw = swap; // the guest's view: its own unit is 0
  let latest = null, applied = 0, lastEv = 0, glide = null;
  const shown = []; // the last snapshot's place for each unit of the view
  let lastMove = null, lastMoveAt = -Infinity, lastView = -Infinity;
  const offs = [
    mp.onState(STATE_KEY, (v) => { if (validSnap(v) && v.n > (latest?.n ?? 0)) latest = v; }),
    mp.onPlayerLeave((p) => { if (p?.id === setup.hostId) forfeit(match); }),
  ];

  function apply(m, at = now()) {
    if (latest && latest.n !== applied) {
      const s = latest, first = applied === 0;
      applied = s.n;
      glide = [];
      s.u.forEach((src, i) => {
        const li = sw(i), dst = m.units[li], mine = li === 0;
        // Glide from the last snapshot's place to this one, so a steady unit does not drift towards it.
        const from = {}, to = {};
        for (const k of POS) { from[k] = first ? src[k] : (shown[li]?.[k] ?? dst[k] ?? 0); to[k] = src[k] ?? 0; }
        shown[li] = to;
        glide[li] = { from, to, at: first ? -Infinity : at };
        for (const k in src) {
          if (SKIP.has(k) || POS.includes(k) || (mine && OWN.has(k))) continue;
          dst[k] = remap(src[k], sw);
        }
      });
      m.time = s.t;
      m.prep = s.p;
      if (s.w !== null) m.winner = sw(s.w);
      for (const e of s.e) {
        if (first) { lastEv = Math.max(lastEv, e.q); continue; }
        if (e.q <= lastEv) continue;
        lastEv = e.q;
        const { q, ...ev } = e;
        m.events.push(remap(ev, sw));
      }
    }
    if (glide) {
      for (let li = 0; li < 2; li++) {
        const g = glide[li], dst = m.units[li];
        if (!g) continue;
        const k = g.at === -Infinity ? 1 : Math.min(1, Math.max(0, (at - g.at) / GLIDE_MS));
        for (const p of POS) dst[p] = g.from[p] + (g.to[p] - g.from[p]) * k;
      }
    }
  }

  function send(data, options) { return mp.send('duel.in', data, options); }
  return {
    host: false, guest: true,
    apply,
    publish() {},
    sendView(me) {
      const at = now();
      if (at - lastView < VIEW_MS || !me) return;
      lastView = at;
      mp.send('duel.view', { f: finite(me.facing) ? me.facing : 0, t: typeof me.target === 'number' ? sw(me.target) : null, fo: typeof me.focus === 'number' ? sw(me.focus) : null });
    },
    // The game's commands for its own unit go to the host instead of the local sim.
    route(cmd) {
      if (!cmd || typeof cmd !== 'object') return undefined;
      const at = now();
      if (cmd.c === 'move') {
        const x = clamp(finite(cmd.x) ? cmd.x : 0), z = clamp(finite(cmd.z) ? cmd.z : 0);
        const same = lastMove && lastMove.x === x && lastMove.z === z;
        const stopping = x === 0 && z === 0 && lastMove && (lastMove.x !== 0 || lastMove.z !== 0);
        if (same && at - lastMoveAt < MOVE_KEEP_MS) return undefined;
        // The game asks every frame, so a change held back here goes out on a later frame; a stop always goes out.
        if (!stopping && at - lastMoveAt < MOVE_MIN_MS) return undefined;
        lastMove = { x, z }; lastMoveAt = at;
        send({ c: 'move', x, z });
        return undefined;
      }
      if (cmd.c === 'use') {
        const sent = send({ c: 'use', key: cmd.key, target: typeof cmd.target === 'number' ? sw(cmd.target) : undefined }, { reliable: true });
        return sent ? { ok: true } : { ok: false, reason: 'No connection to the other player' };
      }
      if (cmd.c === 'dash' || cmd.c === 'jump' || cmd.c === 'stop') {
        return send(cmd.c === 'dash' ? { c: 'dash', x: clamp(finite(cmd.x) ? cmd.x : 0), z: clamp(finite(cmd.z) ? cmd.z : 0) } : { c: cmd.c }, { reliable: true });
      }
      return undefined;
    },
    forfeit: (m) => forfeit(m),
    close() { offs.forEach(f => f()); },
  };
}

// Everything from the other player is untrusted: a snapshot must have the right shape or it is ignored.
function validSnap(v) {
  return !!v && typeof v === 'object' && finite(v.n) && finite(v.t) && finite(v.p) && Array.isArray(v.e)
    && Array.isArray(v.u) && v.u.length === 2 && v.u.every(u => u && typeof u === 'object' && POS.every(k => finite(u[k])))
    && (v.w === null || v.w === 0 || v.w === 1);
}

// The side this player plays in the duel. `match` is the local view, built from setup.localClasses.
export function createNet(mp, setup, match, { now = () => performance.now() } = {}) {
  return setup.isHost ? hostNet(mp, match, setup, now) : guestNet(mp, match, setup, now);
}
