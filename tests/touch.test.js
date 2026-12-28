import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/js/touchlogic.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

// ---------- stick ----------
test('the stick does nothing inside its dead zone, then rises smoothly from zero to one', () => {
  const R = 60, dead = 0.2;
  assert.deepEqual(T.stickVector(0, 0, R, dead), { x: 0, y: 0, f: 0, s: 0, mag: 0 });
  assert.equal(T.stickVector(R * 0.19, 0, R, dead).mag, 0);           // just inside
  near(T.stickVector(R * 0.2, 0, R, dead).mag, 0);                    // the edge starts from zero, no jump
  near(T.stickVector(R * 0.6, 0, R, dead).mag, 0.5);                  // halfway through what is left
  near(T.stickVector(R, 0, R, dead).mag, 1);
  near(T.stickVector(R * 5, 0, R, dead).mag, 1);                      // past the ring still caps at 1
});

test('up on screen is forward and right is right, whatever the push length', () => {
  const up = T.stickVector(0, -60, 60), right = T.stickVector(60, 0, 60), back = T.stickVector(0, 60, 60);
  near(up.f, 1); near(up.s, 0); near(right.s, 1); near(right.f, 0); near(back.f, -1);
  const diag = T.stickVector(40, -40, 60);
  near(Math.hypot(diag.f, diag.s), diag.mag);
  assert.ok(diag.f > 0 && diag.s > 0);
  assert.ok(Math.hypot(diag.f, diag.s) <= 1 + 1e-9);                  // diagonals never run faster
});

test('the stick is safe with nonsense: NaN, no radius, a zero push', () => {
  assert.equal(T.stickVector(NaN, 5, 60).mag, 0);
  assert.equal(T.stickVector(5, 5, 0).mag, 0);
  assert.equal(T.stickVector(Infinity, 0, 60).mag, 0);
  assert.equal(Object.is(T.stickVector(0, 0).f, 0), true);            // never -0
});

test('the knob follows the thumb but stays inside the ring', () => {
  assert.deepEqual(T.knobOffset(30, 0, 60), { x: 30, y: 0 });
  const k = T.knobOffset(300, 400, 60);
  near(Math.hypot(k.x, k.y), 60); near(k.x / k.y, 0.75);
});

// ---------- camera drag and pinch ----------
test('dragging right turns the view left like the mouse, dragging down tilts', () => {
  const d = T.lookDelta(10, 10, 1);
  assert.ok(d.yaw < 0 && d.pitch > 0);
  near(T.lookDelta(10, 0, 2).yaw, 2 * T.lookDelta(10, 0, 1).yaw);     // sensitivity scales it
  assert.deepEqual(T.lookDelta(NaN, NaN), { yaw: -0, pitch: 0 });
});
test('fingers moving apart bring the camera in, together push it out', () => {
  assert.ok(T.pinchZoom(100, 140) < 0);
  assert.ok(T.pinchZoom(140, 100) > 0);
  assert.equal(T.pinchZoom(100, 100) + 0, 0);
});

// ---------- hit testing ----------
const pad = [{ id: 'jump', x: 100, y: 100, r: 30 }, { id: 'next', x: 170, y: 100, r: 30 }, { id: 'dash', x: 135, y: 180, r: 30, hw: 80 }];
test('a press lands on the button under it, forgiving by a few pixels, and misses in empty space', () => {
  assert.equal(T.hitButton(pad, 100, 100).id, 'jump');
  assert.equal(T.hitButton(pad, 100, 135).id, 'jump');                // 5 px outside the edge: slop
  assert.equal(T.hitButton(pad, 20, 100), null);                      // too far
  assert.equal(T.hitButton(pad, 400, 400), null);
  assert.equal(T.hitButton([], 1, 1), null);
  assert.equal(T.hitButton(undefined, 1, 1), null);
});
test('between two buttons the nearer edge wins', () => {
  assert.equal(T.hitButton(pad, 128, 100).id, 'jump');
  assert.equal(T.hitButton(pad, 142, 100).id, 'next');
});
test('a wide button is a pill: its ends count as well as its middle', () => {
  assert.equal(T.hitButton(pad, 60, 180).id, 'dash');                 // left end of the pill (centre 135, half width 80)
  assert.equal(T.hitButton(pad, 205, 180).id, 'dash');
  assert.equal(T.hitButton(pad, 40, 180), null);                      // beyond the end by more than the slop
});

