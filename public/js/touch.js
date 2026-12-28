// On-screen controls for phones and tablets. It builds a floating stick, a pad of action buttons and a camera drag area,
// and turns them into the same actions the keyboard and mouse use (main.js passes those in as `hooks`).
// The spell buttons are the HUD's own action bar, made big; this file only makes them answer a finger at once.
// The maths and the "which finger does what" rules live in touchlogic.js (tested without a browser).
import { createController, createHaptics, buttonSize, gridCols, touchVisible, nextSeen, needsTurn, MIN_TARGET } from './touchlogic.js';

// The pad, top to bottom. Dash is the wide one at the thumb's rest.
const PAD = [
  { id: 'focus', label: 'Focus', hint: 'mark a second enemy' },
  { id: 'kick', label: 'Kick', hint: 'interrupt your focus' },
  { id: 'jump', label: 'Jump' },
  { id: 'next', label: 'Target', hint: 'next enemy' },
  { id: 'dash', label: 'Dash', wide: true },
];

// hooks: { move(f, s), look(yaw, pitch), looking(on), zoom(d), tap(x, y), act(id), sens(), status(), release() }
export function createTouch({ canvas, settings, hooks, doc = document, win = window }) {
  const root = doc.documentElement, body = doc.body;
  const coarse = () => { try { return !!win.matchMedia?.('(pointer: coarse)').matches; } catch { return false; } };
  const haptics = createHaptics({ vibrate: typeof navigator !== 'undefined' && navigator.vibrate ? n => navigator.vibrate(n) : null, enabled: () => settings.get('haptics') === 'on' });
  let seen = false, visible = false, size = 60, dismissedTurn = false;

  // ---------- DOM ----------
  const el = (tag, cls, html) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const layer = el('div', 'tc'), zone = el('div', 'tc-zone'), stickEl = el('div', 'tc-stick', '<i class="tc-knob"></i>'), idle = el('div', 'tc-idle');
  const pad = el('div', 'tc-pad');
  layer.id = 'touch';
  layer.setAttribute('aria-hidden', 'true');
  const buttons = {};
  for (const b of PAD) {
    const e = el('div', 'tc-b tc-' + b.id + (b.wide ? ' wide' : ''), `<span>${b.label}</span>` + (b.id === 'dash' ? '<em></em>' : ''));
    e.dataset.id = b.id;
    buttons[b.id] = e;
    pad.appendChild(e);
  }
  layer.append(zone, idle, stickEl, pad);
  body.appendChild(layer);
  const turn = el('div', 'tc-turn', '<p>Turn your phone sideways for the best view</p><button type="button">Play anyway</button>');
  turn.hidden = true;
  body.appendChild(turn);
  turn.querySelector('button').onclick = () => { dismissedTurn = true; layout(); };
  const knob = stickEl.firstElementChild;

  // ---------- the controller ----------
  const ctl = createController({
    buttons: () => PAD.map(b => {
      const r = buttons[b.id].getBoundingClientRect();
      return { id: b.id, x: r.left + r.width / 2, y: r.top + r.height / 2, r: Math.min(r.width, r.height) / 2, hw: r.width / 2 };
    }),
    radius: () => size * 0.95,
    sens: () => hooks.sens?.() ?? 1,
    onMove: (f, s) => hooks.move(f, s),
    onStick: st => {
      if (!st) { stickEl.classList.remove('on'); idle.classList.remove('off'); return; }
      stickEl.classList.add('on'); idle.classList.add('off');
      stickEl.style.transform = `translate(${st.ox}px,${st.oy}px)`;
      knob.style.transform = `translate(${st.kx}px,${st.ky}px)`;
    },
    onPress: id => {
      buttons[id].classList.add('down');
      haptics.pulse(id === 'dash' ? 'dash' : id === 'jump' ? 'jump' : id === 'kick' ? 'kick' : 'tap');
      hooks.act(id);
    },
    onRelease: id => buttons[id].classList.remove('down'),
    onLook: (yaw, pitch) => hooks.look(yaw, pitch),
    onLookState: on => hooks.looking(on),
    onZoom: d => hooks.zoom(d),
    onTap: (x, y) => { haptics.pulse('tap'); hooks.tap(x, y); },
  });

  const pt = (e, area) => ({ id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, area });
  const grab = (target, area) => target.addEventListener('pointerdown', e => {
    if (!visible) return;
    if (ctl.down(pt(e, area))) { e.preventDefault(); try { target.setPointerCapture?.(e.pointerId); } catch { /* fine */ } }
  });
  grab(zone, 'stick'); grab(pad, 'pad');
  // Only fingers and pens look around on the canvas; the mouse keeps its own handlers in main.js.
  canvas.addEventListener('pointerdown', e => {
    if (!visible || e.pointerType === 'mouse') return;
    if (ctl.down(pt(e, 'canvas'))) e.preventDefault();
  });
  win.addEventListener('pointermove', e => { if (ctl.owns(e.pointerId)) { ctl.move(pt(e)); e.preventDefault(); } }, { passive: false });
  win.addEventListener('pointerup', e => { if (ctl.owns(e.pointerId)) ctl.up(pt(e)); });
  win.addEventListener('pointercancel', e => { if (ctl.owns(e.pointerId)) ctl.cancel(pt(e)); });

  // The spell buttons: act on touch-down, not on the click that follows a lift (a second finger can swallow that click).
  const bar = doc.getElementById('actions');
  const spent = new WeakMap();
  bar.addEventListener('pointerdown', e => {
    if (!visible || e.pointerType === 'mouse') return;
    const icon = e.target.closest?.('.icon');
    if (!icon || typeof icon.onclick !== 'function') return;
    e.preventDefault();
    spent.set(icon, e.timeStamp);
    haptics.pulse('press');
    icon.onclick(e);
  }, true);
  // That click, when it comes, must not cast twice; and a long press must not open the key-binding editor.
  bar.addEventListener('click', e => {
    const icon = e.target.closest?.('.icon');
    if (visible && icon && spent.has(icon) && e.timeStamp - spent.get(icon) < 900) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  bar.addEventListener('contextmenu', e => { if (visible) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  // ---------- show, hide, size ----------
  function layout() {
    const mode = settings.get('touch');
    visible = touchVisible({ mode, coarse: coarse(), seen });
    const vw = win.innerWidth || 800, vh = win.innerHeight || 400;
    size = buttonSize(mode, Math.min(vw, vh) < 450 ? Math.max(vw, vh) : vw);
    // Narrow or short screens get smaller-but-never-under-56 buttons.
    if (mode === 'auto' && Math.min(vw, vh) < 400) size = MIN_TARGET;
    const gap = 6, padW = size * 2 + gap + 20;
    root.style.setProperty('--tsize', size + 'px');
    root.style.setProperty('--tcols', String(gridCols(vw, size, gap, padW)));
    body.classList.toggle('touch', visible);
    body.classList.toggle('touch-large', visible && mode === 'large');
    turn.hidden = !needsTurn({ w: vw, h: vh, visible, dismissed: dismissedTurn }) || !body.classList.contains('in-match');
    if (!visible) ctl.releaseAll();
  }
  const watch = (fn) => { try { fn(); } catch { /* old browser */ } };
  settings.onChange(layout);
  win.addEventListener('resize', layout);
  win.addEventListener('orientationchange', layout);
  // A touch turns the controls on (in auto); a real mouse turns them off again unless the device is a touchscreen.
  win.addEventListener('pointerdown', e => { const next = nextSeen(seen, e.pointerType); if (next !== seen) { seen = next; layout(); } }, true);
  watch(() => win.matchMedia('(pointer: coarse)').addEventListener?.('change', layout));
  // Turn-prompt appears when a match starts or ends.
  new MutationObserver(layout).observe(body, { attributes: true, attributeFilter: ['class'] });
  layout();

  // ---------- page behaviour ----------
  // No scrolling, rubber-banding or pinch-zoom of the page while playing (the menu and results still scroll).
  doc.addEventListener('touchmove', e => {
    if (!visible || !body.classList.contains('in-match')) return;
    if (e.target.closest?.('#results, #menu, #tip')) return;
    e.preventDefault();
  }, { passive: false });
  doc.addEventListener('contextmenu', e => { if (visible && body.classList.contains('in-match')) e.preventDefault(); });

  // ---------- per-frame feedback ----------
  let lastDash = '', lastClass = '';
  return {
    haptic: kind => haptics.pulse(kind),
    hapticsSupported: haptics.supported,
    refresh: layout,
    visible: () => visible,
    releaseAll: () => ctl.releaseAll(),
    // status: { charges, max, recharge, cooldown, focus }
    update() {
      if (!visible) return;
      const s = hooks.status?.();
      if (!s) return;
      const deg = s.charges >= s.max || !(s.cooldown > 0) ? 360 : Math.round(Math.max(0, Math.min(1, 1 - s.recharge / s.cooldown)) * 72) * 5;
      const label = `${s.charges}`;
      const key = deg + ':' + label;
      if (key !== lastDash) {
        lastDash = key;
        buttons.dash.style.setProperty('--ring', deg + 'deg');
        buttons.dash.classList.toggle('ready', s.charges > 0);
        buttons.dash.lastElementChild.textContent = label;
      }
      const cls = s.focus ? '1' : '0';
      if (cls !== lastClass) {
        lastClass = cls;
        buttons.focus.classList.toggle('on', !!s.focus);
        buttons.kick.classList.toggle('dim', !s.focus);
      }
    },
  };
}
