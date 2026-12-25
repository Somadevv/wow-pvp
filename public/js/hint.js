// One plain-language suggestion for the player, or null when there is nothing urgent.
import { ABILITIES, use, aura, byKey, controlled, dist } from './sim.js';

export function hint(m, id) {
  const me = m.units[id], foe = m.units[1 - id], mage = me.cls === 'rimecaller';
  if (m.prep > 0 || m.winner !== null) return null;
  const can = key => use(m, id, key, { dry: true, ignoreGcd: true }).ok;
  const say = (key, why) => ({ key, text: `${why}: ${ABILITIES[key].name}` });

  const cc = controlled(me);
  if (cc) {
    if (!mage && can('redMist')) return say('redMist', 'Break free');
    if (cc.kind === 'stun' && mage && can('flicker')) return say('flicker', 'Escape the stun');
    if (me.hp < me.maxHp * 0.6 && can('trinket')) return say('trinket', 'Break free');
    return null;
  }
  if (byKey(foe, 'mirrorGuard') && mage) return { key: null, text: 'Spell Reflection is up: stop casting' };
  const kick = mage ? 'spellbreak' : 'gagStrike';
  if (foe.cast && can(kick)) return say(kick, 'Enemy is casting, interrupt');
  if (mage) {
    if (me.hp < me.maxHp * 0.25 && can('glacierTomb')) return say('glacierTomb', 'You are nearly dead');
    if (aura(foe, 'root') && can('shard')) return say('shard', 'Enemy is frozen, triple damage');
    if (dist(me, foe) < 9 && !aura(foe, 'root') && can('glacialRing')) return say('glacialRing', 'Enemy is close, freeze them');
    if (dist(me, foe) > 12 && can('rimeLance')) return say('rimeLance', 'Safe distance, cast');
    return null;
  }
  if (can('headsman')) return say('headsman', 'Finish them');
  if (can('rush')) return say('rush', 'Open the fight');
  if (dist(me, foe) > 8 && can('harrierLeap')) return say('harrierLeap', 'Close the gap');
  if (can('severTendon') && !byKey(foe, 'severTendon')) return say('severTendon', 'Stop them running');
  if (can('cripplingStrike')) return say('cripplingStrike', 'Hit hard');
  return null;
}
