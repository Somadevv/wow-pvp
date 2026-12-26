// Made-up opponent identities and the player's own name. No DOM, so it runs in tests.
export function rng(seed = Date.now()) {
  let s = seed % 2147483646 + 1;
  return () => (s = s * 48271 % 2147483647) / 2147483647;
}
const pick = (r, list) => list[Math.floor(r() * list.length)];
const cap = s => s[0].toUpperCase() + s.slice(1);

// Famous game characters and streamers no invented name may contain.
export const BLOCKED = ['arthas', 'thrall', 'jaina', 'sylvanas', 'illidan', 'uther', 'anduin', 'voljin', 'varian', 'garrosh', 'malfurion', 'tyrande', 'kaelthas', 'guldan', 'medivh', 'khadgar',
  'asmongold', 'mitch', 'swifty', 'xaryu', 'pikaboo', 'venruki', 'cdew', 'snutz', 'ziqo', 'bicmex', 'whaazz', 'reckful', 'sodapoppin', 'towelliee', 'savix', 'pshero'];

const HEAD = ['grim', 'moss', 'ash', 'soot', 'thorn', 'vex', 'nyx', 'bram', 'dusk', 'fen', 'kor', 'mal', 'pip', 'rook', 'skel', 'tarn', 'wim', 'zul', 'hex', 'brin', 'cinder', 'marrow', 'gloom', 'quill'];
const TAIL = ['wick', 'fang', 'mire', 'ric', 'lok', 'dra', 'wyn', 'gar', 'bane', 'tusk', 'vane', 'mora', 'nak', 'thas', 'belle', 'jaw', 'spark', 'veil', 'ith', 'us'];
const THING = ['toast', 'noodle', 'pickle', 'waffle', 'goblin', 'turnip', 'biscuit', 'moth', 'yam', 'crouton', 'badger', 'pudding', 'ferret', 'dumpling', 'sock'];
const MOOD = ['soggy', 'angry', 'sneaky', 'tiny', 'crispy', 'sleepy', 'feral', 'lost', 'damp', 'spicy', 'big', 'not', 'mad', 'old'];
const PUNS = ['Manabanana', 'Stunderwear', 'Sheepishly', 'Kickrolled', 'Critterpan', 'Parrydise', 'Noodlearms', 'Brrnadette', 'Trinketless', 'Lagatha', 'Gankaroo', 'Dotsalot',
  'Blinkyblonk', 'Faceroller', 'Vanishcream', 'Coldtoes', 'Bonkadonk', 'Ragequilte', 'Peelingbad', 'Kitekat', 'Interrupted', 'Oomagain', 'Stabbycrab', 'Totemlyfine'];
const DECORATE = ['Xx', 'ez', 'qt', 'jr', 'z', 'x'];
const ALT = { a: 'àáâäå', e: 'èéêë', i: 'ìíîï', o: 'òóôöø', u: 'ùúûü' };

function accent(r, name) {
  const spots = [...name].map((c, i) => ALT[c.toLowerCase()] ? i : -1).filter(i => i > 0);
  if (!spots.length) return name;
  const i = pick(r, spots);
  return name.slice(0, i) + pick(r, ALT[name[i].toLowerCase()]) + name.slice(i + 1);
}

export function makeName(r = Math.random) {
  for (;;) {
    const style = r();
    let n = style < 0.45 ? cap(pick(r, HEAD) + pick(r, TAIL))
      : style < 0.65 ? pick(r, MOOD) + pick(r, THING)
      : style < 0.85 ? pick(r, PUNS)
      : cap(pick(r, HEAD) + pick(r, TAIL)) + pick(r, DECORATE);
    if (style >= 0.65 && style < 0.85 && r() < 0.25) n = n.toLowerCase();
    n = n.slice(0, 12);
    if (r() < 0.14) n = accent(r, n);
    const plain = n.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    if (!BLOCKED.some(b => plain.includes(b))) return n;
  }
}

const RATING = { easy: [1050, 350], normal: [1500, 350], hard: [2100, 400] };
export function makeOpponent(level, r = Math.random) {
  const [low, spread] = RATING[level] ?? RATING.normal;
  return { name: makeName(r), rating: Math.round(low + r() * spread) };
}

// Letters only, so a name is always safe to drop into markup.
export function cleanName(s) {
  const n = [...String(s ?? '').normalize('NFC').replace(/[^\p{L}]/gu, '')].slice(0, 12).join('');
  return n.length < 2 ? '' : n;
}
export const playerName = () => cleanName(globalThis.localStorage?.getItem('emberpit-name')) || 'You';

// Everyone else in the match, each with a different made-up name.
export function makeRoster(level, count, r = Math.random) {
  const all = [];
  while (all.length < count) {
    const one = makeOpponent(level, r);
    if (!all.some(o => o.name === one.name)) all.push(one);
  }
  return all;
}
export const session = { parting: null };