test('button sizes never go under the 56 px thumb minimum', () => {
  for (const mode of ['auto', 'large', 'small', 'weird']) for (const vw of [320, 480, 600, 844, 1200]) assert.ok(T.buttonSize(mode, vw) >= 56, `${mode} ${vw}`);
  assert.ok(T.buttonSize('large') > T.buttonSize('auto') && T.buttonSize('auto') >= T.buttonSize('small'));
});
test('the spell grid takes a bounded share of the width and always has some columns', () => {
  for (const vw of [320, 568, 667, 844, 1180]) {
    const cols = T.gridCols(vw, 60, 6, 140);
    assert.ok(cols >= 3 && cols <= 6, `${vw}: ${cols}`);
  }
  assert.equal(T.gridCols(100, 60, 6, 140), 3);                       // squeezed: floor of 3
  assert.equal(T.gridCols(3000, 60, 6, 140), 6);
});
test('a cooldown ring fills in steps of five degrees, empty when ready', () => {
  assert.equal(T.ringDegrees(0, 10), 0);
  assert.equal(T.ringDegrees(-1, 10), 0);
  assert.equal(T.ringDegrees(5, 0), 0);
  assert.equal(T.ringDegrees(10, 10), 360);
  assert.equal(T.ringDegrees(99, 10), 360);
  assert.equal(T.ringDegrees(5, 10) % 5, 0);
});

// ---------- auto detect ----------
test('auto shows on a touchscreen or after a touch; large and small always; off never', () => {
  assert.equal(T.touchVisible({ mode: 'auto', coarse: false, seen: false }), false);
  assert.equal(T.touchVisible({ mode: 'auto', coarse: true }), true);
  assert.equal(T.touchVisible({ mode: 'auto', seen: true }), true);
  assert.equal(T.touchVisible({ mode: 'large' }), true);
  assert.equal(T.touchVisible({ mode: 'small' }), true);
  assert.equal(T.touchVisible({ mode: 'off', coarse: true, seen: true }), false);
  assert.equal(T.touchVisible(), false);
});
test('a touch turns the controls on and a mouse turns them off again', () => {
  let seen = false;
  seen = T.nextSeen(seen, 'touch'); assert.equal(seen, true);
  seen = T.nextSeen(seen, 'unknown'); assert.equal(seen, true);
  seen = T.nextSeen(seen, 'pen'); assert.equal(seen, true);
  seen = T.nextSeen(seen, 'mouse'); assert.equal(seen, false);
});
test('the turn-your-phone prompt shows only in portrait, with controls showing, until waved away', () => {
  assert.equal(T.needsTurn({ w: 390, h: 844, visible: true, dismissed: false }), true);
  assert.equal(T.needsTurn({ w: 844, h: 390, visible: true, dismissed: false }), false);
  assert.equal(T.needsTurn({ w: 390, h: 844, visible: false, dismissed: false }), false);
  assert.equal(T.needsTurn({ w: 390, h: 844, visible: true, dismissed: true }), false);
});

// ---------- haptics ----------
test('haptics buzz only when the setting is on, the browser can, and not in a storm', () => {
  const calls = []; let on = true, t = 1000;
  const h = T.createHaptics({ vibrate: p => calls.push(p), enabled: () => on, now: () => t });
  assert.equal(h.supported, true);
  assert.equal(h.pulse('dash'), true);
  assert.equal(h.pulse('tap'), false);                                // same instant: dropped
  t += 100; assert.equal(h.pulse('hurt'), true);
  on = false; t += 100; assert.equal(h.pulse('tap'), false);
  on = true; t += 100; assert.equal(h.pulse('nonsense'), false);
  assert.deepEqual(calls, [T.PATTERNS.dash, T.PATTERNS.hurt]);
  const none = T.createHaptics({ vibrate: null });
  assert.equal(none.supported, false); assert.equal(none.pulse('tap'), false);
  const broken = T.createHaptics({ vibrate: () => { throw new Error('blocked'); } });
  assert.equal(broken.pulse('tap'), false);
});

// ---------- finger tracking ----------
test('one finger has one job and a job has one finger', () => {
  const t = T.createTracker();
  assert.equal(t.claim(1, 'stick'), true);
  assert.equal(t.claim(2, 'stick'), false);                           // the stick is taken
  assert.equal(t.claim(1, 'look'), false);                            // finger 1 is busy
  assert.equal(t.claim(2, 'look'), true);
  assert.equal(t.roleOf(1), 'stick'); assert.equal(t.idOf('look'), 2); assert.equal(t.size, 2);
  assert.equal(t.release(1), 'stick');
  assert.equal(t.release(1), null);                                   // releasing twice is harmless
  assert.equal(t.claim(3, 'stick'), true);
  t.clear(); assert.equal(t.size, 0);
});

