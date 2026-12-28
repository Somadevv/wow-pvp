// Touch controls without a DOM: stick maths, hit testing, which finger does what, when to show the controls.
// touch.js turns real pointer events into the plain events used here; tests feed it fake ones.

export const MIN_TARGET = 56;          // CSS px: the smallest thing a thumb is asked to hit
export const STICK = { radius: 58, dead: 0.2 };
export const TAP_MOVE = 10, TAP_MS = 350;
export const LOOK_SLOP = 6;            // px of travel before a drag turns the camera (a tap stays a tap)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const finite = v => Number.isFinite(v) ? v : 0;

// ---------- stick ----------
// A thumb moved (dx, dy) screen pixels from where it first landed. `f` is forward (screen up), `s` is right.
// Inside the dead zone nothing moves; outside it the push is rescaled so it starts from zero, and caps at 1.
export function stickVector(dx, dy, radius = STICK.radius, dead = STICK.dead) {
  dx = finite(dx); dy = finite(dy);
  const len = Math.hypot(dx, dy);
  if (!(radius > 0) || len === 0) return { x: 0, y: 0, f: 0, s: 0, mag: 0 };
  const raw = Math.min(1, len / radius);
  if (raw < dead) return { x: 0, y: 0, f: 0, s: 0, mag: 0 };
  const mag = (raw - dead) / (1 - dead), ux = dx / len, uy = dy / len;
  return { x: ux * mag, y: uy * mag, f: 0 - uy * mag, s: ux * mag, mag };
}
// Where to draw the knob: the thumb's offset, held inside the ring.
export function knobOffset(dx, dy, radius = STICK.radius) {
  dx = finite(dx); dy = finite(dy);
  const len = Math.hypot(dx, dy);
  return len > radius ? { x: dx / len * radius, y: dy / len * radius } : { x: dx, y: dy };
}

// ---------- camera drag and pinch ----------
// Same feel as the mouse: a drag to the right turns the view left, a drag down tilts it.
export const lookDelta = (dx, dy, sens = 1) => ({ yaw: -finite(dx) * 0.006 * sens, pitch: finite(dy) * 0.0045 * sens });
// Fingers moving apart bring the camera in.
export const pinchZoom = (before, after) => -(finite(after) - finite(before)) * 0.04;

// ---------- buttons ----------
// buttons: [{ id, x, y, r, hw? }] circles (centre and radius) in screen px; with `hw` (half width, bigger than r) a pill
// that long. A thumb lands a little off, so a press counts within `slop` of the shape; where shapes compete the nearest
// edge wins. Returns the button or null.
export function hitButton(buttons, x, y, slop = 10) {
  let best = null, bestGap = Infinity;
  for (const b of buttons ?? []) {
    const reach = b.hw > b.r ? b.hw - b.r : 0, cx = clamp(x, b.x - reach, b.x + reach);
    const gap = Math.hypot(x - cx, y - b.y) - b.r;
    if (gap <= slop && gap < bestGap) { best = b; bestGap = gap; }
  }
  return best;
}
export const isTap = ({ moved, ms }) => moved <= TAP_MOVE && ms <= TAP_MS;

// Button size for a setting and screen width: never under MIN_TARGET.
export function buttonSize(mode, vw = 800) {
  const base = mode === 'large' ? 72 : mode === 'small' ? 56 : vw < 600 ? 56 : 62;
  return Math.max(MIN_TARGET, base);
}
// Columns for the spell grid so it takes at most `share` of the width beside a pad `padW` wide.
export function gridCols(vw, size, gap = 6, padW = 0, share = 0.6, min = 3, max = 6) {
  const room = vw * share - padW;
  return clamp(Math.floor((room + gap) / (size + gap)), min, max);
}
// Ring fill for a cooldown: 0 ready ... 1 just used, in steps of 5 degrees so the DOM is not touched needlessly.
export function ringDegrees(left, total) {
  if (!(left > 0) || !(total > 0)) return 0;
  return Math.round(Math.min(1, left / total) * 72) * 5;
}

