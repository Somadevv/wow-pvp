// Input, camera and the game loop.
import { createMatch, step, jump, setMove, stopCast, byKey, aura, facingTo, hidden, ABILITIES, CLASSES } from './sim.js';
import { createBot, think } from './bot.js';
import { canvas, resize, project } from './render.js';
import { onEvent, drawScene } from './scene.js';
import { travel } from './travel.js';
import { createHud, text } from './hud.js';
import { createMenu, addResult } from './menu.js';
import { createStats, track, clock } from './stats.js';
import { initAudio, onSound, setMuted, isMuted } from './audio.js';
import { createCamera, setMode, rotate, tilt, zoom, updateCamera, faceView, faceStep, stepSens, moveDir, moveYaw, shoulder, wheelAction, slotFor } from './controls.js';

const $ = s => document.querySelector(s);
const TICK = 1 / 120;
const saved = (name, fallback, allowed) => {
  const v = localStorage.getItem('emberpit-' + name);
  return allowed.includes(v) ? v : fallback;
};
const choice = {
  me: saved('me', 'rimecaller', Object.keys(CLASSES)), foe: saved('foe', 'ironsworn', Object.keys(CLASSES)),
  level: saved('level', 'normal', ['easy', 'normal', 'hard']), camera: saved('view', 'classic', ['classic', 'lock']),
};
let game = null;
let sens = stepSens(Number(localStorage.getItem('emberpit-sens')) || 1, 0); // trackpad look speed

function applyCamera() {
  localStorage.setItem('emberpit-view', choice.camera);
  if (game) setMode(game, choice.camera);
  text($('#mode'), choice.camera === 'lock' ? 'Target lock' : 'Classic camera');
}
applyCamera();
function toggleCamera() {
  choice.camera = choice.camera === 'lock' ? 'classic' : 'lock';
  applyCamera();
  menu.mark();
}

const markMute = () => {
  const b = $('#mute');
  b.textContent = isMuted() ? 'Sound off' : 'Sound on';
  b.classList.toggle('off', isMuted());
};
function toggleMute() { initAudio(); setMuted(!isMuted()); markMute(); }
markMute();
$('#mute').onclick = e => { e.currentTarget.blur(); toggleMute(); };

const menu = createMenu(choice, { onStart: () => start(), onCamera: applyCamera });
// Handing the sound engine a finished match stops the arena ambience.
const hush = () => onSound({ match: { winner: -1, units: [] } });
$('#leave').onclick = () => { $('#leave').blur(); game = null; hush(); release(); inMatch(false); menu.show(); };
const inMatch = on => document.body.classList.toggle('in-match', on);

function start() {
  initAudio();
  release();
  const match = createMatch({ classes: [choice.me, choice.foe], prep: 3 });
  const [me, foe] = match.units, toFoe = facingTo(me, foe);
  me.assist = true;
  const yaw = toFoe + (choice.camera === 'lock' ? shoulder(Math.hypot(foe.x - me.x, foe.z - me.z)) : 0);
  game = { match, bot: createBot(1, choice.level, match.seed), target: true, focus: false, fx: [],
    ...createCamera(choice.camera, yaw), stats: createStats(), level: choice.level, classes: match.units.map(u => u.cls), anim: [0, 1].map(() => ({ walk: 0, speed: 0, swing: 0, dead: 0, lx: 0, lz: 0 })), autorun: false, faceHold: 0, over: 0 };
  game.hud = createHud(match, 0, {
    onSelect: () => game.target = true,
    onFocus: () => game.focus = true,
    onError: m => game.hud.error(m),
    onPress: aimBlink,
  });
  menu.hide();
  inMatch(true);
}

// ---------- input ----------
const held = new Set(), drag = { on: false, right: false, moved: 0 };
const keyName = e => e.code.startsWith('Digit') ? e.code.slice(5) : e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : e.key.toLowerCase();
const playing = () => game && !menu.open();

addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey) return;
  initAudio();
  if (!playing()) {
    if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') start();
    else if (keyName(e) === 'm') toggleMute();
    return;
  }
  const k = keyName(e);
  if (['shift', 'alt', 'control', 'capslock'].includes(k)) return;
  if (['tab', ' ', 'numlock'].includes(k) || k.startsWith('arrow')) e.preventDefault();
  if (e.repeat) return;
  if (game.hud.bindKey(e.shiftKey ? 'shift+' + k : k)) return;
  held.add(k);
  const i = slotFor(game.hud.keys(), k, e.shiftKey);
  if (k === 'tab') {
    // Tab again, with them already targeted, turns the view to them.
    const [me, foe] = game.match.units;
    if (game.target && !hidden(me, foe)) faceView(game, facingTo(me, foe));
    game.target = true;
  }
  else if (k === '[' || k === ']') {
    sens = stepSens(sens, k === ']' ? 1 : -1);
    localStorage.setItem('emberpit-sens', sens);
    game.hud.error(`Look sensitivity ${sens}×`);
  }
  else if (k === 'escape') { if (!stopCast(game.match, 0) && game.mode !== 'lock') game.target = false; }
  else if (k === 'x') stopCast(game.match, 0);
  else if (k === ' ') jump(game.match, 0);
  else if (k === 'numlock' || k === '=') game.autorun = !game.autorun;
  else if (i >= 0) { aimBlink(i); game.hud.press(i); }
  else if (k === 'z' || k === 'l') toggleCamera(); // only if not rebound to a spell
  else if (k === 'm') toggleMute();
});
addEventListener('pointerdown', () => initAudio());
// macOS never sends the keyup for a key let go while Cmd is down, so drop everything then.
addEventListener('keyup', e => e.key === 'Meta' ? held.clear() : held.delete(keyName(e)));
function release() { held.clear(); drag.on = false; if (game) game.holding = false; }
addEventListener('blur', release);

