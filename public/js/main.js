// Input, camera and the game loop.
import { createMatch, step, byKey, aura, facingTo, ABILITIES, CLASSES, DASH } from './sim.js';
import { jump, dashMove, setMove, stopCast, setRoute } from './commands.js';
import { duelSetup, createNet } from './net.js';
import { createBot, think } from './bot.js';
import { canvas, resize, project } from './render.js';
import { onEvent, drawScene } from './scene.js';
import { travel } from './travel.js';
import { createHud, text } from './hud.js';
import { createMenu, addResult } from './menu.js';
import { createStats, track, clock } from './stats.js';
import { initAudio, onSound, setMuted, isMuted } from './audio.js';
import { settings } from './settings.js';
import { createTouch } from './touch.js';
import { createCamera, rotate, tilt, zoom, updateCamera, faceView, faceStep, stepSens, moveDir, wheelAction, resolveKey } from './controls.js';
import { focusFoe, cycleEnemy, matesOf, cycleMate, setFocus, visible } from './targets.js';
import { pickMap, MAPS, MAP_IDS } from './maps.js';
import { rollTeams } from './matchup.js';
import { recordResult, loadProfile, equippedFor } from './progress.js';
import { openShop, isShopOpen } from './shop.js';
import { ICONS, bake } from './icons.js';
import { PORTRAITS, BADGES } from './art.js';
import { makeRoster } from './names.js';
import { attachHub } from './hub.js';

const $ = s => document.querySelector(s);
const TICK = 1 / 120;
const SLOW = 0.35, SLOW_TIME = 0.4; // the world after a perfect dodge
const saved = (name, fallback, allowed) => {
  const v = localStorage.getItem('emberpit-' + name);
  return allowed.includes(v) ? v : fallback;
};
const classes = Object.keys(CLASSES);
const MODES = ['1v1', '2v2'];
const choice = {
  map: saved('map', 'random', [...MAP_IDS, 'random']), camview: saved('camview', 'follow', ['fixed', 'follow']),
  matchup: saved('matchup', 'random', ['random', 'choose']), hints: saved('hints', 'on', ['on', 'off']), mate2: saved('mate2', 'rogue', classes), foe3: saved('foe3', 'rimecaller', classes),
  mode: saved('mode', '1v1', MODES), me: saved('me', 'rimecaller', classes), mate: saved('mate', 'druid', classes),
  foe: saved('foe', 'ironsworn', classes), foe2: saved('foe2', 'druid', classes), level: saved('level', 'normal', ['easy', 'normal', 'hard']),
  // Phone settings: read and kept by settings.js; the menu's option rows show and change them through `choice`.
  touch: settings.get('touch'), haptics: settings.get('haptics'),
};
let game = null;
let sens = stepSens(Number(localStorage.getItem('emberpit-sens')) || 1, 0); // trackpad look speed

const markMute = () => {
  const b = $('#mute');
  b.textContent = isMuted() ? 'Sound off' : 'Sound on';
  b.classList.toggle('off', isMuted());
};
function toggleMute() { initAudio(); setMuted(!isMuted()); markMute(); }
markMute();
$('#mute').onclick = e => { e.currentTarget.blur(); toggleMute(); };

const menu = createMenu(choice, {
  onStart: () => start(),
  wallet: loadProfile,
  title: () => equippedFor(choice.me).title,
  onVendor: onClose => openShop({ cls: choice.me, onClose }),
});
// Handing the sound engine a finished match stops the arena ambience.
const hush = () => onSound({ match: { winner: -1, units: [] } });
// A hub duel's connection is shut when the match is over or left.
function dropNet() { game?.net?.close(); if (game) game.net = null; setRoute(null); }
$('#leave').onclick = () => { $('#leave').blur(); dropNet(); game = null; hush(); release(); inMatch(false); menu.show(); };
const inMatch = on => document.body.classList.toggle('in-match', on);

