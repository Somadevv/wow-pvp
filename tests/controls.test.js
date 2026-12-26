import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../public/js/controls.js';
import { CLASSES, PILLARS } from '../public/js/sim.js';

const near = (a, b, eps = 0.02) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const me = { x: 0, z: 0 };
const run = (cam, secs, dt = 1 / 60) => { for (let t = 0; t < secs; t += dt) C.updateCamera(cam, me, dt); };

test('WASD is relative to the view: A and D strafe, S comes back', () => {
  near(C.moveDir(1, 0, 0).z, 1);
  near(C.moveDir(0, 1, 0).x, -1); // screen-right when looking down +z
  near(C.moveDir(-1, 0, Math.PI / 2).x, -1);
});

test('the camera only moves when you move it, and answers at once', () => {
  const cam = C.createCamera(0, 'follow');
  run(cam, 8);
  near(cam.camYaw, 0); // never drifts towards an enemy by itself
  C.rotate(cam, 1);
  assert.ok(C.turning(cam));
  C.updateCamera(cam, me, 1 / 60);
  assert.ok(cam.camYaw > 0.35 && cam.camYaw < 0.7, String(cam.camYaw));
  run(cam, 0.1);
  assert.ok(cam.camYaw > 0.95, 'settled within a tenth of a second');
  run(cam, 0.5);
  assert.ok(!C.turning(cam));
});

test('asking to look at the target swings the view round smoothly', () => {
  const cam = C.createCamera(0, 'follow');
  C.faceView(cam, Math.atan2(0.1, -20));
  C.updateCamera(cam, me, 1 / 60);
  assert.ok(Math.abs(cam.camYaw) < 0.7, 'not a snap');
  run(cam, 1);
  near(Math.abs(cam.camYaw), Math.PI, 0.05);
});

test('running faces the way you go; standing faces the enemy you attack', () => {
  const cam = C.createCamera(1, 'follow'), far = { x: 0, z: -20 };
  const face = o => C.faceStep(cam, { ...me, facing: 0 }, { foe: far, moving: false, moveAngle: 0, hold: false, dt: 1, ...o });
  near(face({}), 0);
  near(face({ moving: true, moveAngle: -2 }), -2);
  near(face({ moving: true, moveAngle: -2, hold: true }), -2);
  near(Math.abs(face({ hold: true })), Math.PI);
  C.rotate(cam, 0.2);
  C.updateCamera(cam, me, 0.1);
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
  const p = PILLARS[0], cam = C.createCamera(0, 'follow');
  const behind = gap => ({ x: p.x, z: p.z + p.r + gap });
  cam.pitch = cam.pitchGoal = 0.6;
  C.updateCamera(cam, behind(10), 1 / 60);
  near(cam.boom, cam.dist);
  let last = cam.boom;
  for (let i = 0; i < 60; i++) {
    C.updateCamera(cam, behind(3), 1 / 60);
    assert.ok(last - cam.boom < 6, 'no jump');
    last = cam.boom;
  }
  assert.ok(cam.boom * Math.cos(cam.pitch) < 3, String(cam.boom));
  C.updateCamera(cam, behind(10), 1 / 60);
  near(cam.boom, last); // waits before easing out, so passing pillars do not pump the zoom
  for (let i = 0; i < 200; i++) C.updateCamera(cam, behind(10), 1 / 60);
  near(cam.boom, cam.dist, 0.2);
});

test('trackpad gestures: swipe rotates, scroll and pinch zoom', () => {
  assert.ok(C.wheelAction({ deltaX: 40, deltaY: 3, deltaMode: 0 }).yaw < 0);
  assert.equal(C.wheelAction({ deltaX: 40, deltaY: 3, deltaMode: 0 }).zoom, 0);
  assert.ok(C.wheelAction({ deltaX: 2, deltaY: 30, deltaMode: 0 }).zoom > 0);
  const pinch = C.wheelAction({ deltaX: 0, deltaY: -5, deltaMode: 0, ctrlKey: true });
  assert.ok(pinch.zoom < -0.3 && pinch.yaw === 0);
});

test('zoom is eased and clamped', () => {
  const cam = C.createCamera(0, 'follow'), start = cam.dist;
  C.zoom(cam, 100);
  assert.equal(cam.dist, start);
  run(cam, 2);
  near(cam.dist, 45, 0.1);
});

test('every class has one default key per spell, all on the left hand', () => {
  for (const [cls, { bar }] of Object.entries(CLASSES)) {
    const keys = C.defaultKeys(cls), all = C.pagesOf(cls).flatMap(p => C.defaultKeys(cls, p));
    assert.equal(keys.length, bar.length, cls);
    bar.forEach((k, i) => assert.ok(C.pagesOf(cls).some(p => C.defaultKeys(cls, p)[i]), `${cls} ${k} has no key`));
    for (const k of all.filter(Boolean)) assert.match(k, /^(shift\+)?[1-5qertfgcvb]$/);
  }
});

test('the rogue bar has two rows that hold every spell of its page once', () => {
  for (const page of ['normal', 'stealth']) {
    const rows = C.barRows('rogue', page), keys = C.defaultKeys('rogue', page);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.flat().sort(), CLASSES.rogue.bar.filter((_, i) => keys[i]).sort());
  }
});

test('shift chooses the second binding, and falls back when there is none', () => {
  const keys = C.defaultKeys('rogue'), at = k => CLASSES.rogue.bar[C.slotFor(keys, k, true)];
  assert.equal(at('r'), 'sprint');
  assert.equal(at('t'), 'deadlyThrow');
  assert.equal(CLASSES.rogue.bar[C.slotFor(keys, '1', false)], 'sinisterStrike');
  assert.equal(C.slotFor(C.defaultKeys('rimecaller'), '1', true), 0);
  assert.equal(CLASSES.ironsworn.bar[C.slotFor(C.defaultKeys('ironsworn'), '1', false)], 'heroicStrike');
  assert.equal(CLASSES.ironsworn.bar[C.slotFor(C.defaultKeys('ironsworn'), 'e', false)], 'gagStrike');
  assert.equal(C.keyLabel('shift+q'), '⇧Q');
});

test('the arena wall behind you does not crowd the camera', () => {
  const cam = C.createCamera(0, 'follow');
  for (let i = 0; i < 120; i++) C.updateCamera(cam, { x: 0, z: -20, facing: 0 }, 1 / 60);
  near(cam.boom, cam.dist, 0.1);
});
