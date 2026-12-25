// Camera and movement maths for keyboard + trackpad play. No DOM, so it runs in tests.
import { PILLARS } from './sim.js';

export const MAX_TURN = 3.2; // radians per second
const SPRING = 6;            // how briskly the follow camera catches up
const MAX_ACCEL = 30;
const LOOK_HOLD = 1.5;       // seconds a manual look lasts before drifting back (target lock)
const FOLLOW = 30;           // classic camera: all but there within a tenth of a second
const SWING = 10;            // the slower turn when you ask to look at your target
const FACE_SPEED = 25;       // radians per second the character turns
const PILLAR_TOP = 8.4, EYE = 2.6;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const approach = (from, to, step) => from + clamp(wrap(to - from), -step, step);
// Sit a little to one side so your own character never hides the enemy.
export const shoulder = d => 0.12 + 0.2 * clamp((16 - d) / 12, 0, 1);

// f: forward/back, s: right/left.
export const moveDir = (f, s, yaw) => ({ x: Math.sin(yaw) * f - Math.cos(yaw) * s, z: Math.cos(yaw) * f + Math.sin(yaw) * s });

export function createCamera(mode, yaw) {
  return { mode, camYaw: yaw, yawGoal: yaw, camVel: 0, look: 0, lookIdle: LOOK_HOLD, holding: false,
    pitch: 0.45, pitchGoal: 0.45, dist: 18, distGoal: 18, boom: null, boomWait: 0, swing: false };
}
export function setMode(cam, mode) {
  Object.assign(cam, { mode, yawGoal: cam.camYaw, camVel: 0, look: 0, lookIdle: 0, swing: false });
}
export function rotate(cam, d) {
  cam.lookIdle = 0;
  cam.swing = false;
  if (cam.mode === 'lock') cam.look = wrap(cam.look + d);
  else cam.yawGoal += d;
}
// True just after you turned the view yourself: the character turns with it.
export const turning = cam => cam.holding || cam.lookIdle < 0.15;
export const tilt = (cam, d) => cam.pitchGoal = clamp(cam.pitchGoal + d, 0.12, 1.2);
export const zoom = (cam, d) => cam.distGoal = clamp(cam.distGoal + d, 8, 30);

// Swing the view round to a heading.
export function faceView(cam, yaw) {
  if (cam.mode === 'lock') { cam.look = 0; return; }
  cam.yawGoal = cam.camYaw + wrap(yaw - cam.camYaw);
  cam.swing = true;
}

// Which way the character should face this frame.
export function faceStep(cam, me, { foe, moving, moveAngle, hold, dt }) {
  const to = yaw => approach(me.facing, yaw, FACE_SPEED * dt);
  const toFoe = foe && Math.atan2(foe.x - me.x, foe.z - me.z);
  if (cam.mode === 'lock') return foe ? to(toFoe) : moving ? to(moveAngle) : me.facing;
  // Just attacked, or in melee with them ahead of the view: stay on them.
  if (foe && (hold || (Math.hypot(foe.x - me.x, foe.z - me.z) < 7 && Math.abs(wrap(toFoe - cam.camYaw)) < 1.6))) return to(toFoe);
  return moving || turning(cam) ? to(cam.camYaw) : me.facing;
}

// How far along (dx, dz) from a point inside or outside a circle until the ray meets it.
function rayCircle(x, z, dx, dz, r) {
  const b = x * dx + z * dz, disc = b * b - (x * x + z * z - r * r);
  if (disc < 0) return null;
  return [-b - Math.sqrt(disc), -b + Math.sqrt(disc)];
}
// The longest camera boom that keeps the character in sight.
function clearBoom(cam, me) {
  const dx = -Math.sin(cam.camYaw), dz = -Math.cos(cam.camYaw), rise = Math.tan(cam.pitch);
  // Stay inside the wall: the camera would otherwise end up in the stonework.
  let far = rayCircle(me.x, me.z, dx, dz, 27)?.[1] ?? 0;
  for (const p of PILLARS) {
    const hit = rayCircle(me.x - p.x, me.z - p.z, dx, dz, p.r + 0.3);
    if (hit && hit[1] > 0 && hit[0] * rise < PILLAR_TOP - EYE) far = Math.min(far, hit[0] - 0.4);
  }
  return Math.min(cam.dist, Math.max(3, far / Math.cos(cam.pitch)));
}
// Pull in quickly, but wait a moment before easing out so passing a pillar does not pump the zoom.
function updateBoom(cam, me, dt) {
  const want = clearBoom(cam, me);
  cam.boom ??= want;
  if (want < cam.boom + 0.5) { // still blocked: follow closely and restart the wait
    cam.boom += (want - cam.boom) * ease(14, dt);
    cam.boomWait = 0.35;
  } else if ((cam.boomWait -= dt) <= 0) cam.boom += (want - cam.boom) * ease(3, dt);
}

// The heading that W follows.
export function moveYaw(cam, me, foe) {
  if (cam.mode !== 'lock' || !foe) return cam.camYaw;
  return cam.camYaw - shoulder(Math.hypot(foe.x - me.x, foe.z - me.z));
}