// mp: the hub's ptp.mp session when the hub started the match (null alone or outside the hub). Two humans make a networked duel.
function start(mp = null) {
  initAudio();
  release();
  dropNet();
  const duel = duelSetup(mp, { fallback: choice.me });
  const size = MODES.indexOf(choice.mode) + 1;
  const picks = duel ? duel.localClasses : rollTeams(size, choice.me, Math.random, choice.matchup === 'choose' ? choice : null);
  const match = createMatch({ classes: picks, prep: 3, map: duel ? duel.map : pickMap(choice.map), seed: duel?.seed });
  const me = match.units[0];
  me.assist = true;
  const roster = [null, ...makeRoster(choice.level, match.units.length - 1)];
  if (duel) roster[1] = { ...roster[1], name: duel.otherName };
  const net = duel ? createNet(mp, duel, match) : null;
  setRoute(net?.guest ? net.route : null);
  game = { match, roster, net, bots: duel ? [] : match.units.slice(1).map(u => createBot(u.id, choice.level, match.seed + u.id * 7)), target: true, fx: [],
    ...createCamera(me.facing, choice.camview), stats: createStats(match.units.length), level: choice.level,
    anim: match.units.map(() => ({ walk: 0, speed: 0, swing: 0, dead: 0, lx: 0, lz: 0 })), inAir: [], autorun: false, faceHold: 0, faceId: null, over: 0, slow: 0, hover: null };
  game.hud = createHud(match, 0, {
    roster,
    hints: choice.hints === 'on',
    onTarget: id => setTarget(id),
    onFocus: id => focusOn(id),
    onHover: id => game.hover = id,
    mouseover: () => game.hover ?? mateUnderPointer(),
    onError: m => game.hud.error(m),
    onPress: aimBlink,
  });
  menu.hide();
  inMatch(true);
}

// The focus is a second unit to keep an eye on, and to interrupt or control without retargeting.
function focusOn(id) {
  const me = game.match.units[0];
  if (id !== me.id && game.match.units[id]) setFocus(me, id);
}

// ---------- targeting ----------
// Choose a unit; choosing the current enemy again turns the view to them.
function setTarget(id) {
  const me = game.match.units[0], u = game.match.units[id];
  if (!visible(game.match, me, u) && u?.hp !== 0) return;
  me.target = id;
}
// The things a key, a button or a tap can ask for. The keyboard and the touch controls both come through here.
const act = {
  next() { const { match } = game, me = match.units[0]; setTarget(cycleEnemy(match, me)); faceView(game, facingTo(me, match.units[me.target])); },
  dash() { const d = heading(); dashMove(game.match, 0, d.x, d.z); },
  jump() { jump(game.match, 0); },
  focus() { const me = game.match.units[0]; if (me.target !== null) focusOn(me.target); },
  kick() { game.hud.kickFocus(); },
};
const pointer = { x: -1, y: -1 };
const near = u => {
  const [x, y, w] = project(u.x, 2 + u.y, u.z), d = Math.hypot(pointer.x - x, pointer.y - y);
  return w > 0 && d < 80 ? d : Infinity;
};
function unitUnderPointer() {
  const me = game.match.units[0];
  let best = null, at = Infinity;
  for (const u of game.match.units) if (visible(game.match, me, u)) { const d = near(u); if (d < at) { at = d; best = u; } }
  return best;
}
// Heals follow the pointer onto a teammate (never yourself: you stand mid-screen).
function mateUnderPointer() {
  let best = null, at = Infinity;
  for (const u of matesOf(game.match, game.match.units[0])) if (u.hp > 0 && near(u) < at) { at = near(u); best = u.id; }
  return best;
}

// ---------- input ----------
const held = new Set(), drag = { on: false, right: false, moved: 0 };
const stick = { f: 0, s: 0 }; // the on-screen stick: forward and right, -1 to 1, added to the keys
const keyName = e => e.code.startsWith('Digit') ? e.code.slice(5) : e.code.startsWith('Key') ? e.code.slice(3).toLowerCase()
  : e.code === 'Backquote' ? '`' : e.key.toLowerCase();
const playing = () => game && !menu.open();

addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey) return;
  initAudio();
  if (isShopOpen()) return;
  if (!playing()) {
    if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') start();
    else if (keyName(e) === 'm') toggleMute();
    return;
  }
  const k = keyName(e);
  if (['shift', 'alt', 'control', 'capslock'].includes(k)) return;
  if (['tab', ' ', 'numlock', 'f1', 'f2', 'f3'].includes(k) || k.startsWith('arrow')) e.preventDefault();
  if (e.repeat) return;
  if (game.hud.bindKey(e.shiftKey ? 'shift+' + k : k)) return;
  // A key given to a spell casts it, even if it would otherwise move you (S can be Blink).
  const hit = resolveKey(game.hud.keys(), CLASSES[game.match.units[0].cls].bar, k, e.shiftKey);
  // Option + a spell key casts it on the focus; Shift + a crowd-control key, on the other enemy.
  if (hit) {
    if (e.altKey) { e.preventDefault(); game.hud.pressFocus(hit.slot); }
    else if (hit.other) game.hud.pressOther(hit.slot);
    else { aimBlink(hit.slot); game.hud.press(hit.slot); }
    return;
  }
  held.add(k);
  const { match } = game, me = match.units[0];
  if (k === 'tab') act.next();
  else if (k === 'f1') me.target = me.id;
  else if (k === 'f2' || k === 'f3') me.target = matesOf(match, me)[k === 'f2' ? 0 : 1]?.id ?? me.id;
  else if (k === '`' || k === '~') me.target = e.shiftKey ? me.id : cycleMate(match, me);
  else if (k === 'z') { if (e.shiftKey) me.focus = null; else act.focus(); }
  else if (k === 'b') act.kick();
  else if (k === '[' || k === ']') {
    sens = stepSens(sens, k === ']' ? 1 : -1);
    localStorage.setItem('emberpit-sens', sens);
    game.hud.error(`Look sensitivity ${sens}×`);
  }
  else if (k === 'escape') { if (!stopCast(match, 0)) me.target = null; }
  else if (k === 'x') stopCast(match, 0);
  else if (k === ' ') act.dash();
  else if (k === 'j') act.jump();
  else if (k === 'numlock' || k === '=') game.autorun = !game.autorun;
  else if (k === 'm') toggleMute();
});
addEventListener('pointerdown', () => initAudio());
// macOS never sends the keyup for a key let go while Cmd is down, so drop everything then.
addEventListener('keyup', e => e.key === 'Meta' ? held.clear() : held.delete(keyName(e)));
function release() { held.clear(); drag.on = false; stick.f = stick.s = 0; touch?.releaseAll(); if (game) { game.holding = false; game.autorun = false; } }
addEventListener('blur', release);
document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });

// One-finger click-drag looks around. No second button is ever needed.
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('mousedown', e => {
  drag.on = true; drag.right = e.button === 2; drag.moved = 0;
});
addEventListener('mousemove', e => {
  // Only the arena counts for mouseover; frames report themselves.
  pointer.x = e.target === canvas ? e.clientX : -999;
  pointer.y = e.target === canvas ? e.clientY : -999;
  if (game && e.target === canvas) game.hover = null; // a frame that vanished under the pointer
  if (!game || !drag.on) return;
  drag.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
  if (drag.moved < 5) return;
  if (game.fixed) return;
  game.holding = true;
  rotate(game, -e.movementX * 0.005 * sens);
  tilt(game, e.movementY * 0.004 * sens);
});
addEventListener('mouseup', e => {
  if (game && drag.on && drag.moved < 5 && e.target === canvas) {
    // A click without dragging selects whoever is under the cursor.
    pointer.x = e.clientX; pointer.y = e.clientY;
    const hit = unitUnderPointer()?.id ?? null;
    if (e.shiftKey) { if (hit !== null) focusOn(hit); }
    else game.match.units[0].target = hit;
  }
  drag.on = false;
  if (game) game.holding = false;
});
// Two fingers: swipe sideways to turn, up/down or pinch to zoom. Never let the page zoom or go back.
addEventListener('wheel', e => {
  if (!playing()) { if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) e.preventDefault(); return; }
  e.preventDefault();
  const a = wheelAction(e);
  if (a.yaw) rotate(game, a.yaw * sens);
  if (a.zoom) zoom(game, a.zoom);
}, { passive: false });
for (const type of ['gesturestart', 'gesturechange']) addEventListener(type, e => e.preventDefault()); // Safari pinch

// ---------- touch ----------
// On-screen controls (touch.js) ask for the same things the keyboard and mouse do. Nothing here is game logic.
const dashStatus = () => { const me = game.match.units[0]; return { charges: me.charges, max: DASH.charges, recharge: me.recharge, cooldown: DASH.cooldown, focus: me.focus != null }; };
const touch = createTouch({
  canvas, settings,
  hooks: {
    move: (f, s) => { stick.f = playing() ? f : 0; stick.s = playing() ? s : 0; },
    look: (yaw, pitch) => { if (!playing() || game.fixed) return; game.holding = true; rotate(game, yaw); tilt(game, pitch); },
    looking: on => { if (game) game.holding = on && !game.fixed; },
    zoom: d => { if (playing()) zoom(game, d); },
    sens: () => sens,
    // A tap on the arena picks whoever is under the finger, like a click. Empty ground changes nothing.
    tap: (x, y) => {
      if (!playing()) return;
      pointer.x = x; pointer.y = y;
      const hit = unitUnderPointer()?.id ?? null;
      pointer.x = pointer.y = -999;
      if (hit !== null) game.match.units[0].target = hit;
    },
    act: id => { if (playing() && act[id]) act[id](); },
    status: () => game && playing() ? dashStatus() : null,
  },
});

