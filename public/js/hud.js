// HTML overlay: unit frames, arena frames, action bar, cast bars, alerts and combat text.
import { ABILITIES, CLASSES, DASH } from './sim.js';
import { use } from './commands.js';
import { project } from './render.js';
import { ICONS } from './icons.js';
import { BADGES } from './art.js';
import { hint } from './hint.js';
import { loadKeys, barRows, keyLabel, pageOf, pagesOf } from './controls.js';
import { tooltip, showTip, hideTip } from './tooltip.js';
import { playerName, session } from './names.js';
import { createChat } from './chat.js';
import { callout, hitClass, lowHealth } from './feel.js';
import { bindPress, saveKeys, resetKeys } from './binds.js';
import { castTarget, foesOf, matesOf, visible, focusPress, otherPress, FOCUS_KICK } from './targets.js';

const $ = s => document.querySelector(s);
const SLOW_STEP = 1 / 30; // bars and buttons refresh this often; things that move, every frame
const cache = new WeakMap();
// Only touch the DOM when a value changes; this keeps the HUD cheap at 120 fps.
function set(el, key, v, apply) {
  let c = cache.get(el);
  if (!c) cache.set(el, c = {});
  if (c[key] !== v) { c[key] = v; apply(v); }
}
export const text = (el, v) => set(el, 'text', v, x => el.textContent = x);
const show = (el, on) => set(el, 'show', on, x => el.style.display = x ? '' : 'none');
const toggle = (el, name, on) => set(el, 'c-' + name, !!on, x => el.classList.toggle(name, x));
const scale = (el, v) => set(el, 'scale', Math.round(Math.max(0, Math.min(1, v)) * 400) / 400, x => el.style.transform = `scaleX(${x})`);
const move = (el, v) => set(el, 'move', v, x => el.style.transform = x);
// Restart a one-shot CSS animation, two frames on, so nothing forces a layout.
function pulse(el, name) {
  el.classList.remove(name);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add(name)));
}

const iconHTML = key => `<div class="icon">${ICONS[key]}<div class="sweep"></div><b></b></div>`;
const timeLabel = s => s <= 0 ? '' : s >= 60 ? Math.ceil(s / 60) + 'm' : String(Math.ceil(s));
function sweep(el, left, total, label = timeLabel(left)) {
  const deg = left > 0 && total ? Math.round(Math.min(1, left / total) * 72) * 5 : 0;
  set(el, 'deg', deg, d => el.children[1].style.background = d ? `conic-gradient(transparent ${360 - d}deg,#000c ${360 - d}deg)` : 'none');
  text(el.children[2], label);
}

const CAST = '<div class="cast"><div class="ci"></div><div class="track"><i></i><span></span><em></em></div></div>';
function castBar(el, u, broke = 0) {
  const c = u?.cast;
  toggle(el, 'broke', !c && broke > 0);
  set(el, 'vis', c || broke > 0 ? 'visible' : 'hidden', x => el.style.visibility = x);
  const [ci, track] = el.children, [fill, name, time] = track.children;
  if (!c) {
    if (broke > 0) { text(name, 'Interrupted'); text(time, ''); scale(fill, 1); }
    return;
  }
  set(ci, 'key', c.key, k => ci.innerHTML = ICONS[k]);
  scale(fill, c.channel ? c.left / c.total : 1 - c.left / c.total);
  text(name, ABILITIES[c.key].name);
  text(time, c.left.toFixed(1));
}

// A unit frame, with every part looked up once. Everything about a unit stays inside its own box.
function buildFrame(el, label, tracked) {
  cache.delete(el);
  el.innerHTML = `<div class="tag"></div>
    <div class="body"><div class="portrait"></div><div class="bars">
      <div class="bar hp"><u></u><i></i><span class="name"></span><span class="val"></span></div>
      <div class="bar res"><i></i><span class="val"></span></div>
    </div>${tracked ? `<div class="trinket">${iconHTML('trinket')}</div>` : ''}</div>
    <div class="pips"></div><div class="auras"></div>`
    + (tracked ? '<div class="under"><div class="drs"></div><div class="cds"></div></div>' : '') + CAST;
  const q = s => el.querySelector(s);
  return { el, label, tag: q('.tag'), portrait: q('.portrait'), hp: q('.bar.hp'), under: q('.hp u'), fill: q('.hp i'), name: q('.hp .name'), val: q('.hp .val'),
    res: q('.bar.res'), resFill: q('.res i'), resVal: q('.res .val'), pips: q('.pips'), auras: q('.auras'), cast: q('.cast'),
    trinket: q('.trinket .icon'), drs: q('.drs'), cds: q('.cds'), id: null };
}

