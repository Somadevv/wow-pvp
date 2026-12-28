// Original sound effects, synthesized with WebAudio. No audio files.
// initAudio() from a user gesture; onSound(game, e) for every match event.
// onSound(game) with no event just tells us which match is running (countdown, ambience).

import { ABILITIES } from './sim.js';
import { settings } from './settings.js';

const STORE = 'emberpit-muted';
const MAX_VOICES = 18, HARD_VOICES = 28, LOOP_VOLUME = 0.16;

let ctx = null, master = null, sfx = null, noiseBuf = null, muted = loadMuted();
let voices = 0, game = null, timer = null, ambience = null, lastTick = 0;
const loops = new Map(); // unit id -> { cast, stop }
const last = new Map();  // throttle key -> time

function loadMuted() {
  try { return globalThis.localStorage?.getItem(STORE) === '1'; } catch { return false; }
}
export const isMuted = () => muted;
export function setMuted(value) {
  muted = !!value;
  try { globalThis.localStorage?.setItem(STORE, muted ? '1' : '0'); } catch { /* not saved */ }
  if (master) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.02);
}
// Master gain: the game's fixed 0.55 times the volume setting, or nothing while muted.
const level = () => muted ? 0 : 0.55 * settings.get('volume');
settings.onChange(name => { if (name === 'volume' && master) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.02); });

export function initAudio() {
  if (!ctx) {
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 5;
    comp.attack.value = 0.004; comp.release.value = 0.2;
    master = ctx.createGain();
    master.gain.value = level();
    comp.connect(master);
    master.connect(ctx.destination);
    sfx = comp;
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume()?.catch?.(() => {});
  return true;
}

// ---------- building blocks ----------
function output(pan, gain) {
  const g = ctx.createGain();
  g.gain.value = gain;
  if (ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    g.connect(p); p.connect(sfx);
  } else g.connect(sfx);
  return g;
}

function envelope(out, t, peak, dur, attack) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(out);
  return g;
}

function launch(src, t, dur, nodes) {
  voices++;
  src.onended = () => { voices--; for (const n of nodes) n.disconnect(); };
  src.start(t);
  src.stop(t + dur + 0.02);
}

// An oscillator sweep from `f` to `to`.
function tone(at, { type = 'sine', f, to = f, dur = 0.2, gain = 0.3, delay = 0, attack = 0.005 }) {
  if (voices >= (at.big ? HARD_VOICES : MAX_VOICES)) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = envelope(at.out, t, gain, dur, attack);
  o.connect(g);
  launch(o, t, dur, [o, g]);
}

// Filtered noise from the shared buffer.
function noise(at, { filter = 'bandpass', f = 1000, to = f, q = 1, dur = 0.2, gain = 0.3, delay = 0, attack = 0.005 }) {
  if (voices >= (at.big ? HARD_VOICES : MAX_VOICES)) return;
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  const flt = ctx.createBiquadFilter();
  flt.type = filter; flt.Q.value = q;
  flt.frequency.setValueAtTime(f, t);
  if (to !== f) flt.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = envelope(at.out, t, gain, dur, attack);
  s.connect(flt); flt.connect(g);
  launch(s, t, dur, [s, flt, g]);
}

const chord = (at, freqs, opts, step = 0) => freqs.forEach((f, i) => tone(at, { ...opts, f, to: f * (opts.bend ?? 1), delay: (opts.delay ?? 0) + i * step }));
const boom = (at, f, dur, gain, delay = 0) => tone(at, { f, to: f * 0.35, dur, gain, delay });

