// One plain-language suggestion for the player, or null when there is nothing urgent.
import { ABILITIES, aura, byKey, controlled, dist, stealthed } from './sim.js';
import { use } from './commands.js';
import { castTarget, focusFoe, foesOf, visible } from './targets.js';

const KICK = { rimecaller: 'spellbreak', ironsworn: 'gagStrike', rogue: 'kick' };

export function hint(m, id) {
  const me = m.units[id];
  if (m.prep > 0 || m.winner !== null || me.hp <= 0) return null;
  const foe = focusFoe(m, me), mage = me.cls === 'rimecaller';
  const can = (key, target = castTarget(m, me, key)) => use(m, id, key, { dry: true, ignoreGcd: true, target }).ok;
  const say = (key, why) => ({ key, text: `${why}: ${ABILITIES[key].name}` });

  const rogue = me.cls === 'rogue', druid = me.cls === 'druid';
  const cc = controlled(me);
  if (cc) {
    if (me.cls === 'ironsworn' && can('redMist')) return say('redMist', 'Break free');
    if (cc.kind === 'stun' && mage && can('flicker')) return say('flicker', 'Escape the stun');
    if (me.hp < me.maxHp * 0.6 && can('trinket')) return say('trinket', 'Break free');
    if (druid && me.hp < me.maxHp * 0.6 && !byKey(me, 'barkskin') && can('barkskin')) return say('barkskin', 'Toughen up');
    return null;
  }
  if (!foe) {
    if (rogue && can('stealth')) return say('stealth', 'Enemy is stealthed, hide too');
    return { key: null, text: 'Enemy is in stealth: watch your back' };
  }
  if (byKey(foe, 'mirrorGuard') && mage) return { key: null, text: 'Spell Reflection is up: stop casting' };
  const kick = KICK[me.cls];
  if (kick) {
    if (foe.cast && can(kick)) return say(kick, 'Enemy is casting, interrupt');
    const other = foesOf(m, me).find(u => u !== foe && u.cast && visible(m, me, u) && can(kick, u.id));
    if (other) return { key: null, text: other.id === me.focus ? 'Your focus is casting: press B' : 'Another enemy is casting: Tab to them, or focus (Z)' };
  }
  if (druid) return druidHint(m, me, foe, can, say);
  if (mage) {
    if (byKey(me, 'shatterReady') && can('shard')) return say('shard', 'SHATTER, big hit');
    if (me.hp < me.maxHp * 0.25 && can('glacierTomb')) return say('glacierTomb', 'You are nearly dead');
    if (aura(foe, 'root') && can('deepFreeze')) return say('deepFreeze', 'Frozen, stun them');
    if (aura(foe, 'root') && can('shard')) return say('shard', 'Enemy is frozen, triple damage');
    if (dist(me, foe) < 9 && !aura(foe, 'root') && can('glacialRing')) return say('glacialRing', 'Enemy is close, freeze them');
    if (dist(me, foe) > 12 && can('rimeLance')) return say('rimeLance', 'Safe distance, cast');
    return null;
  }
  if (rogue) {
    if (stealthed(me)) {
      if (can('cheapShot')) return say('cheapShot', 'Open with a stun');
      if (dist(me, foe) > 8 && can('shadowstep')) return say('shadowstep', 'Get behind them');
      return { key: null, text: 'Sneak up to the enemy' };
    }
    if (dist(me, foe) > 8 && can('stealth')) return say('stealth', 'Hide before you go in');
    if (me.hp < me.maxHp * 0.35 && can('evasion')) return say('evasion', 'Stay alive');
    if (me.combo >= 5 && can('eviscerate')) return say('eviscerate', 'Full combo points, finish');
    if (dist(me, foe) > 8 && can('shadowstep')) return say('shadowstep', 'Close the gap');
    if (me.combo >= 2 && !byKey(me, 'sliceAndDice') && can('sliceAndDice')) return say('sliceAndDice', 'Attack faster');
    if (me.combo < 5 && can('sinisterStrike')) return say('sinisterStrike', 'Build combo points');
    return null;
  }
  if (can('headsman')) return say('headsman', 'Finish them');
  if (can('rush')) return say('rush', 'Open the fight');
  if (dist(me, foe) > 8 && can('harrierLeap')) return say('harrierLeap', 'Close the gap');
  if (can('severTendon') && !byKey(foe, 'severTendon')) return say('severTendon', 'Stop them running');
  if (can('cripplingStrike')) return say('cripplingStrike', 'Hit hard');
  return null;
}

// Restoration first: keep your side alive, then make trouble.
function druidHint(m, me, foe, can, say) {
  const hurt = m.units[castTarget(m, me, 'regrowth')], frac = hurt.hp / hurt.maxHp;
  const who = hurt === me ? 'yourself' : 'your teammate';
  if (me.form === 'cat') {
    if (me.combo >= 4 && can('ferociousBite')) return say('ferociousBite', 'Finish');
    if (frac < 0.5) return say('catForm', 'Leave Cat Form to heal');
    return can('claw') ? say('claw', 'Build combo points') : null;
  }
  if (me.form === 'bear') {
    if (frac < 0.45 && dist(me, foe) > 8) return say('bearForm', 'Leave Bear Form to heal');
    if (can('mangle')) return say('mangle', 'Hit hard');
    return can('bash') ? say('bash', 'Stun them') : null;
  }
  if (frac < 0.6 && (byKey(hurt, 'rejuvenation') || byKey(hurt, 'regrowth')) && can('swiftmend')) return say('swiftmend', `Instant heal on ${who}`);
  if (frac < 0.35 && can('naturesSwiftness')) return say('naturesSwiftness', `Emergency, ${who}`);
  if (frac < 0.6 && !me.moving && can('regrowth')) return say('regrowth', `Big heal on ${who}`);
  if (frac < 0.85 && !byKey(hurt, 'rejuvenation') && can('rejuvenation')) return say('rejuvenation', `Heal ${who}`);
  if (frac < 0.85 && !byKey(hurt, 'lifebloom') && can('lifebloom')) return say('lifebloom', `Heal ${who}`);
  if (me.hp < me.maxHp * 0.5 && dist(me, foe) < 6 && can('bearForm')) return say('bearForm', 'They are on you, toughen up');
  if (!byKey(foe, 'moonfire') && can('moonfire')) return say('moonfire', 'Safe moment, burn them');
  if (dist(me, foe) < 8 && !aura(foe, 'root') && can('entanglingRoots') && !me.moving) return say('entanglingRoots', 'Pin them down');
  return null;
}
