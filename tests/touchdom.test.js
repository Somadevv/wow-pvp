// Smoke test of touch.js against a hand-made, very small fake page (jsdom is not installed): it builds, shows or hides itself by
// setting, and turns fake pointer events into the right calls. A real phone is still the only proof of how it looks and feels.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSettings } from '../public/js/settings.js';

class El {
  constructor() { this.props = {}; this.style = { setProperty: (k, v) => { this.props[k] = v; } }; this.cls = new Set(); this.dataset = {}; this.listeners = {}; this.kids = []; this.hidden = false; this.textContent = ''; this.rect = { left: 0, top: 0, width: 60, height: 60 };
    this.classList = { add: c => this.cls.add(c), remove: c => this.cls.delete(c), contains: c => this.cls.has(c), toggle: (c, on) => { (on ?? !this.cls.has(c)) ? this.cls.add(c) : this.cls.delete(c); return this.cls.has(c); } }; }
  set className(v) { this.cls = new Set(v.split(/\s+/).filter(Boolean)); } get className() { return [...this.cls].join(' '); }
  addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }
  fire(t, e) { for (const f of this.listeners[t] ?? []) f({ preventDefault() {}, stopImmediatePropagation() {}, target: this, ...e }); }
  append(...c) { this.kids.push(...c); } appendChild(c) { this.kids.push(c); return c; }
  setAttribute() {} setPointerCapture() {} getBoundingClientRect() { return this.rect; } closest() { return null; }
  get firstElementChild() { return this._c ??= new El(); } get lastElementChild() { return this.firstElementChild; } querySelector() { return this.firstElementChild; }
}
function page({ width = 844, height = 390, coarse = true } = {}) {
  const doc = new El(), actions = new El(), body = new El();
  doc.documentElement = new El(); doc.body = body;
  doc.createElement = () => new El();
  doc.getElementById = id => id === 'actions' ? actions : null;
  const win = new El();
  win.innerWidth = width; win.innerHeight = height;
  win.matchMedia = () => ({ matches: coarse, addEventListener() {} });
  globalThis.MutationObserver = class { observe() {} };
  return { doc, win, actions, body, canvas: new El() };
}
const make = async (opts, saved = {}) => {
  const { createTouch } = await import('../public/js/touch.js');
  const p = page(opts), calls = [];
  const settings = createSettings({ backend: { get: k => saved[k] ?? null, set: (k, v) => { saved[k] = v; } }, defaults: { volume: 1, touch: 'auto', haptics: 'off' } });
  const hooks = { move: (f, s) => calls.push(['move', f, s]), look: () => calls.push(['look']), looking: on => calls.push(['looking', on]), zoom: () => calls.push(['zoom']),
    tap: (x, y) => calls.push(['tap', x, y]), act: id => calls.push(['act', id]), sens: () => 1, status: () => ({ charges: 1, max: 2, recharge: 2, cooldown: 4, focus: false }) };
  const t = createTouch({ canvas: p.canvas, settings, hooks, doc: p.doc, win: p.win });
  const layer = p.body.kids[0], [zone, , , pad] = layer.kids;
  pad.kids.forEach((b, i) => { b.rect = { left: 700 + (i % 2) * 66, top: 100 + Math.floor(i / 2) * 66, width: 60, height: 60 }; });
  return { ...p, t, calls, zone, pad, settings, saved, layer };
};
const ev = (id, x, y, extra = {}) => ({ pointerId: id, clientX: x, clientY: y, timeStamp: 0, pointerType: 'touch', ...extra });