// ---------- sounds ----------
const RELEASE = {
  frost: at => { noise(at, { f: 1800, to: 6500, q: 1.5, dur: 0.28, gain: 0.3 }); chord(at, [1568, 2349], { type: 'triangle', dur: 0.22, gain: 0.09, bend: 1.3 }, 0.03); },
  fire: at => { noise(at, { filter: 'lowpass', f: 500, to: 3200, dur: 0.35, gain: 0.45 }); tone(at, { type: 'sawtooth', f: 160, to: 70, dur: 0.25, gain: 0.14 }); },
  arcane: at => { chord(at, [440, 660, 990], { type: 'triangle', dur: 0.3, gain: 0.12, bend: 1.8 }, 0.025); noise(at, { f: 3000, to: 900, q: 4, dur: 0.25, gain: 0.14 }); },
  shadow: at => { tone(at, { type: 'sawtooth', f: 220, to: 55, dur: 0.4, gain: 0.16 }); noise(at, { f: 900, to: 200, q: 3, dur: 0.35, gain: 0.3 }); },
  nature: at => { chord(at, [294, 370, 440], { dur: 0.3, gain: 0.12, bend: 1.5 }, 0.04); noise(at, { f: 1200, to: 2400, q: 2, dur: 0.25, gain: 0.16 }); },
  holy: at => chord(at, [523, 784, 1047], { dur: 0.45, gain: 0.13 }, 0.02),
};

const IMPACT = {
  frost: at => { // shattering ice
    noise(at, { filter: 'highpass', f: 3500, dur: 0.16, gain: 0.35 });
    chord(at, [2637, 3520, 1976], { type: 'triangle', dur: 0.12, gain: 0.1, bend: 0.8 }, 0.022);
    boom(at, 170, 0.18, 0.35);
  },
  fire: at => { noise(at, { filter: 'lowpass', f: 3500, to: 250, dur: 0.45, gain: 0.6 }); boom(at, 140, 0.35, 0.45); },
  arcane: at => { chord(at, [1320, 1760], { type: 'square', dur: 0.15, gain: 0.06, bend: 0.5 }, 0.02); boom(at, 260, 0.22, 0.3); },
  shadow: at => { boom(at, 120, 0.35, 0.45); noise(at, { f: 500, to: 150, q: 2, dur: 0.3, gain: 0.35 }); },
  nature: at => { boom(at, 190, 0.2, 0.3); noise(at, { f: 1500, q: 3, dur: 0.14, gain: 0.25 }); },
  holy: at => { chord(at, [1047, 1568], { dur: 0.3, gain: 0.12 }); boom(at, 200, 0.2, 0.25); },
  physical: at => { // meat and metal
    boom(at, 150, 0.14, 0.55);
    noise(at, { filter: 'lowpass', f: 2200, to: 300, dur: 0.11, gain: 0.55, attack: 0.001 });
    noise(at, { f: 4200, q: 5, dur: 0.08, gain: 0.2, delay: 0.005 });
  },
};

function crit(at) {
  boom(at, 95, 0.5, 0.75);
  noise(at, { filter: 'highpass', f: 2000, dur: 0.22, gain: 0.35, attack: 0.001 });
  chord(at, [880, 1318], { type: 'square', dur: 0.25, gain: 0.07, bend: 0.97, delay: 0.02 });
}

const whoosh = (at, f = 500, to = 2600, dur = 0.18, gain = 0.3) => noise(at, { f, to, q: 2.5, dur, gain, attack: dur * 0.5 });
const clang = (at, base = 620) => chord(at, [base, base * 1.51, base * 2.27, base * 3.1], { type: 'square', dur: 0.3, gain: 0.05, bend: 0.99 });

