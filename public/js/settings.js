// The game's own settings, in one small place. Everything goes through get/set/onChange so that, when the hub's
// settings engine (ptp.settings) is ready, only `backend` below has to change: nothing else reads localStorage for these.
// Keys keep the game's existing scheme: 'emberpit-<name>'. No DOM, so it runs in tests.

export const KEYS = { volume: 'emberpit-volume', touch: 'emberpit-touch', haptics: 'emberpit-haptics' };
export const TOUCH_MODES = ['auto', 'large', 'small', 'off'];
export const HAPTIC_MODES = ['on', 'off'];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Each setting: how to read a stored string (or null) into a valid value, and how to write one back as a string.
const SPEC = {
  // Master volume, 0 to 1. Mute stays its own switch (audio.js 'emberpit-muted').
  volume: { parse: s => { const n = s === null || s === '' ? NaN : Number(s); return Number.isFinite(n) ? Math.round(clamp(n, 0, 1) * 100) / 100 : null; }, show: v => String(v) },
  touch: { parse: s => TOUCH_MODES.includes(s) ? s : null, show: v => v },
  haptics: { parse: s => HAPTIC_MODES.includes(s) ? s : null, show: v => v },
};

// Defaults. Someone who asks their phone for reduced motion starts with haptics off.
export const defaultsFor = ({ reducedMotion = false } = {}) => ({ volume: 1, touch: 'auto', haptics: reducedMotion ? 'off' : 'on' });

// The default backend is the browser's localStorage (absent or blocked: nothing is saved, values still work in memory).
export function localBackend(storage = globalThis.localStorage) {
  return {
    get(key) { try { return storage?.getItem(key) ?? null; } catch { return null; } },
    set(key, value) { try { storage?.setItem(key, value); } catch { /* not saved */ } },
  };
}

export function createSettings({ backend = localBackend(), defaults = defaultsFor() } = {}) {
  const listeners = new Set();
  const read = name => SPEC[name].parse(backend.get(KEYS[name])) ?? defaults[name];
  const cache = Object.fromEntries(Object.keys(SPEC).map(n => [n, read(n)]));
  const fire = (name, value) => { for (const f of listeners) { try { f(name, value); } catch { /* one listener must not stop the rest */ } } };
  return {
    get: name => cache[name],
    all: () => ({ ...cache }),
    // Returns the value that was kept (invalid input is ignored).
    set(name, value) {
      const spec = SPEC[name];
      if (!spec) return undefined;
      const next = spec.parse(spec.show(value));
      if (next === null) return cache[name];
      backend.set(KEYS[name], spec.show(next));
      if (next !== cache[name]) { cache[name] = next; fire(name, next); }
      return next;
    },
    // Something else wrote to storage (the menu's option rows do): read it again and tell listeners what changed.
    refresh() {
      for (const name of Object.keys(SPEC)) {
        const next = read(name);
        if (next !== cache[name]) { cache[name] = next; fire(name, next); }
      }
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

const reduced = (() => { try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();
export const settings = createSettings({ defaults: defaultsFor({ reducedMotion: reduced }) });
