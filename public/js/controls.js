// Camera and movement maths for keyboard + trackpad play. No DOM, so it runs in tests.
import { MAPS } from './maps.js';
import { CC } from './targets.js';
import { aura, byKey, CLASSES } from './sim.js';

const FOLLOW = 30;           // the camera is all but there within a tenth of a second
const SWING = 10;            // the slower turn when you ask to look at your target
const FACE_SPEED = 25;       // radians per second the character turns
const EYE = 2.6;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const approach = (from, to, step) => from + clamp(wrap(to - from), -step, step);

// f: forward/back, s: right/left.
export const moveDir = (f, s, yaw) => ({ x: Math.sin(yaw) * f - Math.cos(yaw) * s, z: Math.cos(yaw) * f + Math.sin(yaw) * s });

// Fixed: one high angle from your own end that never turns. Follow: swings round with you.
const FIXED = { pitch: 0.95, dist: 32, near: 20, far: 46 };
const LEAN = 4, LEAN_SHARE = 0.25;   // how far the framing may lean toward your target
export function createCamera(yaw, mode = 'follow') {
  const fixed = mode === 'fixed';
  if (fixed) yaw = 0;
  const pitch = fixed ? FIXED.pitch : 0.32, dist = fixed ? FIXED.dist : 16;
  return { fixed, camYaw: yaw, yawGoal: yaw, lookIdle: 9, holding: false,
    pitch, pitchGoal: pitch, dist, distGoal: dist, boom: null, boomWait: 0, swing: false, at: null, was: null, lean: { x: 0, z: 0 } };
}
export function rotate(cam, d) {
  if (cam.fixed) return;
  cam.lookIdle = 0;
  cam.swing = false;
  cam.yawGoal += d;
}
// True just after you turned the view yourself: a standing character turns with it.
export const turning = cam => !cam.fixed && (cam.holding || cam.lookIdle < 0.15);
export const tilt = (cam, d) => { if (!cam.fixed) cam.pitchGoal = clamp(cam.pitchGoal + d, 0.12, 1.2); };
export const zoom = (cam, d) => cam.distGoal = clamp(cam.distGoal + d, cam.fixed ? FIXED.near : 8, cam.fixed ? FIXED.far : 45);

// Swing the view round to a heading.
export function faceView(cam, yaw) {
  if (cam.fixed) return;
  cam.yawGoal = cam.camYaw + wrap(yaw - cam.camYaw);
  cam.swing = true;
}

// Which way the character should face this frame: the way it runs, or at the enemy when standing to fight.
export function faceStep(cam, me, { foe, moving, moveAngle, hold, dt }) {
  const to = yaw => approach(me.facing, yaw, FACE_SPEED * dt);
  if (moving) return to(moveAngle);
  const toFoe = foe && Math.atan2(foe.x - me.x, foe.z - me.z);
  if (cam.fixed) return foe ? to(toFoe) : me.facing;
  // Just attacked, or in melee with them ahead of the view: stay on them.
  if (foe && (hold || (Math.hypot(foe.x - me.x, foe.z - me.z) < 7 && Math.abs(wrap(toFoe - cam.camYaw)) < 1.6))) return to(toFoe);
  return turning(cam) ? to(cam.camYaw) : me.facing;
}

// How far along (dx, dz) from a point inside or outside a circle until the ray meets it.
function rayCircle(x, z, dx, dz, r) {
  const b = x * dx + z * dz, disc = b * b - (x * x + z * z - r * r);
  if (disc < 0) return null;
  return [-b - Math.sqrt(disc), -b + Math.sqrt(disc)];
}
// The longest camera boom that keeps the character in sight.
function clearBoom(cam, me, map) {
  const dx = -Math.sin(cam.camYaw), dz = -Math.cos(cam.camYaw), rise = Math.tan(cam.pitch);
  // The arena wall is cut away by the renderer (and bridges turn see-through), so only tall stone pulls the camera in.
  let far = cam.dist;
  const eye = EYE + (me.y ?? 0);
  for (const p of map.pillars) {
    const hit = rayCircle(me.x - p.x, me.z - p.z, dx, dz, p.r + 0.3);
    if (hit && hit[1] > 0 && hit[0] * rise < p.top - eye) far = Math.min(far, hit[0] - 0.4);
  }
  return Math.min(cam.dist, Math.max(3, far / Math.cos(cam.pitch)));
}
// Pull in quickly, but wait a moment before easing out so passing a pillar does not pump the zoom.
function updateBoom(cam, me, dt, map) {
  const want = clearBoom(cam, me, map);
  cam.boom ??= want;
  if (want < cam.boom + 0.5) { // still blocked: follow closely and restart the wait
    cam.boom += (want - cam.boom) * ease(14, dt);
    cam.boomWait = 0.35;
  } else if ((cam.boomWait -= dt) <= 0) cam.boom += (want - cam.boom) * ease(3, dt);
}