const SPECIAL = {
  trinket: at => { chord(at, [659, 988, 1319, 1976], { type: 'triangle', dur: 0.4, gain: 0.16 }, 0.045); noise(at, { filter: 'highpass', f: 1500, to: 6000, dur: 0.3, gain: 0.25 }); boom(at, 220, 0.2, 0.3); },
  flicker: at => { tone(at, { f: 300, to: 2400, dur: 0.14, gain: 0.25 }); noise(at, { f: 600, to: 5000, q: 3, dur: 0.18, gain: 0.3 }); tone(at, { type: 'triangle', f: 1800, to: 900, dur: 0.18, gain: 0.12, delay: 0.1 }); },
  shadowstep: at => { noise(at, { f: 2500, to: 200, q: 3, dur: 0.22, gain: 0.45, attack: 0.08 }); boom(at, 180, 0.2, 0.35, 0.16); },
  vanish: at => { noise(at, { filter: 'lowpass', f: 5000, to: 200, dur: 0.6, gain: 0.55 }); tone(at, { f: 500, to: 70, dur: 0.45, gain: 0.2 }); },
  rush: at => { whoosh(at, 250, 1800, 0.35, 0.55); tone(at, { type: 'sawtooth', f: 90, to: 200, dur: 0.3, gain: 0.14 }); },
  harrierLeap: at => { whoosh(at, 400, 2400, 0.3, 0.5); boom(at, 130, 0.25, 0.5, 0.2); },
  cycloneCleave: at => [0, 0.13, 0.26].forEach(delay => noise(at, { f: 400, to: 2200, q: 3, dur: 0.16, gain: 0.35, delay, attack: 0.08 })),
  dreadRoar: at => { chord(at, [98, 104, 147], { type: 'sawtooth', dur: 0.8, gain: 0.14, bend: 0.7 }); noise(at, { f: 700, to: 250, q: 1.5, dur: 0.7, gain: 0.4, attack: 0.08 }); },
  redMist: at => { chord(at, [110, 165], { type: 'sawtooth', dur: 0.5, gain: 0.16, bend: 1.4 }); boom(at, 90, 0.3, 0.45); },
  glacierTomb: at => { IMPACT.frost(at); chord(at, [523, 784, 1175], { dur: 0.8, gain: 0.12 }, 0.04); },
  glacialRing: at => { IMPACT.frost(at); noise(at, { f: 5000, to: 700, q: 1, dur: 0.5, gain: 0.35 }); },
  winterBreath: at => noise(at, { f: 3800, to: 900, q: 0.8, dur: 0.55, gain: 0.5, attack: 0.06 }),
  frostAegis: at => chord(at, [392, 587, 880, 1175], { type: 'triangle', dur: 0.55, gain: 0.11 }, 0.05),
  mirrorGuard: at => clang(at, 780),
  cloakOfShadows: at => { RELEASE.shadow(at); chord(at, [233, 349], { dur: 0.5, gain: 0.14 }); },
  evasion: at => [0, 0.08].forEach(delay => noise(at, { f: 1500, to: 4000, q: 3, dur: 0.12, gain: 0.25, delay })),
  sprint: at => whoosh(at, 300, 3000, 0.4, 0.4),
  preparation: at => chord(at, [392, 523, 659, 784], { type: 'triangle', dur: 0.18, gain: 0.13 }, 0.07),
  stealth: () => {}, // heard when the stealth aura lands
};

const CC = {
  stun: at => { boom(at, 200, 0.2, 0.45); chord(at, [1175, 1480, 1175, 1480], { type: 'triangle', dur: 0.12, gain: 0.1 }, 0.09); },
  incap: at => chord(at, [880, 698, 587, 466], { dur: 0.3, gain: 0.14, bend: 0.94 }, 0.09),
  fear: at => { chord(at, [311, 330], { type: 'sawtooth', dur: 0.6, gain: 0.1, bend: 1.6 }); noise(at, { f: 800, to: 2400, q: 6, dur: 0.5, gain: 0.25 }); },
  root: at => { noise(at, { filter: 'highpass', f: 2500, dur: 0.1, gain: 0.3 }); chord(at, [1397, 1047], { type: 'triangle', dur: 0.25, gain: 0.12 }, 0.05); },
};

// ---------- placing sounds in the world ----------
// Where a unit is, heard from the player (unit 0).
function place(id, volume = 1) {
  const units = game?.match.units, me = units?.[0], u = units?.[id];
  let pan = 0, gain = volume;
  if (me && u && id !== 0) {
    const dx = u.x - me.x, dz = u.z - me.z, d = Math.hypot(dx, dz), yaw = game.camYaw ?? me.facing ?? 0;
    if (d > 0.1) pan = Math.max(-0.8, Math.min(0.8, (dz * Math.sin(yaw) - dx * Math.cos(yaw)) / d * Math.min(1, d / 8)));
    gain *= 1 / (1 + Math.max(0, d - 6) / 30);
  }
  return { out: output(pan, gain), big: false };
}

// Plays one placed sound and releases its bus afterwards.
function play(id, fn, { volume = 1, big = false } = {}) {
  // Don't build nodes for a sound that would be dropped anyway.
  if (voices >= (big ? HARD_VOICES : MAX_VOICES)) return;
  const at = place(id, volume);
  at.big = big;
  fn(at);
  setTimeout(() => at.out.disconnect(), 3000)?.unref?.();
}

