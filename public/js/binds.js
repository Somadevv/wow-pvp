// Hover-and-press key binding. No DOM, so it runs in tests.
import { defaultKeys, shiftClash, storeKey } from './controls.js';
import { ABILITIES } from './sim.js';

// Keys the game uses before it ever looks at the action bar.
const RESERVED = new Set(['w', 'a', 'd', 'x', 'j', 'f1', 'f2', '`', '~', ' ', 'tab', 'enter', 'escape', '=', 'numlock', '[', ']', 'arrowup', 'arrowleft', 'arrowright']);

// `slot` is the hovered button (null for none). Returns new keys, {exit}, {error} or nothing to do.
export function bindPress(keys, slot, key, bar) {
  const base = key.replace('shift+', '');
  if (base === 'escape') return slot === null ? { exit: true } : { keys: keys.map((k, i) => i === slot ? '' : k) };
  if (slot === null) return {};
  if (RESERVED.has(base)) return { error: `${base === ' ' ? 'Space' : base.toUpperCase()} is used for movement or the camera` };
  const next = [...keys], other = next.indexOf(key);
  if (other >= 0) next[other] = next[slot];
  next[slot] = key;
  // Shift + a crowd-control key belongs to the other enemy.
  const clash = bar && shiftClash(next, bar);
  if (clash) return { error: `⇧${clash.key.toUpperCase()} casts ${ABILITIES[clash.cc].name} on the other enemy, so ${ABILITIES[clash.spell].name} cannot use it` };
  return { keys: next };
}

export const saveKeys = (cls, keys, page = 'normal') => localStorage.setItem(storeKey(cls, page), JSON.stringify(keys));
export function resetKeys(cls, page = 'normal') {
  localStorage.removeItem(storeKey(cls, page));
  if (page === 'normal') localStorage.removeItem('emberpit-keys2-' + cls);
  return defaultKeys(cls, page);
}