// The keys being held, as a world direction relative to the camera. Zero when standing.
const either = (a, b) => held.has(a) || held.has(b) ? 1 : 0;
function heading() {
  const f = (either('w', 'arrowup') || (game.autorun ? 1 : 0)) - either('s', 'arrowdown') + stick.f;
  const s = either('d', 'arrowright') - either('a', 'arrowleft') + stick.s;
  const d = moveDir(f, s, game.camYaw), l = Math.hypot(d.x, d.z);
  if (l > 1) { d.x /= l; d.z /= l; }
  return d;
}
const canTurn = u => !aura(u, 'stun') && !aura(u, 'incap') && !aura(u, 'fear') && !byKey(u, 'glacierTomb');

// Blink goes the way you are steering. (Other spells face the enemy in sim.js.)
function aimBlink(slot) {
  const me = game.match.units[0], d = heading();
  if (CLASSES[me.cls].bar[slot] === 'flicker' && (d.x || d.z)) me.facing = Math.atan2(d.x, d.z);
}

function control(dt) {
  const { match } = game, me = match.units[0];
  if (either('w', 'arrowup') || either('s', 'arrowdown')) game.autorun = false;
  const lean = match.units[me.target];
  updateCamera(game, me, dt, match.map, lean && lean !== me && lean.hp > 0 && visible(match, me, lean) ? lean : null);
  // Never stay on a dead or hidden enemy: move on to one you can see.
  const t = match.units[me.target];
  if (t && t.team !== me.team && !visible(match, me, t)) me.target = focusFoe(match, me)?.id ?? me.target;
  game.target = me.target != null;

  const d = heading(), moving = !!(d.x || d.z);
  setMove(match, 0, d.x, d.z);
  game.faceHold -= dt;
  if (me.hp <= 0 || !canTurn(me)) return;
  // Face the enemy you are casting at or just struck; a heal does not turn you.
  const busy = me.cast && !ABILITIES[me.cast.key].self ? match.units[me.cast.target] : game.faceHold > 0 ? match.units[game.faceId] : null;
  const aimed = busy && busy.team !== me.team && visible(match, me, busy) ? busy : null;
  const foe = match.winner !== null ? null : aimed ?? focusFoe(match, me);
  me.facing = faceStep(game, me, { foe, moving, moveAngle: Math.atan2(d.x, d.z), hold: !!aimed, dt });
}

// ---------- loop ----------
let prev = performance.now(), frames = 0, fpsTime = 0, time = 0;
const fps = $('#fps'), clockEl = $('#clock');

// Short pulses on a phone for what matters to you: a big hit, a dodge, being kicked, going down.
function buzz(e) {
  if (e.type === 'damage' && e.tgt === 0 && (e.crit || e.amount >= 1500)) touch.haptic('hurt');
  else if (e.type === 'perfectDodge' && e.src === 0) touch.haptic('dodge');
  else if (e.type === 'interrupt' && e.tgt === 0) touch.haptic('kick');
  else if (e.type === 'death' && e.tgt === 0) touch.haptic('down');
}
function show(e) {
  const me = game.match.units[0];
  // Keep facing the enemy for a moment after striking them.
  if (e.type === 'ability' && e.src === 0 && game.match.units[e.tgt].team !== me.team) { game.faceHold = 0.4; game.faceId = e.tgt; }
  if (e.type === 'perfectDodge' && e.src === 0) game.slow = SLOW_TIME;
  if (touch.visible()) buzz(e);
  track(game.stats, e);
  onEvent(game, e);
  onSound(game, e);
}

