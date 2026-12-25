# Bot arena behaviour: how to move and play like a person

Tags: **[S#]** = idea comes from a source below. **[I]** = my inference or general game knowledge, not verified against a source.
All numbers are **[I]** tuning starting points unless tagged; sources give almost no precise numbers.
Cooldowns/durations: read them from `public/js/sim.js`, never hard-code real-TBC values.

## 0. Human imperfection layer (apply to everything)
- Reaction delay to a new event: random 180-350 ms (mean ~250); add 150 ms if surprised (opener, off-screen enemy). [I]
- Never decide every tick: re-plan movement every 250-900 ms, randomised. [I]
- Per match pick a skill profile (reaction, juke rate, kick accuracy, strafe tempo) so bots differ. [I]
- Mistakes, per opportunity: 8% kick a fake at once, 5% late/missed kick, 5% delay trinket 0.5-1.5 s, 3% press an ability while out of range/facing, 3% forget a buff/barrier. Raise about 1.5x below 30% HP. [I]
- Turning is mouse-like: fast flicks (up to ~720 deg/s) with 0-10 deg overshoot, not a constant-rate rotation. [I]

## 1. Movement
- Strafe instead of backpedalling; backpedal is much slower. [S1][S2] Backpedal only for <0.4 s corrections. [I]
- Never stand still in combat unless hard-casting, CC'd or in Ice Block. [I]
- Line strafe (side to side, keeping facing on target) and circle strafe (orbit while turning) are the two basic patterns. [S3]
- Strafe leg length: 0.3-1.2 s, random; 20% chance to repeat the same direction; 1 in 8 a quick double flick (two 0.15-0.25 s legs). [I]
- Jumping: in melee or while kiting with instants, every 2-6 s; bursts of 2 hops 10% of the time. Idle/pre-gate: more often (1-3 s). Never jump during a cast. [I]
- Melee on target: do not stand on its centre. Orbit at 1-3 yd, try to get behind, and every 2-4 s run through the target and flick 180 deg to face it again. [S4]
- Target being run through: needs a turn delay of 150-300 ms before re-facing, so attackers gain something. [I]
- Jump-turn instant (kiting): jump, flick to face, cast instant, flick back, land, keep run heading. [S3] Use on 50-70% of kiting instants. [I]
- Caster kiting melee: run at an angle away (not straight back), turn only to fire instants. Start with a slow, keep running; hold the hard escape for when the slow fails. [S5]

## 2. Camera and input style
- Skilled players mouse-turn and strafe, with strafe keys rebound from turn keys. [S2][S6] So bots never slow keyboard-turn (maybe a "rookie" profile does). [I]
- A caster can run one way while looking behind. [S6] Bots may know enemy position while running away, with 100-200 ms lag. [I]

## 3. Line of sight and pillars
- Use pillars against casters to limit their casts; against melee, make distance. [S1]
- Mage: when the enemy mage starts a cast >=1.5 s and a pillar edge is within 1.5 s run, step behind it for the cast end, then peek out. [I]
- HP < 35% or defensives down: keep the pillar between you and the threat, circle to stay opposite (radius pillar + 1-2 yd). [I]
- Peek rhythm: show for 0.5-2 s (one instant or short cast), hide 0.5-1.5 s. [I]
- Do not pillar-hug forever: after 6 s hidden with nothing to wait for, re-engage. [I]

## 4. Fake casting and kicking
- Faking = start a recognisable cast, cancel just before the expected kick. [S1]
- Kickers vary their timing: some at about 50% of the cast, better ones hold to 70-80%. [S1][S7]
- Caster fakes: 30-45% of important casts (Polymorph, Frostbolt) while enemy kick is ready and in range; cancel at 30-70% of cast, random. Restart after 0.2-0.5 s. No faking if kick is on cooldown; do not fake more than twice in a row; no faking when the cast is urgent. [I]
- Kicker: pick a kick point uniform in 35-85% of cast (never under reaction delay; leave >=100 ms). After being faked once, shift later by 15%. [I]
- Kick priority: Polymorph > Frostbolt > anything else; always kick if it is the lethal cast. [I]
- Bait: a throwaway spell from another school soaks the lockout. [S1][S8] Lockout in sim is per school, so Fire Blast/arcane stay usable after a frost kick. [I]
- Do not kick a target that is not casting, or one with Spell Reflection-like immunity. [I]

## 5. Cooldowns and trinket
- 1v1 is largely a cooldown race: spend one major at a time, not all together. [S9][I]
- Trinket (all classes): use on a stun/incap with >=3 s left when HP < 55% or enemy is bursting, or on CC that would let them set up a kill. Keep it if HP > 70%. Delay 0.3-0.8 s after CC lands (never frame-perfect). [I]
- Don't break CC chains early with a second escape while one is active. [I]
- Respect diminishing returns: don't apply same-category CC at the 3rd step; wait it out. [I]

## 6. Openers
- Gates: mage pre-casts Ice Barrier, strafes and hops, keeps range, AoE-checks (Cone/Nova) near suspected stealth. Warrior moves out and watches for Charge range. [I]
- Rogue: stealth, approach from the side/behind (never straight line), wait 1-4 s for a good angle. [I]
- Rogue vs mage: whoever strikes first decides much of the fight. [S9] Cheap Shot or Garrote; Sap, Garrote, Vanish, second Garrote is a known caster opener. [S10]
- Warrior vs mage: Charge, Hamstring, Mortal Strike; hold Intercept for after Blink/Nova. [I]

## 7. Matchups
**Mage vs Warrior** (mage favoured if kiting well [I])
- Nova when warrior is in melee, then move 12-20 yd, Frostbolt/Ice Lance on frozen (shatter). [S11] Roots are the warrior's weak point. [S12]
- Order: Nova, move, then Blink on the next connect; Ice Block last (<25% HP). Mage is weakest with Blink and Block both down. [S11]
- Don't hard-cast a fireable spell into Spell Reflection; use a cheap instant to eat it or wait it out. [S12][I]

**Warrior vs Mage**
- Stick: Hamstring refresh with 2-4 s left; save Intercept and Berserker Rage for escape attempts/Polymorph. [S12][I]
- Pummel Frostbolt/Polymorph; Spell Reflect a visible cast, pressed in its last 40%. [I]
- Cut pillar corners instead of following the mage's exact path. [I]

**Mage vs Rogue**
- Expect to be opened on. [S9] Trinket or Blink the first stun only if barrier is gone or HP will drop below 50%; otherwise save for Kidney. [I]
- After Blink, Nova, then open distance; Ice Block resets pressure when bleeding and locked. [I]
- When rogue Vanishes: Cone/Nova around self within 1 s, keep moving. [I]

**Rogue vs Mage**
- Hold Kick for Frostbolt/Polymorph; Gouge/Kidney as backup interrupts. [I]
- Cloak of Shadows when rooted out of range or a spell burst is incoming; Sprint/Shadowstep after Blink (Shadowstep first if >10 yd). [I]
- Blind/Gouge to reset energy and bandage-free pauses, not on a bleeding target (breaks). [I]

**Warrior vs Rogue**
- Turn to face a rogue getting behind (with 150-300 ms lag); jump-turn through them. Trinket the Kidney Shot, not Cheap Shot, when possible. Shout when rogue pops Evasion or you need space. [I]

**Rogue vs Warrior**
- Stay behind; Evasion when Mortal Strike pressure starts; Kidney after they trinket; Vanish to re-open or dodge Execute range. [I]

## 8. 2v2 / 3v3
- Focus one target; call a swap when someone trinkets or blows a defensive (250-600 ms team reaction). [I]
- CC the off-target (Polymorph/Sap) while killing the other; don't break your partner's CC with AoE or dots. [S11][I]
- Peel for a partner below 40% HP; spread out from AoE. [I]

## Sources
- S1 https://www.engadget.com/2012/02/15/3-skills-to-improve-your-arena-performance/
- S2 https://www.engadget.com/2011-04-14-wow-rookie-how-to-learn-mouse-turning.html
- S3 https://www.engadget.com/2008/02/05/the-art-of-war-craft-motion-theory-part-i/
- S4 https://www.wowhead.com/forums&topic=140724 (forum; seen via search summary)
- S5 https://us.forums.blizzard.com/en/wow/t/creating-space-effective-kiting-in-pvp/570168 (forum; search summary)
- S6 https://www.skill-capped.com/wowarticles/general/keybindings-guide/ (search summary)
- S7 https://wowcarry.com/blog/wow/pvp/wow-pvp-advice-2025-best-and-worst-tips-explored (search summary)
- S8 https://warcraft.wiki.gg/wiki/Interruption (search summary)
- S9 https://us.forums.blizzard.com/en/wow/t/mage-or-rogue-1-12/168597?page=2 (vanilla-era anecdote)
- S10 https://www.warcrafttavern.com/tbc/guides/rogue-subtlety-openers/
- S11 https://www.skill-capped.com/wowarticles/tbc/guides/frost-mage-pvp-guide/
- S12 https://www.skill-capped.com/wowarticles/tbc/guides/arms-warrior-pvp-guide/