function throttled(key, seconds) {
  if (ctx.currentTime - (last.get(key) ?? -Infinity) < seconds) return true;
  last.set(key, ctx.currentTime);
  return false;
}

// ---------- cast loops ----------
// Each school has its own drone: two oscillators, a band of noise and a wobble.
const LOOPS = {
  frost: { waves: ['sine', 'triangle'], freqs: [523, 787], cutoff: 5200, q: 3, air: 0.5, lfo: 9 },
  fire: { waves: ['sawtooth', 'sawtooth'], freqs: [65, 98], cutoff: 600, q: 0.8, air: 1.6, lfo: 17 },
  arcane: { waves: ['triangle', 'sine'], freqs: [330, 495], cutoff: 2000, q: 6, air: 0.4, lfo: 5 },
  shadow: { waves: ['sawtooth', 'sine'], freqs: [82, 87], cutoff: 350, q: 4, air: 0.9, lfo: 3 },
  nature: { waves: ['sine', 'sine'], freqs: [294, 441], cutoff: 1400, q: 2, air: 0.8, lfo: 6 },
  holy: { waves: ['sine', 'sine'], freqs: [392, 588], cutoff: 3000, q: 1, air: 0.25, lfo: 4 },
  physical: { waves: ['triangle', 'sine'], freqs: [110, 165], cutoff: 900, q: 1, air: 0.8, lfo: 7 },
};

function startLoop(id, cast, school) {
  stopLoop(id);
  const s = LOOPS[school] ?? LOOPS.arcane, t = ctx.currentTime, end = t + cast.total;
  const { out } = place(id, id === 0 ? 1 : 0.7);
  const bus = ctx.createGain();
  bus.gain.setValueAtTime(0.0001, t);
  bus.gain.linearRampToValueAtTime(LOOP_VOLUME, t + 0.15);
  bus.gain.linearRampToValueAtTime(LOOP_VOLUME * 1.7, end); // swells toward the release
  bus.connect(out);
  const nodes = [bus, out], sources = [];
  const wire = (src, ...chain) => {
    chain.reduce((from, to) => (from.connect(to), to), src);
    nodes.push(src, ...chain.slice(0, -1));
    sources.push(src);
  };
  const lfo = ctx.createOscillator(), depth = ctx.createGain();
  lfo.frequency.value = s.lfo;
  depth.gain.value = s.freqs[0] * 0.03;
  wire(lfo, depth);
  nodes.push(depth);
  s.freqs.forEach((f, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = s.waves[i];
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 1.5, end);
    g.gain.value = s.waves[i] === 'sawtooth' ? 0.3 : 0.45;
    depth.connect(o.frequency);
    wire(o, g, bus);
  });
  const hiss = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), level = ctx.createGain();
  hiss.buffer = noiseBuf; hiss.loop = true;
  flt.type = 'bandpass'; flt.Q.value = s.q;
  flt.frequency.setValueAtTime(s.cutoff * 0.6, t);
  flt.frequency.exponentialRampToValueAtTime(s.cutoff * 1.3, end);
  level.gain.value = s.air;
  wire(hiss, flt, level, bus);
  for (const src of sources) { src.start(t); src.stop(end + 0.6); } // never outlives the cast
  sources[0].onended = () => { for (const n of nodes) n.disconnect(); };
  loops.set(id, {
    cast,
    stop() {
      const now = ctx.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setTargetAtTime(0.0001, now, 0.025);
      for (const src of sources) src.stop(now + 0.15);
    },
  });
}

function stopLoop(id) {
  loops.get(id)?.stop();
  loops.delete(id);
}