// One-finger click-drag looks around. No second button is ever needed.
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('mousedown', e => {
  drag.on = true; drag.right = e.button === 2; drag.moved = 0;
});
addEventListener('mousemove', e => {
  if (!game || !drag.on) return;
  drag.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
  if (drag.moved < 5) return;
  game.holding = true;
  rotate(game, -e.movementX * 0.005 * sens);
  tilt(game, e.movementY * 0.004 * sens);
});
addEventListener('mouseup', e => {
  if (game && drag.on && drag.moved < 5 && e.target === canvas && game.mode !== 'lock') {
    // A click without dragging selects whoever is under the cursor.
    const [me, foe] = game.match.units, [x, y] = project(foe.x, 2, foe.z);
    game.target = !hidden(me, foe) && Math.hypot(e.clientX - x, e.clientY - y) < 80;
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

// The keys being held, as forward/right amounts.
function steering() {
  const f = held.has('w') || held.has('arrowup') || game.autorun ? 1 : 0;
  return [f, (held.has('d') ? 1 : 0) - (held.has('a') ? 1 : 0)];
}
const canTurn = u => !aura(u, 'stun') && !aura(u, 'incap') && !aura(u, 'fear') && !byKey(u, 'glacierTomb');

// Blink goes the way you are steering. (Other spells face the enemy in sim.js.)
function aimBlink(slot) {
  const [me, foe] = game.match.units, [f, s] = steering();
  if (CLASSES[me.cls].bar[slot] !== 'flicker' || !(f || s)) return;
  const d = moveDir(f, s, moveYaw(game, me, hidden(me, foe) ? null : foe));
  me.facing = Math.atan2(d.x, d.z);
}

function control(dt) {
  const { match } = game, [me, foe] = match.units;
  const turn = (held.has('arrowleft') ? 1 : 0) - (held.has('arrowright') ? 1 : 0);
  if (turn) rotate(game, turn * 2.6 * dt);
  if (held.has('w')) game.autorun = false;
  // A stealthed enemy can't be followed, targeted or faced.
  const seen = hidden(me, foe) ? null : foe;
  updateCamera(game, me, seen, dt);
  if (game.mode === 'lock') game.target = !!seen;

  const [f, s] = steering(), dir = moveDir(f, s, moveYaw(game, me, seen));
  setMove(match, 0, dir.x, dir.z);
  game.faceHold -= dt;
  const aiming = me.cast && !ABILITIES[me.cast.key].self;
  if (canTurn(me)) me.facing = faceStep(game, me, { foe: me.hp > 0 && foe.hp > 0 ? seen : null,
    moving: !!(f || s), moveAngle: Math.atan2(dir.x, dir.z), hold: aiming || game.faceHold > 0, dt });
}

// ---------- loop ----------
let prev = performance.now(), frames = 0, fpsTime = 0, time = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - prev) / 1000);
  prev = now; time += dt; frames++; fpsTime += dt;
  if (fpsTime >= 0.5) { text($('#fps'), Math.round(frames / fpsTime) + ' fps'); frames = 0; fpsTime = 0; }
  if (!game) return;
  const { match, bot, hud } = game;
  control(dt);
  // Step exactly the frame's time: a fixed tick with leftovers makes the whole view judder.
  for (let n = Math.ceil(dt / TICK), h = dt / n; n > 0; n--) {
    think(match, bot, h);
    step(match, h);
  }
  const show = e => {
    // Keep facing the enemy for a moment after striking them.
    if (e.type === 'ability' && e.src === 0 && (e.tgt === 1 || ABILITIES[e.key].aim)) game.faceHold = 0.4;
    track(game.stats, e);
    onEvent(game, e);
    onSound(game, e);
  };
  for (const e of match.events.splice(0)) {
    const [src, tgt] = [match.units[e.src], match.units[e.tgt]];
    const air = e.type === 'damage' && src && tgt ? travel(e.name, Math.hypot(tgt.x - src.x, tgt.z - src.z)) : 0;
    if (air) (game.inAir ??= []).push({ e, left: air });
    else show(e);
  }
  for (const h of game.inAir ?? []) if ((h.left -= dt) <= 0) show(h.e);
  if (game.inAir) game.inAir = game.inAir.filter(h => h.left > 0);
  onSound(game);
  drawScene(game, time, dt);
  hud.update(dt, game);
  text($('#clock'), clock(match.time));

  if (match.winner !== null && !game.shown && (game.over += dt) > 2.5) {
    game.shown = true;
    const won = match.winner === 0;
    addResult(won);
    release();
    inMatch(false);
    menu.results({ won, time: match.time, stats: game.stats, classes: game.classes, level: game.level });
  }
}

addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);
// Handy for testing: /?auto=rimecaller jumps straight into a match.
const auto = new URLSearchParams(location.search).get('auto');
if (CLASSES[auto]) { choice.me = auto; start(); }
const tab = new URLSearchParams(location.search).get('tab');
if (tab) document.querySelector(`#tabs [data-tab="${CSS.escape(tab)}"]`)?.click();
