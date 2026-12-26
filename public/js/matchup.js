// Who fights whom. Drawn from whatever classes exist, so new ones join in by themselves. No DOM.
import { CLASSES } from './sim.js';

// The player first, then teammates, then enemies. `chosen` fixes them instead of rolling.
export function rollTeams(size, me, r = Math.random, chosen = null) {
  if (chosen) return [me, chosen.mate, chosen.mate2].slice(0, size).concat([chosen.foe, chosen.foe2, chosen.foe3].slice(0, size));
  const all = Object.keys(CLASSES);
  const fill = (team, healed) => {
    while (team.length < size) {
      const list = healed ? all.filter(c => !CLASSES[c].healer) : all;
      const c = list[Math.floor(r() * list.length)];
      healed ||= !!CLASSES[c].healer;
      team.push(c);
    }
    return team;
  };
  // Two lone healers would duel for ever.
  return [...fill([me], !!CLASSES[me].healer), ...fill([], size === 1 && !!CLASSES[me].healer)];
}