// ---------- controller with a fake pointer source ----------
function rig() {
  const log = [], R = 60;
  const buttons = [{ id: 'jump', x: 700, y: 300, r: 30 }, { id: 'dash', x: 760, y: 340, r: 30, hw: 60 }];
  const c = T.createController({
    buttons: () => buttons, radius: () => R, sens: () => 1,
    onMove: (f, s) => log.push(['move', Math.round(f * 100) / 100, Math.round(s * 100) / 100]),
    onStick: st => log.push(['stick', st ? 'on' : 'off']),
    onPress: id => log.push(['press', id]), onRelease: id => log.push(['release', id]),
    onLook: (yaw, pitch) => log.push(['look', Math.sign(yaw), Math.sign(pitch)]), onLookState: on => log.push(['looking', on]),
    onZoom: d => log.push(['zoom', Math.sign(d)]), onTap: (x, y) => log.push(['tap', x, y]),
  });
  const of = name => log.filter(e => e[0] === name);
  return { c, log, of };
}

test('run with one thumb while acting with the other: move and press at once', () => {
  const { c, log, of } = rig();
  assert.equal(c.down({ id: 1, x: 100, y: 300, t: 0, area: 'stick' }), true);
  c.move({ id: 1, x: 100, y: 240, t: 50 });                           // pushed up 60 px: full forward
  assert.deepEqual(of('move').at(-1), ['move', 1, 0]);
  assert.equal(c.down({ id: 2, x: 705, y: 305, t: 60, area: 'pad' }), true);
  assert.deepEqual(of('press'), [['press', 'jump']]);
  c.move({ id: 1, x: 160, y: 300, t: 80 });                           // swings right while jump is held
  assert.deepEqual(of('move').at(-1), ['move', 0, 1]);
  c.up({ id: 2, x: 705, y: 305, t: 90 });
  assert.deepEqual(of('release'), [['release', 'jump']]);
  assert.equal(c.owns(1), true);                                      // the stick finger is still the stick
  c.up({ id: 1, x: 160, y: 300, t: 200 });
  assert.deepEqual(of('move').at(-1), ['move', 0, 0]);                // letting go stops the run
  assert.equal(c.fingers, 0);
  assert.equal(of('tap').length, 0);                                  // a drag is not a tap
  void log;
});