// ---------- when to show ----------
// 'off' never; 'large' and 'small' were chosen on purpose, so they show; 'auto' shows on a coarse pointer (a phone or
// tablet) or once a touch has been seen, until a mouse is used.
export function touchVisible({ mode = 'auto', coarse = false, seen = false } = {}) {
  if (mode === 'off') return false;
  if (mode === 'large' || mode === 'small') return true;
  return !!(coarse || seen);
}
// What the last pointer was: touch turns it on, a mouse turns it off (unless the device is coarse anyway).
export const nextSeen = (seen, pointerType) => pointerType === 'touch' || pointerType === 'pen' ? true : pointerType === 'mouse' ? false : seen;
// Ask for a turned phone in portrait, once the controls are showing and the player has not waved it away.
export const needsTurn = ({ w, h, visible, dismissed }) => !!visible && !dismissed && h > w;

// ---------- haptics ----------
export const PATTERNS = { tap: 8, jump: 6, dash: 14, press: 8, hurt: [24, 30, 24], dodge: [10, 20, 16], kick: 18, down: [60, 40, 60] };
// vibrate: navigator.vibrate or null. enabled(): the setting. Quick repeats are dropped so a tap storm is not a buzz.
export function createHaptics({ vibrate = null, enabled = () => true, now = () => Date.now(), gap = 30 } = {}) {
  let last = -Infinity;
  return {
    supported: typeof vibrate === 'function',
    pulse(kind) {
      const pattern = PATTERNS[kind];
      if (typeof vibrate !== 'function' || !pattern || !enabled()) return false;
      const t = now();
      if (t - last < gap) return false;
      last = t;
      try { vibrate(pattern); } catch { return false; }
      return true;
    },
  };
}

// ---------- who is touching what ----------
// One finger has one job at a time, and a job has one finger.
export function createTracker() {
  const byId = new Map(), byRole = new Map();
  return {
    claim(id, role) {
      if (byId.has(id) || byRole.has(role)) return false;
      byId.set(id, role); byRole.set(role, id);
      return true;
    },
    roleOf: id => byId.get(id) ?? null,
    idOf: role => byRole.get(role) ?? null,
    release(id) {
      const role = byId.get(id);
      if (role === undefined) return null;
      byId.delete(id); byRole.delete(role);
      return role;
    },
    ids: () => [...byId.keys()],
    clear() { byId.clear(); byRole.clear(); },
    get size() { return byId.size; },
  };
}