function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(0.05, (now - prev) / 1000);
  prev = now; frames++; fpsTime += real;
  if (fpsTime >= 0.5) { text(fps, Math.round(frames / fpsTime) + ' fps'); frames = 0; fpsTime = 0; }
  if (!game) return;
  const { match, bots, hud, inAir, net } = game;
  let dt = real;
  if (game.slow > 0) { game.slow -= real; dt *= SLOW; }
  time += dt;
  control(dt);
  net?.sendView(match.units[0]);
  if (net?.guest) net.apply(match, now); // a guest draws the host's match and does not run the rules
  else {
    // Step exactly the frame's time: a fixed tick with leftovers makes the whole view judder.
    for (let n = Math.ceil(dt / TICK), h = dt / n; n > 0; n--) {
      for (let i = 0; i < bots.length; i++) think(match, bots[i], h);
      step(match, h);
    }
  }
  net?.publish(match, now); // the host sends the picture (and this frame's events) to the other player
  const events = match.events;
  for (let i = 0; i < events.length; i++) {
    const e = events[i], src = match.units[e.src], tgt = match.units[e.tgt];
    const air = e.type === 'damage' && src && tgt ? travel(e.name, Math.hypot(tgt.x - src.x, tgt.z - src.z)) : 0;
    if (air) inAir.push({ e, left: air });
    else show(e);
  }
  events.length = 0;
  for (let i = 0; i < inAir.length; i++) if ((inAir[i].left -= dt) <= 0) { show(inAir[i].e); inAir.splice(i--, 1); }
  onSound(game);
  drawScene(game, time, dt);
  hud.update(real, game);
  touch.update();
  text(clockEl, clock(match.time));

  // Rating and marks are settled the moment the match ends, once.
  if (match.winner !== null && !game.reward) {
    const bots = match.units.filter(u => u.team !== 0).map(u => game.roster[u.id].rating);
    globalThis.PushToPlay?.finish?.(); // counts a match played in the hub (does nothing outside it)
    game.reward = recordResult({ mode: choice.mode, won: match.winner === 0, level: game.level, opponent: bots.reduce((a, b) => a + b, 0) / bots.length });
  }
  if (match.winner !== null && !game.shown && (game.over += real) > 2.5) {
    game.shown = true;
    const won = match.winner === 0;
    addResult(won);
    release();
    inMatch(false);
    const units = match.units.map((u, i) => ({ cls: u.cls, team: u.team, dead: u.hp <= 0, ...game.roster[i] }));
    dropNet();
    menu.results({ won, time: match.time, stats: game.stats, units, level: game.level, map: match.map.name, reward: game.reward });
  }
}

// Settings the menu's option rows write straight to storage: tell settings.js to look again.
$('#page-controls').addEventListener('click', () => settings.refresh());
const volume = $('#volume'), volumeText = $('#volume-val');
const showVolume = () => { volume.value = Math.round(settings.get('volume') * 100); volumeText.textContent = volume.value + '%'; };
volume.oninput = () => { initAudio(); settings.set('volume', volume.value / 100); showVolume(); };
settings.onChange(name => { if (name === 'volume') showVolume(); else { choice[name] = settings.get(name); menu.mark(); } });
showVolume();
// Haptics only where the browser can buzz (not iPhone Safari): hide the row elsewhere.
if (!touch.hapticsSupported) for (const e of document.querySelectorAll('[data-needs="vibrate"]')) e.hidden = true;
// Full screen, where the browser allows it: asked for from a tap, then landscape if the phone will lock to it.
const fs = $('#fullscreen');
if (document.fullscreenEnabled && fs) {
  fs.hidden = false;
  fs.onclick = async () => {
    fs.blur();
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape').catch(() => {}); }
    } catch { /* refused: stay as we are */ }
  };
}
addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);
// Painted SVGs are costly to redraw, so each one is baked to a PNG once.
bake([ICONS, PORTRAITS, BADGES]);
// Handy for testing: /?auto=rimecaller&mode=2v2&map=cinderspan jumps straight into a match.
const params = new URLSearchParams(location.search), auto = params.get('auto');
if (MODES.includes(params.get('mode'))) choice.mode = params.get('mode');
if (MAPS[params.get('map')]) choice.map = params.get('map');
menu.mark();
if (CLASSES[auto]) { choice.me = auto; start(); }
// Opened by the PushToPlay hub: its lobby chooses class, map and level, then starts the match (does nothing outside the hub).
attachHub({ choice, start, mark: () => menu.mark(), classes, maps: MAP_IDS });
const tab = params.get('tab');
if (tab) document.querySelector(`#tabs [data-tab="${CSS.escape(tab)}"]`)?.click();
