import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../public/js/controls.js';
import { CLASSES, PILLARS } from '../public/js/sim.js';

const near = (a, b, eps = 0.02) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const me = { x: 0, z: 0 };
const run = (cam, foe, secs, dt = 1 / 60) => { for (let t = 0; t < secs; t += dt) C.updateCamera(cam, me, foe, dt); };

test('WASD is relative to the view: A and D strafe', () => {
  near(C.moveDir(1, 0, 0).z, 1);
  near(C.moveDir(0, 1, 0).x, -1); // screen-right when looking down +z
  near(C.moveDir(-1, 0, Math.PI / 2).x, -1);
});

test('target lock swings round to keep the enemy in view', () => {
  const cam = C.createCamera('lock', 0), foe = { x: 20, z: 0 };
  run(cam, foe, 3);
  near(cam.camYaw - C.shoulder(20), Math.PI / 2);
  near(C.moveYaw(cam, me, foe), Math.PI / 2); // W runs straight at them
});

test('the camera never jerks, even when the enemy leaps behind you', () => {
  const cam = C.createCamera('lock', 0), foe = { x: 0.1, z: -20 };
  let last = cam.camYaw, v = 0;
  for (let i = 0; i < 240; i++) {
    C.updateCamera(cam, me, foe, 1 / 60);
    const nv = C.wrap(cam.camYaw - last) * 60;
    assert.ok(Math.abs(nv) <= C.MAX_TURN + 1e-6);
    assert.ok(Math.abs(nv - v) < 0.7, `jump ${nv - v}`);
    v = nv; last = cam.camYaw;
  }
});

test('the camera holds steady when the enemy stands on top of you', () => {
  const cam = C.createCamera('lock', 1);
  run(cam, { x: 0.2, z: -0.3 }, 1);
  near(cam.camYaw, 1);
});

test('looking around in target lock drifts back to the enemy', () => {
  const cam = C.createCamera('lock', 0), foe = { x: 0, z: 20 };
  C.rotate(cam, 1.5);
  run(cam, foe, 1);
  assert.ok(cam.camYaw > 1.2);
  run(cam, foe, 6);
  near(cam.camYaw, C.shoulder(20));
});

test('the classic camera only moves when you move it, and answers at once', () => {
  const cam = C.createCamera('classic', 0), foe = { x: 20, z: 0 };
  run(cam, foe, 8);
  near(cam.camYaw, 0); // never drifts towards an enemy by itself
  C.rotate(cam, 1);
  assert.ok(C.turning(cam));
  C.updateCamera(cam, me, foe, 1 / 60);
  assert.ok(cam.camYaw > 0.35 && cam.camYaw < 0.7, String(cam.camYaw));
  run(cam, foe, 0.1);
  assert.ok(cam.camYaw > 0.95, 'settled within a tenth of a second');
  run(cam, foe, 0.5);
  assert.ok(!C.turning(cam));
});

test('asking to look at the target swings the view round smoothly', () => {
  const cam = C.createCamera('classic', 0), foe = { x: 0.1, z: -20 };
  C.faceView(cam, Math.atan2(foe.x, foe.z));
  C.updateCamera(cam, me, foe, 1 / 60);
  assert.ok(Math.abs(cam.camYaw) < 0.7, 'not a snap');
  run(cam, foe, 1);
  near(Math.abs(cam.camYaw), Math.PI, 0.05);
});

test('the character turns with the view, and holds on the enemy after an attack', () => {
  const cam = C.createCamera('classic', 1), far = { x: 0, z: -20 };
  const face = (o) => C.faceStep(cam, { ...me, facing: 0 }, { foe: far, moving: false, moveAngle: 0, hold: false, dt: 1, ...o });
  cam.lookIdle = 9;
  near(face({}), 0);
  near(face({ moving: true }), 1);
  near(Math.abs(face({ moving: true, hold: true })), Math.PI);
  C.rotate(cam, 0.2);
  C.updateCamera(cam, me, far, 0.1);
  near(face({}), cam.camYaw);
});

test('a diagonal swipe does not zoom by accident', () => {
  const w = C.wheelAction({ deltaX: 20, deltaY: 24, deltaMode: 0 });
  assert.equal(w.zoom, 0);
  assert.ok(w.yaw < 0);
});