const AURA_ICON = { chilled: 'rimeLance', crippled: 'cripplingStrike', cripplingPoison: 'severTendon', swiftness: 'naturesSwiftness' };
const auraIcon = a => ICONS[AURA_ICON[a.key] ?? a.key] ?? ICONS[a.kind] ?? ICONS.debuff;
const HARM = ['stun', 'incap', 'fear', 'root', 'slow', 'dot', 'debuff', 'disarm'];
const PIPS = '<i></i>'.repeat(5);
const usesCombo = u => u.cls === 'rogue' || u.form === 'cat';
function pips(el, u) {
  set(el, 'combo', usesCombo(u), on => { el.innerHTML = on ? PIPS : ''; cache.get(el).n = undefined; });
  if (usesCombo(u)) set(el, 'n', u.combo, n => { for (let i = 0; i < 5; i++) el.children[i].classList.toggle('on', i < n); });
}
function auraRow(el, u) {
  let sig = '';
  for (const a of u.auras) sig += a.key + ',';
  const harm = a => HARM.includes(a.kind);
  // Harmful ones first, in their own row.
  const list = [...u.auras.filter(harm), ...u.auras.filter(a => !harm(a))];
  set(el, 'sig', sig, () => {
    const icon = a => `<div class="icon ${harm(a) ? 'harm' : 'help'}" title="${a.name}">${auraIcon(a)}<div class="sweep"></div><b></b></div>`;
    el.innerHTML = [true, false].map(bad => `<div class="${bad ? 'harmrow' : 'helprow'}">${list.filter(a => harm(a) === bad).map(icon).join('')}</div>`).join('');
    cache.get(el).icons = [...el.querySelectorAll('.icon')];
  });
  const icons = cache.get(el).icons ?? [];
  for (let i = 0; i < list.length; i++) { const a = list[i]; sweep(icons[i], a.left > 99 ? 0 : a.left, a.duration); }
}

function updateFrame(f, u, name, unseen = false) {
  show(f.el, !!u);
  if (!u) return;
  f.id = u.id;
  const dead = u.hp <= 0, c = CLASSES[u.cls], frac = u.hp / u.maxHp;
  toggle(f.el, 'unseen', unseen);
  toggle(f.el, 'dead', dead);
  set(f.el, 'who', name + u.cls, () => {
    f.tag.textContent = f.label ? `${f.label} · ${c.name}` : '';
    f.portrait.innerHTML = BADGES[u.cls];
    f.el.style.setProperty('--class', c.color);
  });
  set(f.res, 'kind', u.resType, k => f.res.className = `bar res ${k}`);
  text(f.name, name);
  scale(f.under, frac);
  scale(f.fill, frac);
  text(f.val, dead ? 'Dead' : `${Math.ceil(frac * 100)}%`);
  toggle(f.hp, 'low', frac > 0 && frac < 0.3);
  scale(f.resFill, dead ? 0 : u.res / u.maxRes);
  text(f.resVal, dead ? '' : String(Math.floor(u.res)));
  pips(f.pips, u);
  auraRow(f.auras, u);
}

// Diminishing returns: what the next one of each kind of control will do.
const DR_NAME = { stun: 'Stun', incap: 'Incap', fear: 'Fear', root: 'Root', charge: 'Charge', opener: 'Opener', blind: 'Blind', cyclone: 'Cyclone' };
const DR_NEXT = ['', '½', '¼', 'immune'];
function drRow(el, u) {
  const keys = Object.keys(u.dr);
  set(el, 'sig', keys.join(), () => el.innerHTML = keys.length ? '<small title="Diminishing returns: the next one of this kind">DR</small>' + keys.map(k => `<span class="dri">${DR_NAME[k] ?? k} <em></em></span>`).join('') : '');
  for (let i = 0; i < keys.length; i++) {
    const n = Math.min(u.dr[keys[i]].n, 3), box = el.children[i + 1];
    set(box, 'n', n, v => { box.dataset.n = v; box.lastElementChild.textContent = DR_NEXT[v]; });
  }
}

