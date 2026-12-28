// The commands a player gives their unit. Solo play and the host call sim.js directly, exactly as before. A guest in a hub duel
// (net.js) has its own unit at index 0 of its view, and the host runs that unit: so the guest's real commands are handed to the
// route instead. Dry runs (the HUD and hints asking "could I?") always answer from the local view.
import * as sim from './sim.js';

let route = null;
// fn(command) -> result, or undefined to run the command here. Commands: {c:'use', key, target} {c:'move', x, z} {c:'dash', x, z} {c:'jump'} {c:'stop'}
export function setRoute(fn) { route = fn || null; }

const routed = (id, dry) => route && id === 0 && !dry;

export function use(m, id, key, opts = {}) {
  if (routed(id, opts.dry)) return route({ c: 'use', key, target: opts.target }) ?? { ok: true };
  return sim.use(m, id, key, opts);
}
export function setMove(m, id, x, z, speed) {
  if (routed(id, false)) return route({ c: 'move', x, z }), undefined;
  return sim.setMove(m, id, x, z, speed);
}
export function dashMove(m, id, x, z) {
  if (routed(id, false)) return route({ c: 'dash', x, z }) ?? true;
  return sim.dashMove(m, id, x, z);
}
export function jump(m, id) {
  if (routed(id, false)) return route({ c: 'jump' }) ?? true;
  return sim.jump(m, id);
}
export function stopCast(m, id) {
  if (routed(id, false)) return route({ c: 'stop' }) ?? true;
  return sim.stopCast(m, id);
}