// ---------- the controller ----------
// Events are { id, x, y, t } (a pointer id, screen position and a timestamp in ms). `area` on a down says where it landed:
//   'stick'  the left zone: becomes the floating stick (a short still touch there counts as a tap on the world)
//   'pad'    the action buttons: hit-tested against hooks.buttons()
//   'canvas' the open world: one finger turns the camera, a tap picks a target, two fingers pinch to zoom
// hooks: buttons() onMove(f, s) onStick(state|null) onPress(id) onRelease(id) onLook(yaw, pitch) onLookState(on)
//        onZoom(d) onTap(x, y) sens()  (all optional but buttons)
export function createController(hooks = {}) {
  const tracker = createTracker();
  let stick = null, look = null, pinch = null;
  const call = (name, ...args) => hooks[name]?.(...args);
  const radius = () => hooks.radius?.() ?? STICK.radius;

  const endLook = () => { if (look?.active) call('onLookState', false); look = null; };
  const endStick = () => { stick = null; call('onMove', 0, 0); call('onStick', null); };

  function down({ id, x, y, t = 0, area }) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || tracker.roleOf(id) !== null) return false;
    if (area === 'stick') {
      if (!tracker.claim(id, 'stick')) { tracker.claim(id, 'spent:' + id); return true; } // a second thumb there is ignored
      stick = { id, ox: x, oy: y, t0: t, moved: 0 };
      call('onStick', { ox: x, oy: y, dx: 0, dy: 0, ...knobOffsetState(0, 0), active: true });
      return true;
    }
    if (area === 'pad') {
      const hit = hitButton(call('buttons'), x, y);
      if (!hit || !tracker.claim(id, 'btn:' + hit.id)) return false;
      call('onPress', hit.id);
      return true;
    }
    if (area === 'canvas') {
      if (!look && tracker.claim(id, 'look')) { look = { id, lx: x, ly: y, sx: x, sy: y, t0: t, moved: 0, active: false, pts: { [id]: { x, y } } }; return true; }
      if (look && !pinch && tracker.claim(id, 'pinch')) {
        // Second finger in the world: pinch with the first one; the first no longer turns the view or taps.
        if (look.active) call('onLookState', false);
        pinch = { a: look.id, b: id, pts: { [look.id]: { x: look.lx, y: look.ly }, [id]: { x, y } } };
        pinch.d = dist(pinch);
        return true;
      }
      tracker.claim(id, 'spent:' + id);
      return true;
    }
    return false;
  }
  const dist = p => Math.hypot(p.pts[p.a].x - p.pts[p.b].x, p.pts[p.a].y - p.pts[p.b].y);
  const knobOffsetState = (dx, dy) => { const k = knobOffset(dx, dy, radius()); return { kx: k.x, ky: k.y }; };

  function move({ id, x, y }) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const role = tracker.roleOf(id);
    if (role === null) return false;
    if (role === 'stick' && stick) {
      const dx = x - stick.ox, dy = y - stick.oy;
      stick.moved = Math.max(stick.moved, Math.hypot(dx, dy));
      const v = stickVector(dx, dy, radius());
      call('onMove', v.f, v.s);
      call('onStick', { ox: stick.ox, oy: stick.oy, dx, dy, ...knobOffsetState(dx, dy), active: true });
    } else if (pinch && (id === pinch.a || id === pinch.b)) {
      pinch.pts[id] = { x, y };
      const d = dist(pinch);
      call('onZoom', pinchZoom(pinch.d, d));
      pinch.d = d;
    } else if (role === 'look' && look && !pinch) {
      const dx = x - look.lx, dy = y - look.ly;
      look.lx = x; look.ly = y;
      look.moved += Math.abs(dx) + Math.abs(dy);
      if (look.moved < LOOK_SLOP) return true;
      if (!look.active) { look.active = true; call('onLookState', true); }
      const d = lookDelta(dx, dy, hooks.sens?.() ?? 1);
      call('onLook', d.yaw, d.pitch);
    }
    return true;
  }

  function end({ id, x, y, t = 0 }, cancelled) {
    const role = tracker.release(id);
    if (role === null) return false;
    if (role === 'stick') {
      const tap = !cancelled && stick && isTap({ moved: stick.moved, ms: t - stick.t0 });
      endStick();
      if (tap) call('onTap', x, y);
    } else if (role.startsWith('btn:')) {
      call('onRelease', role.slice(4));
    } else if (pinch && (id === pinch.a || id === pinch.b)) {
      // The other finger is left over: ignore it until it lifts, so it does not jump the camera or tap.
      const other = id === pinch.a ? pinch.b : pinch.a;
      pinch = null; look = null;
      tracker.release(other); tracker.claim(other, 'spent:' + other);
    } else if (role === 'look' && look) {
      const tap = !cancelled && !look.active && isTap({ moved: look.moved, ms: t - look.t0 }) && Math.hypot(x - look.sx, y - look.sy) <= TAP_MOVE;
      endLook();
      if (tap) call('onTap', x, y);
    }
    return true;
  }

  return {
    down, move,
    up: e => end(e, false),
    cancel: e => end(e, true),
    // The page lost focus or the match ended: let go of everything.
    releaseAll() {
      const wasStick = stick !== null;
      for (const id of tracker.ids()) {
        const role = tracker.release(id);
        if (role?.startsWith('btn:')) call('onRelease', role.slice(4));
      }
      endLook(); pinch = null;
      if (wasStick) endStick();
    },
    owns: id => tracker.roleOf(id) !== null,
    roleOf: id => tracker.roleOf(id),
    get fingers() { return tracker.size; },
  };
}