// Trinket beside the frame, other cooldowns once you have seen them used.
function updateTracker(f, u, seen) {
  const left = u.cooldowns.trinket ?? 0;
  sweep(f.trinket, left, ABILITIES.trinket.cd, left > 0 ? String(Math.ceil(left)) : '');
  toggle(f.trinket, 'ready', left <= 0);
  drRow(f.drs, u);
  const keys = [...seen].filter(k => k !== 'trinket' && ABILITIES[k].cd >= 5);
  set(f.cds, 'sig', keys.join(), () => f.cds.innerHTML = keys.map(iconHTML).join(''));
  for (let i = 0; i < keys.length; i++) {
    const cd = u.cooldowns[keys[i]] ?? 0;
    sweep(f.cds.children[i], cd, ABILITIES[keys[i]].cd);
    toggle(f.cds.children[i], 'ready', cd <= 0);
  }
}

const SCHOOL_ICON = { frost: 'rimeLance', fire: 'cinderSnap', arcane: 'spellbreak', nature: 'rejuvenation' };
const CC_ORDER = ['stun', 'incap', 'fear', 'root'];
const SCHOOL_COLOR = { frost: '#9fe4ff', fire: '#ffb050', arcane: '#e0a8ff', nature: '#9fff80' };

export function createHud(match, playerId, { roster, hints = true, onTarget, onFocus, onHover, mouseover, onError, onPress }) {
  const me = match.units[playerId], cls = me.cls, bar = CLASSES[cls].bar;
  // The rogue's bar has a second page for stealth; `keys` and `buttons` are always the page showing.
  const pages = pagesOf(cls), bound = Object.fromEntries(pages.map(p => [p, loadKeys(cls, p)]));
  let page = pageOf(me), keys = bound[page];
  const rows = barRows(cls);
  const hud = $('#hud');
  hud.classList.toggle('two-rows', !!rows);

  const myName = playerName(), chat = createChat();
  session.parting = null;
  const names = match.units.map(u => u.id === playerId ? myName : roster[u.id].name);
  const foes = foesOf(match, me), mates = matesOf(match, me), speaker = foes[0].id;
  hud.classList.toggle('teams', mates.length > 0);
  hud.classList.toggle('threes', mates.length > 1);

  const mine = buildFrame($('#me'), ''), tgt = buildFrame($('#tgt'), 'Target');
  const party = [$('#party')].map((el, i) => buildFrame(el, `Teammate ${i ? 'F3' : '\`'}`, true));
  const arena = [$('#arena1'), $('#arena2')].map((el, i) => buildFrame(el, `Arena ${i + 1}`, true));
  const focus = buildFrame($('#focus'), 'Focus · B interrupts');
  const frames = [mine, tgt, ...party, ...arena, focus];
  mine.id = playerId;
  for (const f of frames) {
    f.el.onclick = e => f.id !== null && (e.shiftKey ? onFocus : onTarget)(f.id);
    f.el.onmouseenter = () => onHover(f.id);
    f.el.onmouseleave = () => onHover(null);
  }
  party.forEach((f, i) => show(f.el, !!mates[i]));
  arena.forEach((f, i) => show(f.el, !!foes[i]));
  show(focus.el, false);
  cache.delete($('#combo'));
  cache.delete($('#dead'));
  for (const id of ['#combo', '#log', '#chat', '#callout', '#plates']) $(id).innerHTML = '';

  const actions = $('#actions'), tip = $('#tip');
  hideTip(tip);
  const slotHTML = k => `<div class="slot">${iconHTML(k).replace('<b></b>', '<b></b><small></small>')}<em>${ABILITIES[k].name}</em></div>`;
  // Each page is its own set of rows; an ability not on a page has no button there.
  actions.innerHTML = pages.map(p => {
    const list = barRows(cls, p) ?? [bar];
    return `<div class="barpage" data-page="${p}">${list.map(row => `<div class="barrow">${row.map(slotHTML).join('')}</div>`).join('')}</div>`;
  }).join('');
  const sets = {};
  for (const el of actions.children) {
    const names = (barRows(cls, el.dataset.page) ?? [bar]).flat(), list = [...el.querySelectorAll('.icon')];
    sets[el.dataset.page] = { el, buttons: bar.map(k => list[names.indexOf(k)]) };
  }
  let buttons = sets[page].buttons;
  let binding = false, hover = null;
  const labels = () => { for (const p of pages) sets[p].buttons.forEach((b, i) => { if (b) b.querySelector('small').textContent = keyLabel(bound[p][i]); }); };
  labels();
  const select = i => {
    buttons[hover]?.classList.remove('bind');
    hover = i;
    buttons[hover]?.classList.add('bind');
  };
  actions.insertAdjacentHTML('beforeend', '<div class="bindbar"><button data-do="toggle">Key bindings</button><button data-do="reset">Reset to defaults</button><p>Hover a spell, press a key. Esc clears it.</p></div>');
  const bindbar = actions.lastElementChild;
  function bindMode(on) {
    binding = on;
    select(null);
    hideTip(tip);
    hud.classList.toggle('binding', on);
    bindbar.querySelector('[data-do="toggle"]').textContent = on ? 'Done' : 'Key bindings';
  }
  bindMode(false);
  function setKeys(next) {
    keys.splice(0, keys.length, ...next);
    labels();
  }
  function turnPage(p) {
    if (binding) select(null);
    page = p; keys = bound[p]; buttons = sets[p].buttons;
    for (const q of pages) show(sets[q].el, q === p);
    hideTip(tip);
  }
  turnPage(page);
  if (pages.length > 1) bindbar.insertAdjacentHTML('afterbegin', '<button data-do="page">Edit stealth bar</button>');
  bindbar.onclick = e => {
    const what = e.target.dataset.do;
    if (!what) return;
    e.target.blur();
    if (what === 'toggle') { bindMode(!binding); bindbar.querySelector('[data-do="page"]')?.replaceChildren(page === 'normal' ? 'Edit stealth bar' : 'Edit normal bar'); }
    else if (what === 'page') { turnPage(page === 'normal' ? 'stealth' : 'normal'); e.target.textContent = page === 'normal' ? 'Edit stealth bar' : 'Edit normal bar'; }
    else setKeys(resetKeys(cls, page));
  };
  for (const p of pages) sets[p].buttons.forEach((b, i) => {
    if (!b) return;
    b.onclick = () => { if (binding) return select(i); onPress(i); press(i); };
    b.oncontextmenu = e => { e.preventDefault(); if (!binding) bindMode(true); select(i); };
    b.onmouseenter = () => {
      if (binding) select(i);
      showTip(tip, b, tooltip(bar[i], cls) + `<small>${binding ? 'Press a key to bind it' : 'Two-finger click to change its key'}</small>`);
    };
    b.onmouseleave = () => { if (binding) select(null); hideTip(tip); };
  });

  function press(i) { feedback(i, use(match, playerId, bar[i], { target: castTarget(match, me, bar[i], mouseover()) })); }
  // The same spell, aimed at the focus, leaving the target alone.
  function pressFocus(i) { feedback(i, focusPress(match, me, bar[i])); }
  // Shift + a crowd-control key: the enemy you are not fighting.
  function pressOther(i) { feedback(i, otherPress(match, me, bar[i])); }
  function feedback(i, r) {
    if (!r.ok) onError(r.reason);
    if (!buttons[i]) return;
    buttons[i].classList.remove('denied', 'pressed');
    pulse(buttons[i], r.ok ? 'pressed' : 'denied');
  }

  const plates = match.units.map(u => {
    const d = document.createElement('div');
    d.className = 'plate ' + (u.team === me.team ? 'friend' : 'foe');
    d.innerHTML = `<div class="say"></div><div class="badge">${BADGES[u.cls]}</div><div class="who" style="--class:${CLASSES[u.cls].color}">${names[u.id]}</div><div class="hpb"><i></i></div>${u === me ? '' : CAST}`;
    $('#plates').appendChild(d);
    return { el: d, say: d.querySelector('.say'), hp: d.querySelector('.hpb i'), cast: d.querySelector('.cast'), on: false, x: 0, y: 0 };
  });

  let floats = [], errorLeft = 0, nFloat = 0, count = -1, fightLeft = 0, sayLeft = 0, low = false, clock = 0, since = 1, ended = false;
  const seen = match.units.map(() => new Set()), broke = match.units.map(() => 0);
  const loc = $('#loc'), mycast = $('#mycast'), dash = $('#dash'), surge = $('#surge');
  function float(str, color, id, kind = '') {
    const d = document.createElement('div');
    // The outer element is moved every frame; the inner one carries the pop animation.
    d.className = 'float ' + kind; d.appendChild(document.createElement('span')).textContent = str; d.style.color = color;
    $('#plates').appendChild(d);
    const young = floats.filter(f => f.id === id && f.age < 0.45).length;
    floats.push({ d, id, age: 0, x: [0, 46, -46, 24, -24][nFloat++ % 5], y: 3.6 + young * 0.5 });
    if (floats.length > 24) floats.shift().d.remove();
    return floats[floats.length - 1];
  }
  // Heal ticks add up into one number, and only healing that concerns you is shown.
  function healed(e) {
    if (e.tgt !== playerId && !(CLASSES[cls].healer && match.units[e.tgt].team === me.team)) return;
    let f = floats.find(f => f.heal !== undefined && f.id === e.tgt && f.age < 0.9);
    if (!f) { f = float('', '#6f6', e.tgt, 'small'); f.heal = 0; }
    f.heal += e.amount;
    f.d.firstChild.textContent = '+' + f.heal;
  }
  function log(str, color = '#ddd') {
    const box = $('#log'), d = document.createElement('div');
    d.style.color = color;
    d.textContent = str;
    box.appendChild(d);
    while (box.children.length > 6) box.firstChild.remove();
  }
  function shout({ text: str, sub: note, kind }) {
    const el = $('#callout'), d = document.createElement('div');
    d.className = kind;
    d.appendChild(document.createElement('b')).textContent = str;
    if (note) d.appendChild(document.createElement('small')).textContent = note;
    el.replaceChildren(d);
  }
  function say({ text: str, emote }) {
    const line = emote ? `${names[speaker]} ${str}` : `[${names[speaker]}]: ${str}`;
    session.parting = line;
    const d = document.createElement('div');
    d.className = emote ? 'emote' : '';
    d.textContent = line;
    const box = $('#chat');
    box.appendChild(d);
    while (box.children.length > 3) box.firstChild.remove();
    if (!emote) { plates[speaker].say.textContent = str; sayLeft = 3.5; }
  }

  const kickKey = bar.find(k => ABILITIES[k].kick);
  // Bars, buttons and prompts: refreshed about 30 times a second.
  function panels() {
    const target = match.units[me.target];
    const unseen = u => !visible(match, me, u) && u.hp > 0;
    const nameIn = u => unseen(u) ? 'Stealthed' : names[u.id];
    updateFrame(mine, me, myName);
    updateFrame(tgt, target && !unseen(target) ? target : null, target ? names[target.id] : '');
    if (target) toggle(tgt.el, 'friendly', target.team === me.team);
    mates.forEach((mate, i) => { updateFrame(party[i], mate, names[mate.id]); updateTracker(party[i], mate, seen[mate.id]); });
    const second = match.units[me.focus];
    updateFrame(focus, second ?? null, second ? nameIn(second) : '', !!second && unseen(second));
    if (second) {
      toggle(focus.el, 'friendly', second.team === me.team);
      const k = FOCUS_KICK[cls];
      toggle(focus.el, 'kickable', !!second.cast && !unseen(second) && second.team !== me.team && use(match, playerId, k, { dry: true, target: second.id }).ok);
    }
    const kick = kickKey;
    for (let i = 0; i < foes.length; i++) {
      const foe = foes[i], f = arena[i];
      if (foe.cast) foe.cast.kickable = !!kick && !unseen(foe) && use(match, playerId, kick, { dry: true, target: foe.id }).ok;
      updateFrame(f, foe, nameIn(foe), unseen(foe));
      updateTracker(f, foe, seen[foe.id]);
      toggle(f.el, 'kickable', !!kick && !!foe.cast && !unseen(foe) && use(match, playerId, kick, { dry: true, target: foe.id }).ok);
    }
    for (const f of frames) {
      toggle(f.el, 'selected', f !== tgt && f !== focus && f.id === me.target);
      toggle(f.el, 'focused', f !== focus && me.focus !== null && f.id === me.focus);
    }
    pips($('#combo'), me);

    const over = mouseover();
    for (let i = 0; i < buttons.length; i++) {
      const b = buttons[i], key = bar[i], a = ABILITIES[key], cd = me.cooldowns[key] ?? 0;
      if (!b) continue;
      const gcd = a.offGcd ? 0 : me.gcd, lock = a.cast || me.resType === 'mana' ? me.locks[a.school] ?? 0 : 0;
      const left = Math.max(cd, gcd, lock);
      sweep(b, left, left === cd ? a.cd : left === gcd ? me.gcdMax : 8, left > me.gcdMax ? timeLabel(left) : '');
      // Flash when a real cooldown (not the global one) comes back.
      set(b, 'cooling', cd > 0, on => { if (!on && b.dataset.cooled) pulse(b, 'done'); b.dataset.cooled = on ? '1' : ''; });
      const r = use(match, playerId, key, { dry: true, target: castTarget(match, me, key, over) }), why = r.ok || match.prep > 0 ? '' : r.reason;
      const state = /range|close|sight/i.test(why) ? 'oor' : /Not enough/.test(why) ? 'nores' : why && !/Not ready|Already|moving/.test(why) ? 'dim' : '';
      set(b, 'state', state, x => { b.classList.remove('oor', 'nores', 'dim'); if (x) b.classList.add(x); });
    }

    // Loss of control, front and centre.
    let cc;
    for (const kind of CC_ORDER) if ((cc = me.auras.find(a => a.kind === kind))) break;
    let lock;
    if (!cc) for (const k in me.locks) if (me.locks[k] > 0) { lock = k; break; }
    show(loc, !!(cc || lock) && me.hp > 0);
    if (cc || lock) {
      const box = loc.firstElementChild;
      set(box, 'id', cc ? cc.key : 'lock-' + lock, () => {
        box.innerHTML = `${cc ? auraIcon(cc) : ICONS[SCHOOL_ICON[lock] ?? 'lock']}<div class="sweep"></div><b></b>`;
        delete cache.get(box).deg;
        pulse(loc, 'slam');
      });
      const left = cc ? cc.left : me.locks[lock];
      sweep(box, left, cc ? cc.duration : 8, '');
      text($('#loc-name'), cc ? cc.name : `${lock} locked`);
      text($('#loc-time'), left.toFixed(1));
    }

    // Suggested spell: a small prompt plus a glow on the button.
    const sug = hints ? hint(match, playerId) : null, slot = sug?.key ? bar.indexOf(sug.key) : -1;
    const hintEl = $('#hint');
    show(hintEl, !!sug);
    if (sug) {
      const [ic, kbd, label] = hintEl.children;
      set(ic, 'key', sug.key ?? '', k => ic.innerHTML = k ? ICONS[k] : '');
      show(kbd, !!keys[slot]);
      text(kbd, keys[slot] ? keyLabel(keys[slot]) : '');
      text(label, sug.text);
    }
    for (let i = 0; i < buttons.length; i++) if (buttons[i]) toggle(buttons[i], 'glow', i === slot);

    const hurting = lowHealth(low, me.hp / me.maxHp);
    if (hurting !== low) {
      low = hurting;
      if (low) shout({ text: 'Low health', kind: 'bad' });
    }
    toggle($('#vignette'), 'on', low);
    show($('#dead'), me.hp <= 0 && match.winner === null);
    if (surge) { show(surge, me.surge > 0); if (me.surge > 0) text(surge, `Surge ${me.surge.toFixed(1)}`); }
  }

  // A target off the screen gets an arrow at the edge, with its class badge.
  const arrow = $('#offscreen');
  cache.delete(arrow);
  cache.delete(arrow.firstElementChild);
  function pointAtTarget() {
    const u = match.units[me.target];
    let on = false, x = 0, y = 0, w = 1;
    if (u && u !== me && u.hp > 0 && visible(match, me, u)) {
      [x, y, w] = project(u.x, 2 + u.y, u.z);
      on = w <= 0 || x < 0 || y < 0 || x > innerWidth || y > innerHeight;
    }
    show(arrow, on);
    if (!on) return;
    const cx = innerWidth / 2, cy = innerHeight / 2;
    let dx = x - cx, dy = y - cy;
    if (w <= 0) { dx = -dx; dy = -dy; }
    const k = Math.min((cx - 70) / (Math.abs(dx) || 1), (cy - 120) / (Math.abs(dy) || 1));
    move(arrow, `translate(${(cx + dx * k) | 0}px,${(cy + dy * k) | 0}px)`);
    set(arrow, 'who', u.cls + (u.team === me.team), () => { arrow.lastElementChild.innerHTML = BADGES[u.cls]; arrow.classList.toggle('friend', u.team === me.team); });
    set(arrow.firstElementChild, 'turn', Math.round(Math.atan2(dy, dx) * 20) / 20, a => arrow.firstElementChild.style.transform = `rotate(${a}rad) translateX(30px)`);
  }

  // Two dash charges; the one recharging fills up.
  function dashPips() {
    show(dash, me.hp > 0);
    for (let i = 0; i < DASH.charges; i++) {
      const pip = dash.children[i], full = i < me.charges;
      toggle(pip, 'full', full);
      scale(pip.firstElementChild, full ? 1 : i === me.charges ? 1 - me.recharge / DASH.cooldown : 0);
    }
  }

  return {
    keys: () => keys,
    press,
    pressFocus,
    pressOther,
    kickFocus() { pressFocus(bar.indexOf(FOCUS_KICK[cls])); },
    // While binding, every key is swallowed so nothing moves or casts.
    bindKey(k) {
      if (!binding) return false;
      const r = bindPress(keys, hover, k, bar);
      if (r.exit) bindMode(false);
      else if (r.error) this.error(r.error);
      else if (r.keys) { setKeys(r.keys); saveKeys(cls, keys, page); }
      return true;
    },
    error(msg) { text($('#error'), msg); errorLeft = msg ? 1.4 : 0; },
    event(e) {
      const a = e.key && ABILITIES[e.key], own = e.src === playerId;
      const cc = e.type === 'aura' && match.units[e.tgt].auras.find(x => x.key === e.key);
      const big = callout(e, playerId, cc?.duration, mates.map(u => u.id));
      if (big) shout(big);
      if (e.type === 'gates') chat.hear('gates', match.time);
      else if (e.type === 'interrupt' && (own || e.tgt === playerId)) chat.hear(own ? 'gotKicked' : 'kickedThem', match.time);
      if (e.type === 'death') pulse($('#flash'), match.units[e.tgt].team === me.team ? 'died' : 'kill');
      if (e.type === 'damage') {
        const hurt = e.tgt === playerId;
        if (e.crit && match.units[e.src].team !== me.team) chat.hear('bigCrit', match.time);
        if (hurt && (e.crit || e.amount >= 1500)) pulse($('#flash'), 'hurt');
        if (e.absorbed && !e.amount) float('Absorb', '#cfe8ff', e.tgt, 'small');
        else float((hurt ? '−' : '') + e.amount + (e.crit ? '!' : ''), hurt ? '#ff5a48' : SCHOOL_COLOR[e.school] ?? (e.name === 'Melee' ? '#fff' : '#ffe45a'), e.tgt, hitClass(e));
        log(`${names[e.src]} → ${names[e.tgt]} · ${e.name} ${e.amount}${e.crit ? ' crit' : ''}${e.absorbed ? ` (${e.absorbed} absorbed)` : ''}`, hurt ? '#ff9a8a' : '#d8d4c8');
      } else if (e.type === 'heal') healed(e);
      else if (e.type === 'interrupt') {
        broke[e.tgt] = 1;
        float('INTERRUPTED', '#ffa040', e.tgt, 'crit');
        log(`${names[e.src]} interrupted ${names[e.tgt]} (${e.school})`, '#ffb060');
      } else if (e.type === 'ability') {
        seen[e.src].add(e.key);
        if (a.kick) log(`${names[e.src]} used ${a.name}`, '#ffd090');
        else if (e.key === 'trinket') { float('Trinket', '#ffd860', e.src, 'word'); log(`${names[e.src]} used Trinket`, '#ffd860'); }
      } else if (e.type === 'aura') {
        // Only loss of control floats; slows and bleeds show as icons on the frames.
        if (e.src !== e.tgt && CC_ORDER.includes(e.kind)) float(e.name, '#bfe8ff', e.tgt, 'word');
        if (e.kind !== 'hot' && e.kind !== 'form') log(`${names[e.tgt]} · ${e.name}`, '#9cc8ff');
      } else if (e.type === 'death') log(`${names[e.tgt]} has fallen`, '#ff8070');
      else if (e.type === 'dodge') float('Dodge', '#fff', e.tgt, 'word');
      else if (e.type === 'immune') float('Immune', '#fff', e.tgt, 'word');
      else if (e.type === 'reflect') { float('Reflected', '#d8d0ff', e.src, 'crit'); log('Spell reflected', '#d8d0ff'); }
      else if (e.type === 'fail' && own) this.error(e.reason);
      else if (e.type === 'gates') { this.error(''); fightLeft = 1.2; log('The gates are open', '#ffd35a'); }
    },
    update(dt) {
      if (match.winner !== null && !ended) { ended = true; chat.hear(match.winner === me.team ? 'lost' : 'won', match.time); }
      for (let i = 0; i < broke.length; i++) broke[i] -= dt;
      // Entering or leaving stealth swaps the bar at once (not while you are binding).
      if (!binding && pageOf(me) !== page) { turnPage(pageOf(me)); since = SLOW_STEP; }
      if ((since += dt) >= SLOW_STEP) { since = 0; panels(); }

      castBar(mycast, me, broke[playerId]);
      dashPips();

      clock = match.winner === null ? match.time : clock + dt;
      const line = chat.poll(clock);
      if (line) say(line);
      if (sayLeft > 0 && (sayLeft -= dt) <= 0) plates[speaker].say.textContent = '';
      // Arena countdown.
      const n = match.prep > 0 ? Math.ceil(match.prep) : 0;
      fightLeft -= dt;
      const big = n || (fightLeft > 0 ? 'FIGHT' : 0);
      if (big !== count) {
        count = big;
        const el = $('#countdown');
        show(el, !!big);
        if (big) { el.lastElementChild.textContent = big; el.classList.toggle('go', !n); pulse(el.lastElementChild, 'beat'); }
      }
      toggle(hud, 'prep', !!n);
      if (errorLeft > 0 && (errorLeft -= dt) <= 0) text($('#error'), '');

      // Where each nameplate wants to be, then lowest first, each pushed up clear of those below.
      const placed = [];
      for (let i = 0; i < plates.length; i++) {
        const u = match.units[i], p = plates[i];
        const [x, y, w] = project(u.x, 3.9 + u.y, u.z);
        // Your own health is in your frame, so only the others get a nameplate.
        p.on = i !== playerId && w > 0 && u.hp > 0 && visible(match, me, u) && x > 0 && x < innerWidth && y > 0 && y < innerHeight;
        show(p.el, p.on);
        p.x = x; p.y = y;
        if (p.on) placed.push(p);
      }
      placed.sort((a, b) => b.y - a.y);
      for (let i = 1; i < placed.length; i++) {
        const p = placed[i];
        for (let j = 0; j < i; j++) { const q = placed[j]; if (Math.abs(p.x - q.x) < 110 && Math.abs(p.y - q.y) < 40) p.y = q.y - 40; }
      }
      // One cast bar per unit: on the focus frame if it is your focus, else over its head, else on its frame.
      for (let i = 0; i < plates.length; i++) {
        const u = match.units[i], p = plates[i];
        if (!p.on) continue;
        move(p.el, `translate(${p.x | 0}px,${p.y | 0}px) translate(-50%,-70%)`);
        toggle(p.el, 'selected', me.target === i);
        toggle(p.el, 'focused', me.focus === i);
        scale(p.hp, u.hp / u.maxHp);
        castBar(p.cast, me.focus === i ? null : u, me.focus === i ? 0 : broke[i]);
        toggle(p.el, 'kickable', !!u.cast && u.team !== me.team && !!kickKey && u.cast.kickable);
      }
      const second = match.units[me.focus];
      castBar(focus.cast, second && second !== me && visible(match, me, second) ? second : null, second ? broke[second.id] : 0);
      const spare = (f, u) => {
        const show = u && u.id !== me.focus && !plates[u.id].on && visible(match, me, u);
        castBar(f.cast, show ? u : null, show ? broke[u.id] : 0);
      };
      party.forEach((f, i) => spare(f, mates[i]));
      arena.forEach((f, i) => spare(f, foes[i]));
      pointAtTarget();
      for (let i = 0; i < floats.length; i++) {
        const f = floats[i];
        f.age += dt;
        if (f.age >= 1.3) { f.d.remove(); floats.splice(i--, 1); continue; }
        const u = match.units[f.id], [x, y, w] = project(u.x, f.y + u.y, u.z);
        move(f.d, `translate(${(x + f.x) | 0}px,${(y - f.age * 55) | 0}px) translate(-50%,-50%)`);
        const o = w > 0 && (u.hp <= 0 || visible(match, me, u)) ? Math.max(0, Math.min(1, Math.round((2.6 - f.age * 2) * 20) / 20)) : 0;
        set(f.d, 'o', o, v => f.d.style.opacity = v);
      }
    },
  };
}