test('look sensitivity steps and stays in range', () => {
  near(C.stepSens(1, 1), 1.2);
  near(C.stepSens(1, -1), 0.8);
  near(C.stepSens(2.4, 1), 2.4);
  near(C.stepSens(0.4, -1), 0.4);
});

test('a pillar close behind pulls the camera in smoothly; a distant one does not', () => {
  const p = PILLARS[0], cam = C.createCamera('classic', 0);
  const behind = gap => ({ x: p.x, z: p.z + p.r + gap });
  cam.pitch = cam.pitchGoal = 0.6;
  C.updateCamera(cam, behind(10), null, 1 / 60);
  near(cam.boom, cam.dist);
  let last = cam.boom;
  for (let i = 0; i < 60; i++) {
    C.updateCamera(cam, behind(3), null, 1 / 60);
    assert.ok(last - cam.boom < 4, 'no jump');
    last = cam.boom;
  }
  assert.ok(cam.boom * Math.cos(cam.pitch) < 3, String(cam.boom));
  C.updateCamera(cam, behind(10), null, 1 / 60);
  near(cam.boom, last); // waits before easing out, so passing pillars do not pump the zoom
  for (let i = 0; i < 200; i++) C.updateCamera(cam, behind(10), null, 1 / 60);
  near(cam.boom, cam.dist, 0.2);
});

test('switching modes does not move the view at once', () => {
  const cam = C.createCamera('lock', 0.7);
  C.setMode(cam, 'classic');
  run(cam, { x: 20, z: 0 }, 1);
  near(cam.camYaw, 0.7);
});

test('trackpad gestures: swipe rotates, scroll and pinch zoom', () => {
  assert.ok(C.wheelAction({ deltaX: 40, deltaY: 3, deltaMode: 0 }).yaw < 0);
  assert.equal(C.wheelAction({ deltaX: 40, deltaY: 3, deltaMode: 0 }).zoom, 0);
  assert.ok(C.wheelAction({ deltaX: 2, deltaY: 30, deltaMode: 0 }).zoom > 0);
  const pinch = C.wheelAction({ deltaX: 0, deltaY: -5, deltaMode: 0, ctrlKey: true });
  assert.ok(pinch.zoom < -0.3 && pinch.yaw === 0);
});

test('zoom is eased and clamped', () => {
  const cam = C.createCamera('lock', 0), start = cam.dist;
  C.zoom(cam, 100);
  assert.equal(cam.dist, start);
  run(cam, { x: 0, z: 20 }, 2);
  near(cam.dist, 30, 0.1);
});

test('with no visible enemy the camera holds still and W follows the view', () => {
  const cam = C.createCamera('lock', 0.5);
  run(cam, null, 2);
  near(cam.camYaw, 0.5);
  near(C.moveYaw(cam, me, null), 0.5);
});

test('every class has one default key per spell, all on the left hand', () => {
  for (const [cls, { bar }] of Object.entries(CLASSES)) {
    const keys = C.defaultKeys(cls);
    assert.equal(keys.length, bar.length, cls);
    assert.equal(new Set(keys).size, keys.length, cls + ' duplicates');
    for (const k of keys) assert.match(k, /^(shift\+)?[1-5qertfgcvb]$/);
  }
});

test('the rogue bar has two rows that hold every spell once', () => {
  const rows = C.barRows('rogue');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.flat().sort(), [...CLASSES.rogue.bar].sort());
});

test('shift chooses the second binding, and falls back when there is none', () => {
  const keys = C.defaultKeys('rogue'), at = k => CLASSES.rogue.bar[C.slotFor(keys, k, true)];
  assert.equal(at('1'), 'cheapShot');
  assert.equal(CLASSES.rogue.bar[C.slotFor(keys, '1', false)], 'sinisterStrike');
  assert.equal(C.slotFor(C.defaultKeys('rimecaller'), '1', true), 0);
  assert.equal(CLASSES.ironsworn.bar[C.slotFor(C.defaultKeys('ironsworn'), '1', false)], 'heroicStrike');
  assert.equal(CLASSES.ironsworn.bar[C.slotFor(C.defaultKeys('ironsworn'), 'e', false)], 'gagStrike');
  assert.equal(C.keyLabel('shift+q'), '⇧Q');
});
