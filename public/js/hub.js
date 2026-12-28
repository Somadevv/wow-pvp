// PushToPlay: when the hub opens Emberpit Arena, its lobby (ready, class, map, difficulty) is drawn by the hub; this reads
// the result and starts the match. Emberpit is single player against bots: no one else plays in the same match, so the hub
// lobby holds one player and nothing is networked. On its own (no hub) none of this does anything.
// The hub's data are hints: every value is checked against what this game has before it is used.

// hub mode id -> this game's mode
export const HUB_MODES = { duel: '1v1', team: '2v2' };
export const LEVELS = ['easy', 'normal', 'hard'];

// Copies what the hub lobby says into the menu's `choice`. Returns true if anything was taken.
export function applyLobby(choice, { mode, settings = {}, choices = {} }, { classes, maps }) {
  let used = false;
  const take = (key, value, allowed) => { if (typeof value === 'string' && allowed.includes(value)) { choice[key] = value; used = true; } };
  if (typeof mode === 'string' && Object.hasOwn(HUB_MODES, mode)) take('mode', HUB_MODES[mode], Object.values(HUB_MODES));
  take('map', settings.map, [...maps, 'random']);
  take('level', settings.level, LEVELS);
  take('me', choices.class, classes);
  return used;
}

// ctx: { choice, start, mark, classes, maps }
export async function attachHub(ctx, api = globalThis.PushToPlay) {
  if (!api) return;
  const { inHub } = (await api.ready?.()) || {};
  if (!inHub) return;
  const session = await api.session?.();
  if (!session) return;
  const modeId = session.lobby?.mode || session.mode?.id;
  const { choice } = ctx, seen = (l) => ({ mode: l?.mode || modeId, settings: l?.settings, choices: l?.members?.find?.(m => m.id === session.player.id)?.choices });
  if (applyLobby(choice, seen(session.lobby), ctx)) ctx.mark();
  // No lobby: the hub only chose the mode; the player picks the rest from the menu as usual.
  if (!session.lobby || !api.lobby) return;

  // The 1 v 1 duel is a hub match between two players: join ptp.mp now (it waits for the hub's go) and hand over when the game starts.
  const duel = api.mp && modeId && HUB_MODES[modeId] === '1v1' && session.lobby ? api.mp.join({ hold: true }).catch(() => null) : null;
  let began = false, suggested = false;
  api.lobby.onChange?.((l) => {
    if (began || !l) return;
    const mine = seen(l);
    if (applyLobby(choice, mine, ctx)) ctx.mark();
    if (!mine.choices?.class && !suggested) { suggested = true; Promise.resolve(api.lobby.setChoice?.('class', choice.me)).catch(() => {}); }
  });
  api.lobby.onMatchStart?.((e) => {
    if (began) return;
    began = true;
    const me = e?.members?.find?.(m => m?.id === session.player.id);
    applyLobby(choice, { mode: modeId, settings: e?.settings, choices: me?.choices }, ctx);
    ctx.mark();
    const go = (mp) => {
      ctx.start(mp ?? null);
      try { if (duel) api.matchReady?.(); else api.ready?.({ handoff: true }); } catch { /* hub gone */ }
    };
    if (duel) duel.then(go); else go(null);
  });
}