test('on a touchscreen it shows itself, sets the size variables and never builds a button under 56 px', async () => {
  const m = await make({ coarse: true });
  assert.equal(m.t.visible(), true);
  assert.ok(m.body.cls.has('touch'));
  assert.ok(parseInt(m.doc.documentElement.props['--tsize'], 10) >= 56);
  assert.ok(Number(m.doc.documentElement.props['--tcols']) >= 3);
});
test('on a desktop (no touch yet) it stays hidden, until a touch is seen; off never shows', async () => {
  const m = await make({ coarse: false });
  assert.equal(m.t.visible(), false);
  m.win.fire('pointerdown', ev(1, 5, 5, { pointerType: 'touch' }));
  assert.equal(m.t.visible(), true);
  m.win.fire('pointerdown', ev(2, 5, 5, { pointerType: 'mouse' }));
  assert.equal(m.t.visible(), false);
  const off = await make({ coarse: true }, { 'emberpit-touch': 'off' });
  assert.equal(off.t.visible(), false);
});
test('changing the setting shows or hides it live, and large makes bigger buttons than small', async () => {
  const m = await make({ coarse: false });
  m.settings.set('touch', 'large'); assert.equal(m.t.visible(), true);
  const big = parseInt(m.doc.documentElement.props['--tsize'], 10);
  m.settings.set('touch', 'small');
  assert.ok(big > parseInt(m.doc.documentElement.props['--tsize'], 10));
  m.settings.set('touch', 'off'); assert.equal(m.t.visible(), false);
});
test('the stick moves the character, the pad acts, the arena taps: with two thumbs at once', async () => {
  const m = await make({ coarse: true });
  m.zone.fire('pointerdown', ev(1, 100, 300));
  m.win.fire('pointermove', ev(1, 100, 230));
  assert.ok(m.calls.some(c => c[0] === 'move' && c[1] > 0.9));
  m.pad.fire('pointerdown', ev(2, 730, 130));                      // the first pad button (Focus) is at 700..760 x 100..160
  assert.deepEqual(m.calls.find(c => c[0] === 'act'), ['act', 'focus']);
  m.win.fire('pointerup', ev(2, 730, 130));
  m.win.fire('pointerup', ev(1, 100, 230, { timeStamp: 2000 }));
  assert.deepEqual(m.calls.at(-1), ['move', 0, 0]);
  m.canvas.fire('pointerdown', ev(3, 400, 120));
  m.win.fire('pointerup', ev(3, 400, 120, { timeStamp: 100 }));
  assert.deepEqual(m.calls.at(-1), ['tap', 400, 120]);
});
test('the mouse never drives the touch layer, and nothing happens while hidden', async () => {
  const m = await make({ coarse: true });
  m.canvas.fire('pointerdown', ev(9, 400, 120, { pointerType: 'mouse' }));
  m.win.fire('pointerup', ev(9, 400, 120, { pointerType: 'mouse', timeStamp: 50 }));
  assert.equal(m.calls.length, 0);
  m.settings.set('touch', 'off');
  m.zone.fire('pointerdown', ev(1, 100, 300)); m.win.fire('pointermove', ev(1, 100, 200));
  assert.equal(m.calls.length, 0);
});
test('a spell button casts on touch-down and its later click is swallowed', async () => {
  const m = await make({ coarse: true });
  let casts = 0;
  const icon = new El(); icon.onclick = () => casts++;
  const target = { closest: () => icon };
  m.actions.fire('pointerdown', ev(5, 10, 10, { target, timeStamp: 100 }));
  assert.equal(casts, 1);
  let swallowed = false;
  m.actions.fire('click', { target, timeStamp: 300, stopImmediatePropagation() { swallowed = true; } });
  assert.equal(swallowed, true);
  swallowed = false;
  m.actions.fire('click', { target, timeStamp: 5000, stopImmediatePropagation() { swallowed = true; } });
  assert.equal(swallowed, false);                                   // a later, separate click is left alone
  m.actions.fire('pointerdown', ev(6, 10, 10, { target, timeStamp: 6000, pointerType: 'mouse' }));
  assert.equal(casts, 1);                                           // the mouse keeps its own click handler
});
test('the per-frame update and haptics run without a hitch', async () => {
  const m = await make({ coarse: true });
  m.t.update(); m.t.update();
  assert.equal(m.t.haptic('tap'), false);                           // haptics default off here, and no vibrate in node
  m.t.releaseAll();
});