// Where the camera looks: after you, with a half-jump when you teleport, leaning a little to your target.
function follow(cam, me, dt, target) {
  const y = me.y ?? 0;
  cam.at ??= { x: me.x, y, z: me.z };
  cam.was ??= { x: me.x, z: me.z };
  const k = cam.lean;
  let wantX = 0, wantZ = 0;
  if (target) {
    const dx = target.x - me.x, dz = target.z - me.z, d = Math.hypot(dx, dz) || 1, far = Math.min(LEAN, d * LEAN_SHARE);
    wantX = dx / d * far; wantZ = dz / d * far;
  }
  const was = { x: cam.at.x - k.x, y: cam.at.y, z: cam.at.z - k.z };
  k.x += (wantX - k.x) * Math.min(1, dt * 3); k.z += (wantZ - k.z) * Math.min(1, dt * 3);
  if (Math.hypot(me.x - cam.was.x, me.z - cam.was.z) > 4) { was.x += (me.x - was.x) * 0.5; was.z += (me.z - was.z) * 0.5; }
  const t = Math.min(1, dt * 8);
  cam.at.x = was.x + (me.x - was.x) * t + k.x;
  cam.at.z = was.z + (me.z - was.z) * t + k.z;
  cam.at.y = was.y + (y - was.y) * t;
  cam.was.x = me.x; cam.was.z = me.z;
}