test('a pad press that misses every button does nothing and takes no finger', () => {
  const { c, of } = rig();
  assert.equal(c.down({ id: 4, x: 10, y: 10, area: 'pad' }), false);
  assert.equal(of('press').length, 0); assert.equal(c.fingers, 0);
});
test('a second thumb in the stick zone is ignored and cannot steal or stop the first', () => {
  const { c, of } = rig();
  c.down({ id: 1, x: 100, y: 300, area: 'stick' });
  c.down({ id: 2, x: 140, y: 340, area: 'stick' });
  c.move({ id: 2, x: 300, y: 300 });
  assert.equal(of('move').length, 0);
  c.up({ id: 2, x: 300, y: 300, t: 10 });
  assert.equal(c.owns(1), true);
  assert.equal(of('tap').length, 0);
});
test('the same button held by two fingers presses once; different buttons press together', () => {
  const { c, of } = rig();
  c.down({ id: 1, x: 700, y: 300, area: 'pad' });
  assert.equal(c.down({ id: 2, x: 702, y: 302, area: 'pad' }), false);
  assert.equal(c.down({ id: 3, x: 760, y: 340, area: 'pad' }), true);
  assert.deepEqual(of('press'), [['press', 'jump'], ['press', 'dash']]);
});
test('a short still touch in the stick zone is a tap on the world; a long one is not', () => {
  const a = rig();
  a.c.down({ id: 1, x: 120, y: 300, t: 0, area: 'stick' }); a.c.up({ id: 1, x: 120, y: 300, t: 120 });
  assert.deepEqual(a.of('tap'), [['tap', 120, 300]]);
  const b = rig();
  b.c.down({ id: 1, x: 120, y: 300, t: 0, area: 'stick' }); b.c.up({ id: 1, x: 120, y: 300, t: 900 });
  assert.equal(b.of('tap').length, 0);
});
test('a tap on the open world targets; a drag turns the camera and does not', () => {
  const t = rig();
  t.c.down({ id: 1, x: 400, y: 100, t: 0, area: 'canvas' }); t.c.move({ id: 1, x: 403, y: 101, t: 20 }); t.c.up({ id: 1, x: 403, y: 101, t: 90 });
  assert.deepEqual(t.of('tap'), [['tap', 403, 101]]); assert.equal(t.of('look').length, 0);
  const d = rig();
  d.c.down({ id: 1, x: 400, y: 100, t: 0, area: 'canvas' });
  d.c.move({ id: 1, x: 420, y: 110, t: 30 }); d.c.move({ id: 1, x: 440, y: 120, t: 60 });
  d.c.up({ id: 1, x: 440, y: 120, t: 90 });
  assert.deepEqual(d.of('looking'), [['looking', true], ['looking', false]]);
  assert.ok(d.of('look').length >= 1 && d.of('look').every(e => e[1] === -1 && e[2] === 1));
  assert.equal(d.of('tap').length, 0);
});
test('a cancelled touch never taps, and stops what it was doing', () => {
  const { c, of } = rig();
  c.down({ id: 1, x: 120, y: 300, t: 0, area: 'stick' }); c.move({ id: 1, x: 120, y: 240, t: 10 });
  c.cancel({ id: 1, x: 120, y: 240, t: 20 });
  assert.deepEqual(of('move').at(-1), ['move', 0, 0]); assert.equal(of('tap').length, 0); assert.equal(c.fingers, 0);
});
test('two fingers in the world pinch to zoom, and neither then turns the view or taps', () => {
  const { c, of } = rig();
  c.down({ id: 1, x: 300, y: 100, t: 0, area: 'canvas' });
  c.down({ id: 2, x: 400, y: 100, t: 5, area: 'canvas' });
  c.move({ id: 2, x: 460, y: 100, t: 20 });                           // apart: closer
  c.move({ id: 1, x: 300, y: 100, t: 25 });
  c.move({ id: 2, x: 380, y: 100, t: 40 });                           // together: farther
  assert.deepEqual(of('zoom').map(e => e[1] || 0), [-1, 0, 1]);
  c.up({ id: 2, x: 380, y: 100, t: 60 });
  c.move({ id: 1, x: 340, y: 160, t: 70 });                           // the leftover finger is quiet
  c.up({ id: 1, x: 340, y: 160, t: 80 });
  assert.equal(of('look').length, 0); assert.equal(of('tap').length, 0); assert.equal(c.fingers, 0);
});
test('a stick and a camera drag and a button, three fingers, all at once', () => {
  const { c, of } = rig();
  c.down({ id: 1, x: 100, y: 300, area: 'stick' });
  c.down({ id: 2, x: 500, y: 100, t: 0, area: 'canvas' });
  c.down({ id: 3, x: 700, y: 300, area: 'pad' });
  c.move({ id: 1, x: 100, y: 250 }); c.move({ id: 2, x: 530, y: 100 });
  assert.equal(c.fingers, 3);
  assert.ok(of('move').length >= 1 && of('look').length >= 1 && of('press').length === 1);
});
test('releaseAll lets go of every finger, stops the run and the look', () => {
  const { c, of } = rig();
  c.down({ id: 1, x: 100, y: 300, area: 'stick' }); c.move({ id: 1, x: 100, y: 240 });
  c.down({ id: 2, x: 500, y: 100, area: 'canvas' }); c.move({ id: 2, x: 540, y: 100 });
  c.down({ id: 3, x: 700, y: 300, area: 'pad' });
  c.releaseAll();
  assert.equal(c.fingers, 0);
  assert.deepEqual(of('move').at(-1), ['move', 0, 0]);
  assert.deepEqual(of('release'), [['release', 'jump']]);
  assert.deepEqual(of('looking').at(-1), ['looking', false]);
  assert.equal(c.move({ id: 1, x: 5, y: 5 }), false);                 // stale events are ignored
});
test('bad coordinates and unknown areas are ignored', () => {
  const { c } = rig();
  assert.equal(c.down({ id: 1, x: NaN, y: 1, area: 'stick' }), false);
  assert.equal(c.down({ id: 1, x: 1, y: 1, area: 'nowhere' }), false);
  assert.equal(c.fingers, 0);
});
