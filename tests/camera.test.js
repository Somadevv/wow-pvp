import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../public/js/controls.js';
import { MAPS } from '../public/js/maps.js';

const near = (a, b, eps = 0.05) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const me = (x = 0, z = 0) => ({ x, z, y: 0, facing: 0 });
const run = (cam, u, secs, target) => { for (let t = 0; t < secs; t += 1 / 60) C.updateCamera(cam, u, 1 / 60, MAPS.emberpit, target); };

test('the optional fixed camera gives a high view from your own end', () => {
  const cam = C.createCamera(Math.PI, 'fixed');
  assert.ok(cam.fixed);
  near(cam.camYaw, 0);
  near(cam.pitch, 0.95);
  assert.ok(cam.dist >= 26);
});

test('nothing turns or tilts it: not swipes, drags, tab or arrows; zoom still works', () => {
  const cam = C.createCamera(0, 'fixed');
  C.rotate(cam, 1); C.tilt(cam, 0.5); C.faceView(cam, 2);
  cam.holding = true;
  run(cam, me(), 1);
  assert.deepEqual([cam.camYaw, cam.pitch], [0, 0.95]);
  assert.ok(!C.turning(cam));
  C.zoom(cam, -100); run(cam, me(), 2);
  assert.ok(cam.dist > 14 && cam.dist < 26, `${cam.dist}`);
});

test('it follows softly, and half-jumps when you teleport', () => {
  const cam = C.createCamera(0, 'fixed'), u = me();
  run(cam, u, 0.1);
  u.z = 1; C.updateCamera(cam, u, 1 / 60);
  assert.ok(cam.at.z > 0.05 && cam.at.z < 0.3, `${cam.at.z}`);
  run(cam, u, 1); near(cam.at.z, 1);
  u.z = 21; C.updateCamera(cam, u, 1 / 60);
  assert.ok(cam.at.z > 10 && cam.at.z < 15, `${cam.at.z}`);
});

test('a target leans the framing a few yards, never more, without turning', () => {
  const cam = C.createCamera(0, 'fixed');
  run(cam, me(), 2, { x: 40, z: 0 });
  assert.ok(cam.at.x > 1.5 && cam.at.x <= 4.01, `${cam.at.x}`);
  near(cam.camYaw, 0);
  run(cam, me(), 2); near(cam.at.x, 0);
});

test('stonework never pulls the fixed camera in', () => {
  const cam = C.createCamera(0, 'fixed'), p = MAPS.emberpit.pillars[0];
  run(cam, me(p.x, p.z + p.r + 1), 1);
  near(cam.boom, cam.dist);
});

test('standing still, you face your enemy wherever they are', () => {
  const cam = C.createCamera(0, 'fixed');
  const yaw = C.faceStep(cam, me(), { foe: { x: 0, z: -20 }, moving: false, moveAngle: 0, hold: false, dt: 1 });
  near(Math.abs(yaw), Math.PI);
});

test('W is always up the screen and D right', () => {
  const cam = C.createCamera(1.3, 'fixed');
  assert.deepEqual(C.moveDir(1, 0, cam.camYaw), { x: 0, z: 1 });
  assert.equal(C.moveDir(0, 1, cam.camYaw).x, -1);
});

test('the default view starts close behind the character and allows rotation', () => {
  const cam = C.createCamera(1);
  near(cam.camYaw, 1);
  near(cam.pitch, 0.32);
  near(cam.dist, 16);
  assert.ok(!cam.fixed);
  C.rotate(cam, 0.5); run(cam, me(), 1);
  near(cam.camYaw, 1.5);
});

test('zooming in and backing up to a pillar preserve the chosen angle', () => {
  const cam = C.createCamera(0), p = MAPS.emberpit.pillars[0];
  C.tilt(cam, 0.1);
  C.zoom(cam, -100);
  run(cam, me(), 2);
  near(cam.pitch, 0.42);
  run(cam, me(p.x, p.z + p.r + 1), 2);
  near(cam.pitch, 0.42);
  assert.ok(cam.boom < cam.dist);
});