// ---------- ambience ----------
// Low wind through the arena with a faint drone, both slowly breathing.
function startAmbience() {
  if (ambience) return;
  const t = ctx.currentTime, bus = ctx.createGain();
  bus.gain.setValueAtTime(0.0001, t);
  bus.gain.linearRampToValueAtTime(1, t + 2);
  bus.connect(sfx);
  const wind = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), windGain = ctx.createGain();
  wind.buffer = noiseBuf; wind.loop = true;
  flt.type = 'lowpass'; flt.frequency.value = 320; flt.Q.value = 0.7;
  windGain.gain.value = 0.07;
  wind.connect(flt); flt.connect(windGain); windGain.connect(bus);
  const lfo = ctx.createOscillator(), depth = ctx.createGain();
  lfo.frequency.value = 0.09; depth.gain.value = 140;
  lfo.connect(depth); depth.connect(flt.frequency);
  const drone = ctx.createOscillator(), droneGain = ctx.createGain();
  drone.frequency.value = 55; droneGain.gain.value = 0.025;
  drone.connect(droneGain); droneGain.connect(bus);
  const sources = [wind, lfo, drone], nodes = [bus, wind, flt, windGain, lfo, depth, drone, droneGain];
  for (const s of sources) s.start(t);
  wind.onended = () => { for (const n of nodes) n.disconnect(); };
  ambience = {
    stop() {
      const now = ctx.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setTargetAtTime(0.0001, now, 0.5);
      for (const s of sources) s.stop(now + 2);
    },
  };
}

// ---------- match watching ----------
function watch() {
  const m = game?.match;
  if (!m) return;
  for (const [id, loop] of loops) if (m.winner !== null || m.units[id]?.cast !== loop.cast) stopLoop(id);
  if (m.winner !== null) return rest();
  const n = Math.ceil(m.prep);
  if (n > 0 && n <= 5 && n !== lastTick && !muted && ctx.state !== 'suspended') {
    lastTick = n;
    play(0, at => { tone(at, { type: 'triangle', f: n === 1 ? 880 : 587, dur: 0.16, gain: 0.3 }); boom(at, 120, 0.2, 0.35); }, { big: true });
  }
}

function rest() {
  for (const id of [...loops.keys()]) stopLoop(id);
  ambience?.stop();
  ambience = null;
  clearInterval(timer);
  timer = null;
}

function attach(next) {
  if (next === game) return;
  rest();
  game = next;
  lastTick = 0;
  last.clear();
  if (game.match.winner !== null) return;
  startAmbience();
  timer = setInterval(watch, 80);
  timer?.unref?.();
  watch();
}

