// Input, camera and the game loop.
import { createMatch, step, setMove, stopCast, byKey, aura, lineOfSight, facingTo, ABILITIES, CLASSES } from './sim.js';
import { createBot, think } from './bot.js';
import { canvas, resize, project } from './render.js';
import { onEvent, drawScene } from './scene.js';
import { createHud, text } from './hud.js';
import { ICONS } from './icons.js';

const $ = s => document.querySelector(s);
const TICK = 1 / 120;
const choice = { me: 'rimecaller', foe: 'ironsworn', level: 'normal' };
let game = null;

for (const row of document.querySelectorAll('.pick')) row.onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  choice[row.dataset.pick] = b.dataset.v;
  row.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
};
// Spell book for the chosen class.
function guide() {
  $('#guide').innerHTML = CLASSES[choice.me].bar.map((k, i) =>
    `<div>${ICONS[k]}<span><b>${['1', '2', '3', '4', '5', 'Q', 'E', 'R', 'F', 'C', 'V'][i]} · ${ABILITIES[k].name}</b><br>${ABILITIES[k].desc}</span></div>`).join('');
}
guide();
$('.pick[data-pick="me"]').addEventListener('click', guide);
$('#go').onclick = () => { $('#go').blur(); start(); };

function start() {
  const match = createMatch({ classes: [choice.me, choice.foe], prep: 6 });
  game = { match, bot: createBot(1, choice.level, match.seed), target: false, focus: false, acc: 0, fx: [],
    yaw: 0, camYaw: 0, pitch: 0.38, dist: 17, anim: [0, 1].map(() => ({ walk: 0, speed: 0, swing: 0, dead: 0, lx: 0, lz: 0 })), jump: null, autorun: false, over: 0 };
  game.hud = createHud(match, 0, {
    onSelect: () => game.target = true,
    onFocus: () => game.focus = true,
    onError: m => game.hud.error(m),
    onPress: faceTarget,
  });
  $('#menu').classList.add('hide');
}

// ---------- input ----------
const held = new Set(), mouse = { l: false, r: false, x: 0, y: 0, moved: 0 };
const keyName = e => e.code.startsWith('Digit') ? e.code.slice(5) : e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : e.key.toLowerCase();

addEventListener('keydown', e => {
  if (!game || !$('#menu').classList.contains('hide') || e.metaKey || e.ctrlKey) return;
  const k = keyName(e);
  if (['tab', ' ', 'numlock'].includes(k) || k.startsWith('arrow')) e.preventDefault();
  if (e.repeat) return;
  if (game.hud.bindKey(k)) return;
  held.add(k);
  if (k === 'tab') game.target = true;
  else if (k === 'escape') { if (!stopCast(game.match, 0)) game.target = false; }
  else if (k === 'x') stopCast(game.match, 0);
  else if (k === ' ') { if (!game.jump && !aura(game.match.units[0], 'stun')) { stopCast(game.match, 0); game.jump = 0; } }
  else if (k === 'numlock' || k === '=') game.autorun = !game.autorun;
  else {
    const i = game.hud.keys().indexOf(k);
    if (i >= 0) { faceTarget(i); game.hud.press(i); }
  }
});
addEventListener('keyup', e => held.delete(keyName(e)));
addEventListener('blur', () => { held.clear(); mouse.l = mouse.r = false; });

canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('mousedown', e => {
  if (e.button === 0) mouse.l = true;
  if (e.button === 2) mouse.r = true;
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = 0;
});
addEventListener('mousemove', e => {
  if (!game || !(mouse.l || mouse.r)) return;
  const dx = e.movementX, dy = e.movementY;
  mouse.moved += Math.abs(dx) + Math.abs(dy);
  game.camYaw -= dx * 0.005;
  game.pitch = Math.max(0.03, Math.min(1.35, game.pitch + dy * 0.004));
});
addEventListener('mouseup', e => {
  if (game && mouse.moved < 5 && e.target === canvas) {
    // A click without dragging selects whoever is under the cursor.
    const foe = game.match.units[1], [x, y] = project(foe.x, 2, foe.z);
    if (Math.hypot(e.clientX - x, e.clientY - y) < 80) game.target = true;
    else if (e.button === 0) game.target = false;
  }
  if (e.button === 0) mouse.l = false;
  if (e.button === 2) mouse.r = false;
});
addEventListener('wheel', e => { if (game) game.dist = Math.max(4, Math.min(30, game.dist + e.deltaY * 0.015)); }, { passive: true });

// Turn to face the enemy when using a spell aimed at them.
function faceTarget(slot) {
  const [me, foe] = game.match.units, a = ABILITIES[CLASSES[me.cls].bar[slot]];
  if (aura(me, 'stun') || aura(me, 'incap') || aura(me, 'fear')) return;
  if (a.self && a.name !== 'Cone of Cold') return;
  me.facing = game.yaw = facingTo(me, foe);
}

function control(dt) {
  const { match } = game, me = match.units[0];
  const free = !aura(me, 'stun') && !aura(me, 'incap') && !aura(me, 'fear') && !byKey(me, 'glacierTomb');
  if (mouse.r && free) game.yaw = game.camYaw;
  if (free) me.facing = game.yaw;
  else game.yaw = me.facing;

  let f = (held.has('w') || held.has('arrowup') || (mouse.l && mouse.r) || game.autorun ? 1 : 0) - (held.has('s') || held.has('arrowdown') ? 1 : 0);
  if (held.has('s')) game.autorun = false;
  const s = (held.has('d') || held.has('arrowright') ? 1 : 0) - (held.has('a') || held.has('arrowleft') ? 1 : 0);
  const sin = Math.sin(game.yaw), cos = Math.cos(game.yaw);
  setMove(match, 0, sin * f - cos * s, cos * f + sin * s, f < 0 ? 0.6 : 1);
  if (game.jump !== null && (game.jump += dt) > 0.6) game.jump = null;
  me.y = game.jump === null ? 0 : Math.sin(game.jump / 0.6 * Math.PI) * 1.3;
  // Back behind the character once you start moving without holding the camera.
  if ((f || s) && !mouse.l && !mouse.r) game.camYaw += Math.atan2(Math.sin(game.yaw - game.camYaw), Math.cos(game.yaw - game.camYaw)) * Math.min(1, dt * 4);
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
  for (game.acc += dt; game.acc >= TICK; game.acc -= TICK) {
    think(match, bot, TICK);
    step(match, TICK);
  }
  for (const e of match.events.splice(0)) onEvent(game, e);
  drawScene(game, time, dt);
  hud.update(dt, game);
  text($('#clock'), `${Math.floor(match.time / 60)}:${String(Math.floor(match.time % 60)).padStart(2, '0')}`);

  if (match.winner !== null && (game.over += dt) > 2.5 && $('#menu').classList.contains('hide')) {
    const tally = JSON.parse(localStorage.getItem('emberpit-record') ?? '{"w":0,"l":0}');
    tally[match.winner === 0 ? 'w' : 'l']++;
    localStorage.setItem('emberpit-record', JSON.stringify(tally));
    $('#result').textContent = `${match.winner === 0 ? 'VICTORY' : 'DEFEAT'} in ${Math.round(match.time)}s\nRecord: ${tally.w} wins, ${tally.l} losses`;
    $('#go').textContent = 'Play again';
    $('#menu').classList.remove('hide');
  }
}

addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);
// Handy for testing: /?auto=rimecaller jumps straight into a match.
const auto = new URLSearchParams(location.search).get('auto');
if (auto) { choice.me = auto; start(); }