export function updateCamera(cam, me, dt, map = MAPS.emberpit, target = null) {
  if (cam.fixed) {
    cam.dist += (cam.distGoal - cam.dist) * ease(10, dt);
    cam.boom = cam.dist;
    follow(cam, me, dt, target);
    return;
  }
  cam.pitch += (cam.pitchGoal - cam.pitch) * ease(12, dt);
  cam.dist += (cam.distGoal - cam.dist) * ease(10, dt);
  if (!cam.holding) cam.lookIdle += dt;
  const off = wrap(cam.yawGoal - cam.camYaw);
  cam.camYaw = wrap(cam.camYaw + off * ease(cam.swing ? SWING : FOLLOW, dt));
  if (Math.abs(off) < 0.02) cam.swing = false;
  updateBoom(cam, me, dt, map);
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
// Deep Freeze sits after Frost Nova, on T.
const MAGE = [...CASTER.slice(0, 4), 't', ...CASTER.slice(4), 'g'];
// The rogue has two bar pages: from stealth (or Shadow Dance) the openers take over the main keys.
const UTILITY = {
  stealth: 'g', deadlyThrow: 'shift+t', backstab: 't', kick: 'e', blind: 'f', shadowstep: 'r', sprint: 'shift+r', evasion: 'c',
  cloakOfShadows: 'shift+c', vanish: 'shift+g', preparation: 'shift+v', trinket: 'v', shadowDance: 'shift+2',
};
const ROGUE = {
  normal: { ...UTILITY, sinisterStrike: '1', eviscerate: '2', kidneyShot: '3', sliceAndDice: '4', rupture: '5', gouge: 'q' },
  stealth: { ...UTILITY, cheapShot: '1', ambush: '2', garrote: '3', sap: '4', eviscerate: '5', kidneyShot: 'q' },
};
export const pageOf = u => u.cls === 'rogue' && (aura(u, 'stealth') || byKey(u, 'shadowDance')) ? 'stealth' : 'normal';
export const pagesOf = cls => cls === 'rogue' ? ['normal', 'stealth'] : ['normal'];
// Heals on the number row, forms on R F G, cat and bear attacks around E.
const DRUID = {
  lifebloom: '1', rejuvenation: '2', regrowth: '3', swiftmend: '4', naturesSwiftness: 'shift+3', cyclone: 'q', entanglingRoots: 't',
  moonfire: 'shift+r', barkskin: 'c', bearForm: 'f', catForm: 'r', travelForm: 'g', claw: 'e', ferociousBite: 'shift+e', mangle: 'shift+f', bash: '5', trinket: 'v',
};
// In the warrior's bar order; the spammable strike sits on 1.
const WARRIOR = ['2', '1', '3', '4', '5', 'r', 'q', 'e', 't', 'f', 'c', 'v'];
// One entry per ability in bar order; '' for those not on this page.
export const defaultKeys = (cls, page = 'normal') => cls === 'rogue' ? CLASSES.rogue.bar.map(k => ROGUE[page][k] ?? '') : cls === 'druid' ? Object.values(DRUID) : cls === 'ironsworn' ? [...WARRIOR] : [...MAGE];

// Long bars take two rows: the fighting row underneath.
const DRUID_ROWS = [
  ['lifebloom', 'rejuvenation', 'regrowth', 'swiftmend', 'naturesSwiftness', 'cyclone', 'entanglingRoots', 'moonfire', 'barkskin'],
  ['bearForm', 'catForm', 'travelForm', 'claw', 'ferociousBite', 'mangle', 'bash', 'trinket'],
];
const ROGUE_ROWS = {
  normal: [
    ['stealth', 'sprint', 'evasion', 'cloakOfShadows', 'vanish', 'preparation', 'shadowDance'],
    ['sinisterStrike', 'eviscerate', 'kidneyShot', 'sliceAndDice', 'rupture', 'backstab', 'deadlyThrow', 'gouge', 'kick', 'shadowstep', 'blind', 'trinket'],
  ],
  stealth: [
    ['stealth', 'sprint', 'evasion', 'cloakOfShadows', 'vanish', 'preparation', 'shadowDance'],
    ['cheapShot', 'ambush', 'garrote', 'sap', 'eviscerate', 'kidneyShot', 'backstab', 'deadlyThrow', 'kick', 'shadowstep', 'blind', 'trinket'],
  ],
};
export const barRows = (cls, page = 'normal') => cls === 'rogue' ? ROGUE_ROWS[page] : cls === 'druid' ? DRUID_ROWS : null;

export function slotFor(keys, key, shift) {
  const i = shift ? keys.indexOf('shift+' + key) : -1;
  return i >= 0 ? i : keys.indexOf(key);
}
export const keyLabel = k => k.replace('shift+', '⇧').toUpperCase();

// What a press means: a slot, and whether it goes to the other enemy (Shift + a crowd-control key).
export function resolveKey(keys, bar, key, shift) {
  if (shift) {
    const plain = keys.indexOf(key);
    if (plain >= 0 && CC.has(bar[plain])) return { slot: plain, other: true };
  }
  const slot = slotFor(keys, key, shift);
  return slot < 0 ? null : { slot, other: false };
}
// A spell sitting on the Shift version of a crowd-control key, or null.
export function shiftClash(keys, bar) {
  for (let i = 0; i < keys.length; i++) {
    if (!keys[i] || keys[i].startsWith('shift+') || !CC.has(bar[i])) continue;
    const other = keys.indexOf('shift+' + keys[i]);
    if (other >= 0) return { cc: bar[i], spell: bar[other], key: keys[i] };
  }
  return null;
}

const storeKey = (cls, page) => 'emberpit-keys3-' + cls + (page === 'normal' ? '' : '-' + page);
export function loadKeys(cls, page = 'normal') {
  const fallback = defaultKeys(cls, page);
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey(cls, page)));
    if (saved?.length === fallback.length) return saved;
    // Bindings from before Shift became "the other enemy" carry over if they do not collide with it.
    const old = page === 'normal' && JSON.parse(localStorage.getItem('emberpit-keys2-' + cls));
    if (old?.length === fallback.length && !shiftClash(old, CLASSES[cls].bar)) return old;
  } catch { /* keep defaults */ }
  return fallback;
}
export { storeKey };