// ---------- events ----------
const HANDLERS = {
  castStart(e) {
    const cast = game.match.units[e.src]?.cast;
    // The cast may already be over by the time the event is read.
    if (cast && cast.key === e.key) startLoop(e.src, cast, ABILITIES[e.key]?.school);
  },
  castStop: e => stopLoop(e.src),
  fail(e) {
    stopLoop(e.src);
    if (e.src === 0) play(0, at => { noise(at, { f: 1200, to: 200, q: 2, dur: 0.2, gain: 0.25 }); tone(at, { type: 'square', f: 160, to: 110, dur: 0.14, gain: 0.08 }); });
  },
  ability(e) {
    const a = ABILITIES[e.key];
    if (!a) return;
    if (game.match.units[e.src]?.cast == null) stopLoop(e.src);
    if (e.key === 'vanish') last.set('vanish' + e.src, ctx.currentTime);
    const special = SPECIAL[e.key];
    play(e.src, special ?? (a.melee || a.school === 'physical'
      ? at => whoosh(at, 600, 3000, 0.14, 0.35)
      : RELEASE[a.school] ?? RELEASE.arcane), { big: e.key === 'trinket' || e.src === 0 });
  },
  swing: e => { if (!throttled('swing' + e.src, 0.3)) play(e.src, at => whoosh(at, 350, 1600, 0.16, 0.25), { volume: 0.8 }); },
  dash: e => play(e.src, at => whoosh(at, 500, 3400, 0.22, 0.4), { volume: e.src === 0 ? 1 : 0.6 }),
  perfectDodge(e) {
    if (e.src !== 0) return;
    // A struck bell: a few inharmonic partials with a long tail.
    play(0, at => [[880, 1.3, 0.22], [2112, 0.9, 0.1], [2640, 0.6, 0.07], [4180, 0.35, 0.04]].forEach(([f, dur, gain]) => tone(at, { f, dur, gain })), { big: true });
  },
  damage(e) {
    if (e.periodic) {
      if (!throttled('dot' + e.tgt, 0.25)) play(e.tgt, at => noise(at, { f: 900, to: 400, q: 4, dur: 0.09, gain: 0.2 }));
      return;
    }
    if (!e.amount && e.absorbed) return play(e.tgt, at => { clang(at, 1100); noise(at, { filter: 'highpass', f: 4000, dur: 0.08, gain: 0.2 }); });
    const light = e.name === 'Melee' ? 0.75 : 1;
    play(e.tgt, at => { (IMPACT[e.school] ?? IMPACT.arcane)(at); if (e.crit) crit(at); }, { volume: e.crit ? 1.2 : light, big: e.crit });
  },
  heal: e => { if (!throttled('heal' + e.tgt, 0.5)) play(e.tgt, at => chord(at, [659, 831, 988], { dur: 0.3, gain: 0.08 }, 0.06)); },
  aura(e) {
    if (CC[e.kind]) {
      // Crowd control silently cancels a cast.
      stopLoop(e.tgt);
      return play(e.tgt, CC[e.kind], { big: true });
    }
    if (e.kind === 'stealth') {
      if (ctx.currentTime - (last.get('vanish' + e.tgt) ?? -Infinity) < 0.3) return;
      return play(e.tgt, at => { noise(at, { filter: 'lowpass', f: 2500, to: 250, dur: 0.5, gain: 0.3, attack: 0.1 }); tone(at, { f: 330, to: 165, dur: 0.4, gain: 0.08, attack: 0.1 }); });
    }
    if (e.kind === 'slow' && !throttled('slow' + e.tgt, 1)) play(e.tgt, at => tone(at, { type: 'triangle', f: 500, to: 180, dur: 0.22, gain: 0.12 }));
    if (e.kind === 'dot') play(e.tgt, at => noise(at, { f: 2600, to: 600, q: 5, dur: 0.18, gain: 0.3 }));
  },
  interrupt(e) {
    stopLoop(e.tgt);
    play(e.tgt, at => {
      noise(at, { filter: 'highpass', f: 1800, dur: 0.09, gain: 0.5, attack: 0.001 });
      chord(at, [932, 988], { type: 'square', dur: 0.2, gain: 0.1, bend: 0.4 });
      boom(at, 220, 0.3, 0.55);
    }, { big: true });
  },
  immune: e => { if (!throttled('immune' + e.tgt, 0.2)) play(e.tgt, at => clang(at, 420)); },
  dodge: e => play(e.tgt, at => whoosh(at, 2000, 5000, 0.12, 0.3)),
  reflect: e => play(e.src, at => { clang(at, 900); whoosh(at, 800, 4000, 0.25, 0.3); }, { big: true }),
  gates() {
    play(0, at => {
      noise(at, { filter: 'lowpass', f: 700, to: 150, dur: 1.2, gain: 0.55, attack: 0.05 }); // stone and chain grinding open
      for (let i = 0; i < 7; i++) noise(at, { f: 2200, q: 8, dur: 0.05, gain: 0.25, delay: i * 0.09 });
      boom(at, 80, 0.8, 0.6);
      chord(at, [196, 294, 392], { type: 'sawtooth', dur: 0.9, gain: 0.08, delay: 0.1 });
    }, { big: true });
  },
  death(e) {
    stopLoop(e.tgt);
    play(e.tgt, at => { boom(at, 110, 0.6, 0.7); noise(at, { filter: 'lowpass', f: 1500, to: 100, dur: 0.6, gain: 0.45 }); }, { big: true });
    const winner = game.match.winner;
    if (winner === null) return; // someone fell, the fight goes on
    rest();
    const won = winner === 0;
    play(0, at => {
      if (won) {
        chord(at, [392, 523, 659], { type: 'triangle', dur: 0.3, gain: 0.2, delay: 0.5 }, 0.14);
        chord(at, [523, 659, 784, 1047], { type: 'triangle', dur: 1.4, gain: 0.14, delay: 0.95 });
      } else {
        chord(at, [392, 311, 262], { type: 'triangle', dur: 0.5, gain: 0.2, delay: 0.5 }, 0.3);
        chord(at, [98, 117, 147], { type: 'sawtooth', dur: 1.6, gain: 0.09, delay: 1.4, bend: 0.85 });
      }
    }, { big: true });
  },
};

export function onSound(next, e) {
  if (!ctx || !next?.match) return;
  attach(next);
  // While muted or paused, scheduled sounds would pile up and all fire at once later.
  if (muted || ctx.state === 'suspended' || !e) return;
  HANDLERS[e.type]?.(e);
}
