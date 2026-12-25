// Hover-and-press key binding. No DOM, so it runs in tests.
import { defaultKeys } from './controls.js';

// Keys the game uses before it ever looks at the action bar.
const RESERVED = new Set(['w', 'a', 'd', 'x', ' ', 'tab', 'enter', 'escape', '=', 'numlock', '[', ']', 'arrowup', 'arrowleft', 'arrowright']);
const store = cls => 'emberpit-keys2-' + cls;

// `slot` is the hovered button (null for none). Returns new keys, {exit}, {error} or nothing to do.
export function bindPress(keys, slot, key) {
  const base = key.replace('shift+', '');
  if (base === 'escape') return slot === null ? { exit: true } : { keys: keys.map((k, i) => i === slot ? '' : k) };
  if (slot === null) return {};
  if (RESERVED.has(base)) return { error: `${base === ' ' ? 'Space' : base.toUpperCase()} is used for movement or the camera` };
  const next = [...keys], other = next.indexOf(key);
  if (other >= 0) next[other] = next[slot];
  next[slot] = key;
  return { keys: next };
}

export const saveKeys = (cls, keys) => localStorage.setItem(store(cls), JSON.stringify(keys));
export function resetKeys(cls) {
  localStorage.removeItem(store(cls));
  return defaultKeys(cls);
}
