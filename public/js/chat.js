// The bot's occasional arena chat: short, clean, and rare. No DOM.
const LINES = {
  gates: { p: 0.45, say: ['gl', 'glhf', 'gl hf', 'hey o/'], emote: ['waves at you.', 'salutes you.'] },
  gotKicked: { p: 0.2, say: ['nice kick', 'ok that was good', 'ouch'] },
  kickedThem: { p: 0.15, say: [':)', 'got it'] },
  bigCrit: { p: 0.15, say: ['lol', 'oof', 'big'] },
  won: { p: 1, say: ['gg', 'gg wp', 'gg, close one', 'gg nt'], emote: ['bows before you.'] },
  lost: { p: 0.9, say: ['gg', 'wp', 'gg wp', 'ggs'], emote: ['salutes you.'] },
};
const GAP = 15, LIMIT = 2;

export function createChat(r = Math.random) {
  let pending = null, quietUntil = 0, used = 0;
  return {
    hear(what, time) {
      const l = LINES[what], last = what === 'won' || what === 'lost';
      if (!l || (!last && (pending || used >= LIMIT || time < quietUntil))) return;
      if (r() >= l.p) { if (!last) quietUntil = time + 4; return; }
      const emote = l.emote && r() < 0.2;
      const list = emote ? l.emote : l.say;
      if (!last) used++;
      quietUntil = time + GAP;
      pending = { text: list[Math.floor(r() * list.length)], emote: !!emote, at: time + 0.8 + r() * 1.4 };
    },
    poll(time) {
      if (!pending || time < pending.at) return null;
      const line = pending;
      pending = null;
      return line;
    },
  };
}