export function updateCamera(cam, me, foe, dt) {
  cam.pitch += (cam.pitchGoal - cam.pitch) * ease(12, dt);
  cam.dist += (cam.distGoal - cam.dist) * ease(10, dt);
  if (!cam.holding) cam.lookIdle += dt;
  if (cam.mode !== 'lock') {
    const off = wrap(cam.yawGoal - cam.camYaw);
    cam.camYaw = wrap(cam.camYaw + off * ease(cam.swing ? SWING : FOLLOW, dt));
    if (Math.abs(off) < 0.02) cam.swing = false;
    updateBoom(cam, me, dt);
    return;
  }
  updateBoom(cam, me, dt);
  if (!cam.holding && cam.lookIdle > LOOK_HOLD) cam.look *= 1 - ease(2.5, dt);
  if (!foe) {
    // Nobody to follow (stealth): coast to a stop, and turn only by hand.
    cam.camYaw = wrap(cam.camYaw + cam.look * ease(8, dt));
    cam.look *= 1 - ease(8, dt);
    cam.camVel *= 1 - ease(8, dt);
    cam.camYaw = wrap(cam.camYaw + cam.camVel * dt);
    return;
  }
  const dx = foe.x - me.x, dz = foe.z - me.z, d = Math.hypot(dx, dz);
  // Up close the direction to the enemy swings wildly, so follow it lazily (or not at all).
  const trust = clamp((d - 1) / 7, 0, 1);
  const goal = trust ? Math.atan2(dx, dz) + shoulder(d) + cam.look : cam.camYaw;
  const k = SPRING * Math.max(0.35, trust);
  const err = clamp(wrap(goal - cam.camYaw), -2 * MAX_TURN / k, 2 * MAX_TURN / k);
  const accel = clamp(k * k * err - 2 * k * cam.camVel, -MAX_ACCEL, MAX_ACCEL);
  cam.camVel = clamp(cam.camVel + accel * dt, -MAX_TURN, MAX_TURN);
  cam.camYaw = wrap(cam.camYaw + cam.camVel * dt);
}

// A two-finger swipe or pinch (which browsers report as a ctrl+wheel).
export function wheelAction(e) {
  const unit = e.deltaMode === 1 ? 16 : 1, x = e.deltaX * unit, y = e.deltaY * unit;
  if (e.ctrlKey) return { yaw: 0, zoom: clamp(y, -40, 40) * 0.12 };
  // Only a clearly vertical swipe zooms, so a slanted look does not.
  const zooming = Math.abs(y) > 2 * Math.abs(x);
  return { yaw: zooming ? 0 : clamp(x, -120, 120) * -0.005, zoom: zooming ? clamp(y, -120, 120) * 0.025 : 0 };
}
// Look sensitivity, stepped with [ and ].
export const stepSens = (s, dir) => Math.round(clamp(s + 0.2 * dir, 0.4, 2.4) * 10) / 10;

// ---------- keys ----------
// Everything sits under the left hand. Same habits on every class: E interrupts, V is the trinket.
const CASTER = ['1', '2', '3', '4', '5', 'q', 'e', 'r', 'f', 'c', 'v'];
const ROGUE = {
  stealth: 'g', cheapShot: 'shift+1', ambush: 'shift+2', garrote: 'shift+3', sap: 'shift+4',
  sinisterStrike: '1', eviscerate: '2', kidneyShot: '3', sliceAndDice: '4', rupture: '5', deadlyThrow: 't',
  kick: 'e', gouge: 'q', blind: 'f', shadowstep: 'r', sprint: 'shift+r', evasion: 'c', cloakOfShadows: 'shift+c',
  vanish: 'shift+f', preparation: 'shift+v', trinket: 'v',
};
// In the warrior's bar order; the spammable strike sits on 1.
const WARRIOR = ['2', '1', '3', '4', '5', 'r', 'q', 'e', 't', 'f', 'c', 'v'];
export const defaultKeys = cls => cls === 'rogue' ? Object.values(ROGUE) : cls === 'ironsworn' ? [...WARRIOR] : [...CASTER];

// The rogue bar: openers and escapes on top, the fighting row underneath.
export const barRows = cls => cls !== 'rogue' ? null : [
  ['stealth', 'cheapShot', 'ambush', 'garrote', 'sap', 'sprint', 'evasion', 'cloakOfShadows', 'vanish', 'preparation'],
  ['sinisterStrike', 'eviscerate', 'kidneyShot', 'sliceAndDice', 'rupture', 'deadlyThrow', 'gouge', 'kick', 'shadowstep', 'blind', 'trinket'],
];

export function slotFor(keys, key, shift) {
  const i = shift ? keys.indexOf('shift+' + key) : -1;
  return i >= 0 ? i : keys.indexOf(key);
}
export const keyLabel = k => k.replace('shift+', '⇧').toUpperCase();

export function loadKeys(cls) {
  const fallback = defaultKeys(cls);
  try {
    const saved = JSON.parse(localStorage.getItem('emberpit-keys2-' + cls));
    if (saved?.length === fallback.length) return saved;
  } catch { /* keep defaults */ }
  return fallback;
}
