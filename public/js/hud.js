// HTML overlay: unit frames, arena frame, action bar, cast bars, alerts and combat text.
import { ABILITIES, CLASSES, use, hidden } from './sim.js';
import { project } from './render.js';
import { ICONS } from './icons.js';
import { PORTRAITS } from './art.js';
import { hint } from './hint.js';
import { loadKeys, barRows, keyLabel } from './controls.js';
import { tooltip, showTip, hideTip } from './tooltip.js';
import { playerName, session, takeOpponent } from './names.js';
import { createChat } from './chat.js';
import { callout, hitClass, lowHealth } from './feel.js';
import { bindPress, saveKeys, resetKeys } from './binds.js';

const $ = s => document.querySelector(s);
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
// Restart a one-shot CSS animation (only used on rare events).
function pulse(el, name) {
  el.classList.remove(name);
  void el.offsetWidth;
  el.classList.add(name);
}

const iconHTML = key => `<div class="icon">${ICONS[key]}<div class="sweep"></div><b></b></div>`;
const timeLabel = s => s <= 0 ? '' : s >= 60 ? Math.ceil(s / 60) + 'm' : String(Math.ceil(s));
function sweep(el, left, total, label = timeLabel(left)) {
  const deg = left > 0 && total ? Math.round(Math.min(1, left / total) * 72) * 5 : 0;
  set(el, 'deg', deg, d => el.querySelector('.sweep').style.background = d ? `conic-gradient(transparent ${360 - d}deg,#000c ${360 - d}deg)` : 'none');
  text(el.querySelector('b'), label);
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

function buildFrame(el, tag) {
  cache.delete(el);
  el.innerHTML = `<div class="tag">${tag}</div>
    <div class="body"><div class="portrait"></div><div class="bars">
      <div class="bar hp"><u></u><i></i><span class="name"></span><span class="val"></span></div>
      <div class="bar res"><i></i><span class="val"></span></div>
    </div></div>
    <div class="pips"></div><div class="auras"></div>${CAST}`;
}

const AURA_ICON = { chilled: 'rimeLance', crippled: 'cripplingStrike', cripplingPoison: 'severTendon' };
const auraIcon = a => ICONS[AURA_ICON[a.key] ?? a.key] ?? ICONS[a.kind] ?? ICONS.debuff;
const HARM = ['stun', 'incap', 'fear', 'root', 'slow', 'dot', 'debuff', 'disarm'];
const PIPS = '<i></i>'.repeat(5);
function pips(el, u) {
  set(el, 'cls', u.cls === 'rogue', on => { el.innerHTML = on ? PIPS : ''; cache.get(el).n = undefined; });
  if (u.cls === 'rogue') set(el, 'n', u.combo, n => [...el.children].forEach((p, i) => p.classList.toggle('on', i < n)));
}
function auraRow(el, u) {
  set(el, 'sig', u.auras.map(a => a.key).join(), () => {
    el.innerHTML = u.auras.map(a => `<div class="icon ${HARM.includes(a.kind) ? 'harm' : 'help'}" title="${a.name}">${auraIcon(a)}<div class="sweep"></div><b></b></div>`).join('');
  });
  u.auras.forEach((a, i) => sweep(el.children[i], a.left > 99 ? 0 : a.left, a.duration));
}

function updateFrame(el, u, name, broke, unseen = false) {
  show(el, !!u);
  if (!u) return;
  toggle(el, 'unseen', unseen);
  const c = CLASSES[u.cls], q = s => el.querySelector(s);
  set(el, 'who', name + u.cls, () => {
    q('.portrait').innerHTML = PORTRAITS[u.cls];
    el.style.setProperty('--class', c.color);
    q('.bar.res').className = `bar res ${c.res}`;
  });
  const hp = q('.bar.hp'), res = q('.bar.res'), frac = u.hp / u.maxHp;
  text(hp.querySelector('.name'), name);
  scale(hp.querySelector('u'), frac);
  scale(hp.querySelector('i'), frac);
  text(hp.querySelector('.val'), `${(Math.ceil(u.hp / 100) / 10).toFixed(1)}k · ${Math.ceil(frac * 100)}%`);
  toggle(hp, 'low', frac > 0 && frac < 0.3);
  scale(res.querySelector('i'), u.res / u.maxRes);
  text(res.querySelector('.val'), String(Math.floor(u.res)));
  pips(q('.pips'), u);
  auraRow(q('.auras'), u);
  castBar(q('.cast'), unseen ? null : u, broke);
}

// Diminishing returns: what the next one of each kind of control will do.
const DR_ICON = { stun: 'stun', incap: 'mooncalf', fear: 'dreadRoar', root: 'glacialRing', charge: 'rush', opener: 'cheapShot', blind: 'blind' };
const DR_NEXT = ['', '½', '¼', '✕'];
function drRow(el, u) {
  const keys = Object.keys(u.dr);
  set(el, 'sig', keys.join(), () => el.innerHTML = keys.map(k => `<div class="dri" title="${k} diminishing returns">${iconHTML(DR_ICON[k] ?? 'stun')}<em></em></div>`).join(''));
  keys.forEach((k, i) => {
    const d = u.dr[k], box = el.children[i], n = Math.min(d.n, 3);
    set(box, 'n', n, v => { box.dataset.n = v; box.lastElementChild.textContent = DR_NEXT[v]; });
    sweep(box.firstElementChild, Math.min(d.left, 18), 18);
  });
}

// Arena frame cooldown tracker: trinket beside the frame, the rest once the enemy has used them.
function updateTracker(el, foe, seen) {
  const tr = el.querySelector('.trinket .icon'), left = foe.cooldowns.trinket ?? 0;
  sweep(tr, left, ABILITIES.trinket.cd, left > 0 ? String(Math.ceil(left)) : '');
  toggle(tr, 'ready', left <= 0);
  drRow(el.querySelector('.drs'), foe);
  const box = el.querySelector('.cds');
  const keys = [...seen].filter(k => k !== 'trinket' && ABILITIES[k].cd >= 5);
  set(box, 'sig', keys.join(), () => box.innerHTML = keys.map(iconHTML).join(''));
  keys.forEach((k, i) => {
    const cd = foe.cooldowns[k] ?? 0;
    sweep(box.children[i], cd, ABILITIES[k].cd);
    toggle(box.children[i], 'ready', cd <= 0);
  });
}

const SCHOOL_ICON = { frost: 'rimeLance', fire: 'cinderSnap', arcane: 'spellbreak' };
const CC_ORDER = ['stun', 'incap', 'fear', 'root'];
const SCHOOL_COLOR = { frost: '#9fe4ff', fire: '#ffb050', arcane: '#e0a8ff', nature: '#9fff80' };

export function createHud(match, playerId, { onSelect, onFocus, onError, onPress, level = localStorage.getItem('emberpit-level') }) {
  const cls = match.units[playerId].cls, bar = CLASSES[cls].bar;
  const keys = loadKeys(cls), rows = barRows(cls);
  const hud = $('#hud');
  hud.classList.toggle('two-rows', !!rows);

  const opp = takeOpponent(level), myName = playerName(), chat = createChat();
  const nameOf = id => id === playerId ? myName : opp.name;
  buildFrame($('#me'), '');
  buildFrame($('#tgt'), 'Target');
  buildFrame($('#focus'), 'Focus');
  buildFrame($('#arena1'), `Arena 1 · ${opp.rating} · bot`);
  $('#arena1').insertAdjacentHTML('beforeend', `<div class="side"><div class="drs"></div><div class="trinket">${iconHTML('trinket')}</div></div><div class="cds"></div>`);
  cache.delete($('#combo'));
  $('#combo').innerHTML = '';
  $('#log').innerHTML = '';
  $('#chat').innerHTML = '';
  $('#callout').innerHTML = '';
  $('#plates').innerHTML = '';
  for (const id of ['#arena1', '#tgt', '#focus']) $(id).onclick = e => (e.shiftKey ? onFocus : onSelect)();

  const actions = $('#actions'), tip = $('#tip');
  hideTip(tip);
  actions.innerHTML = bar.map(k => `<div class="slot">${iconHTML(k).replace('<b></b>', '<b></b><small></small>')}<em>${ABILITIES[k].name}</em></div>`).join('');
  const buttons = [...actions.querySelectorAll('.icon')];
  // Move the slots into row containers (the rogue has two); buttons stay in bar order.
  const slots = [...actions.children];
  actions.replaceChildren(...(rows ?? [bar]).map(row => {
    const d = document.createElement('div');
    d.className = 'barrow';
    d.append(...row.map(k => slots[bar.indexOf(k)]));
    return d;
  }));
  let binding = false, hover = null;
  const labels = () => buttons.forEach((b, i) => b.querySelector('small').textContent = keyLabel(keys[i]));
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
    bindbar.firstElementChild.textContent = on ? 'Done' : 'Key bindings';
  }
  bindMode(false);
  function setKeys(next) {
    keys.splice(0, keys.length, ...next);
    labels();
  }
  bindbar.onclick = e => {
    const what = e.target.dataset.do;
    if (!what) return;
    e.target.blur();
    if (what === 'toggle') bindMode(!binding);
    else setKeys(resetKeys(cls));
  };
  buttons.forEach((b, i) => {
    b.onclick = () => { if (binding) return select(i); onPress(i); press(i); };
    b.oncontextmenu = e => { e.preventDefault(); if (!binding) bindMode(true); select(i); };
    b.onmouseenter = () => {
      if (binding) select(i);
      showTip(tip, b, tooltip(bar[i], cls) + `<small>${binding ? 'Press a key to bind it' : 'Two-finger click to change its key'}</small>`);
    };
    b.onmouseleave = () => { if (binding) select(null); hideTip(tip); };
  });

  function press(i) {
    const r = use(match, playerId, bar[i]);
    if (!r.ok) onError(r.reason);
    buttons[i].classList.remove('pressed', 'denied');
    pulse(buttons[i], r.ok ? 'pressed' : 'denied');
    onSelect(true);
  }

  const plates = match.units.map(u => {
    const d = document.createElement('div'), mine = u.id === playerId;
    d.className = 'plate ' + (mine ? 'friend' : 'foe');
    d.innerHTML = `<div class="say"></div><div class="who" style="--class:${CLASSES[u.cls].color}">${nameOf(u.id)}</div><div class="hpb"><i></i></div>${mine ? '' : CAST}`;
    $('#plates').appendChild(d);
    return d;
  });

  let floats = [], lines = [], errorLeft = 0, nFloat = 0, count = -1, fightLeft = 0, sayLeft = 0, low = false, clock = 0;
  const seen = new Set(), broke = [0, 0];
  function float(str, color, id, kind = '') {
    const d = document.createElement('div');
    // The outer element is moved every frame; the inner one carries the pop animation.
    d.className = 'float ' + kind; d.appendChild(document.createElement('span')).textContent = str; d.style.color = color;
    $('#plates').appendChild(d);
    const young = floats.filter(f => f.id === id && f.age < 0.45).length;
    floats.push({ d, id, age: 0, x: [0, 46, -46, 24, -24][nFloat++ % 5], y: 3.6 + young * 0.5 });
    if (floats.length > 24) floats.shift().d.remove();
  }
  function log(str, color = '#ddd') {
    lines.push(`<div style="color:${color}">${str}</div>`);
    lines = lines.slice(-6);
    $('#log').innerHTML = lines.join('');
  }
  function shout({ text: str, sub: note, kind }) {
    const el = $('#callout'), d = document.createElement('div');
    d.className = kind;
    d.appendChild(document.createElement('b')).textContent = str;
    if (note) d.appendChild(document.createElement('small')).textContent = note;
    el.replaceChildren(d);
  }
  function say({ text: str, emote }) {
    const line = emote ? `${opp.name} ${str}` : `[${opp.name}]: ${str}`;
    session.parting = line;
    const d = document.createElement('div');
    d.className = emote ? 'emote' : '';
    d.textContent = line;
    const box = $('#chat');
    box.appendChild(d);
    while (box.children.length > 3) box.firstChild.remove();
    if (!emote) { plates[1 - playerId].querySelector('.say').textContent = str; sayLeft = 3.5; }
  }

  return {
    keys: () => keys,
    press,
    // While binding, every key is swallowed so nothing moves or casts.
    bindKey(k) {
      if (!binding) return false;
      const r = bindPress(keys, hover, k);
      if (r.exit) bindMode(false);
      else if (r.error) this.error(r.error);
      else if (r.keys) { setKeys(r.keys); saveKeys(cls, keys); }
      return true;
    },
    error(msg) { text($('#error'), msg); errorLeft = msg ? 1.4 : 0; },
    event(e) {
      const a = e.key && ABILITIES[e.key], mine = e.src === playerId;
      const cc = e.type === 'aura' && match.units[e.tgt].auras.find(x => x.key === e.key);
      const big = callout(e, playerId, cc?.duration);
      if (big) shout(big);
      if (e.type === 'gates') chat.hear('gates', match.time);
      else if (e.type === 'interrupt') chat.hear(mine ? 'gotKicked' : 'kickedThem', match.time);
      else if (e.type === 'death') chat.hear(e.tgt === playerId ? 'won' : 'lost', match.time);
      if (e.type === 'death') pulse($('#flash'), e.tgt === playerId ? 'died' : 'kill');
      if (e.type === 'damage') {
        const hurt = e.tgt === playerId;
        if (e.crit && !mine) chat.hear('bigCrit', match.time);
        if (hurt && (e.crit || e.amount >= 1500)) pulse($('#flash'), 'hurt');
        if (e.absorbed && !e.amount) float('Absorb', '#cfe8ff', e.tgt, 'small');
        else float((hurt ? '−' : '') + e.amount + (e.crit ? '!' : ''), hurt ? '#ff5a48' : SCHOOL_COLOR[e.school] ?? (e.name === 'Melee' ? '#fff' : '#ffe45a'), e.tgt, hitClass(e));
        log(`${nameOf(e.src)} · ${e.name} ${e.amount}${e.crit ? ' crit' : ''}${e.absorbed ? ` (${e.absorbed} absorbed)` : ''}`, hurt ? '#ff9a8a' : '#d8d4c8');
      } else if (e.type === 'heal') float('+' + e.amount, '#6f6', e.tgt, 'small');
      else if (e.type === 'interrupt') {
        broke[e.tgt] = 1;
        float('INTERRUPTED', '#ffa040', e.tgt, 'crit');
        log(`${nameOf(e.src)} interrupted ${e.school} magic`, '#ffb060');
      } else if (e.type === 'ability') {
        if (!mine) seen.add(e.key);
        if (a.kick) log(`${nameOf(e.src)} used ${a.name}`, '#ffd090');
        else if (e.key === 'trinket') float('Trinket', '#ffd860', e.src, 'word');
      } else if (e.type === 'aura') {
        // Only loss of control floats; slows and bleeds show as icons on the frames.
        if (e.src !== e.tgt && CC_ORDER.includes(e.kind)) float(e.name, '#bfe8ff', e.tgt, 'word');
        log(`${nameOf(e.tgt)} · ${e.name}`, '#9cc8ff');
      } else if (e.type === 'dodge') float('Dodge', '#fff', e.tgt, 'word');
      else if (e.type === 'immune') float('Immune', '#fff', e.tgt, 'word');
      else if (e.type === 'reflect') { float('Reflected', '#d8d0ff', e.src, 'crit'); log('Spell reflected', '#d8d0ff'); }
      else if (e.type === 'fail' && mine) this.error(e.reason);
      else if (e.type === 'gates') { this.error(''); fightLeft = 1.2; log('The gates are open', '#ffd35a'); }
    },
    update(dt, { target, focus }) {
      const me = match.units[playerId], foe = match.units[1 - playerId], unseen = hidden(me, foe);
      const foeName = opp.name;
      broke[0] -= dt; broke[1] -= dt;
      updateFrame($('#me'), me, myName, broke[me.id]);
      updateFrame($('#tgt'), target && !unseen ? foe : null, foeName, broke[foe.id]);
      updateFrame($('#focus'), focus && !unseen ? foe : null, foeName, broke[foe.id]);
      updateFrame($('#arena1'), foe, unseen ? 'Stealthed' : foeName, broke[foe.id], unseen);
      pips($('#combo'), me);
      updateTracker($('#arena1'), foe, seen);
      castBar($('#mycast'), me, broke[me.id]);

      const kickKey = bar.find(k => ABILITIES[k].kick);
      toggle($('#arena1'), 'kickable', !!foe.cast && !unseen && use(match, playerId, kickKey, { dry: true }).ok);

      buttons.forEach((b, i) => {
        const key = bar[i], a = ABILITIES[key], cd = me.cooldowns[key] ?? 0;
        const gcd = a.offGcd ? 0 : me.gcd, locked = me.locks[a.school] ?? 0;
        const lock = a.cast || me.resType === 'mana' ? locked : 0;
        const left = Math.max(cd, gcd, lock);
        sweep(b, left, left === cd ? a.cd : left === gcd ? me.gcdMax : 8, left > me.gcdMax ? timeLabel(left) : '');
        // Flash when a real cooldown (not the global one) comes back.
        set(b, 'cooling', cd > 0, on => { if (!on && b.dataset.cooled) pulse(b, 'done'); b.dataset.cooled = on ? '1' : ''; });
        const r = use(match, playerId, key, { dry: true }), why = r.ok || match.prep > 0 ? '' : r.reason;
        const state = /range|close|sight/i.test(why) ? 'oor' : /Not enough/.test(why) ? 'nores' : why && !/Not ready|Already|moving/.test(why) ? 'dim' : '';
        set(b, 'state', state, x => { b.classList.remove('oor', 'nores', 'dim'); if (x) b.classList.add(x); });
      });

      // Loss of control, front and centre.
      const cc = CC_ORDER.map(kind => me.auras.find(a => a.kind === kind)).find(Boolean);
      const lock = !cc && Object.entries(me.locks).find(([, v]) => v > 0);
      const loc = $('#loc');
      show(loc, !!(cc || lock) && me.hp > 0);
      if (cc || lock) {
        const box = loc.firstElementChild;
        set(box, 'id', cc ? cc.key : 'lock-' + lock[0], () => {
          box.innerHTML = `${cc ? auraIcon(cc) : ICONS[SCHOOL_ICON[lock[0]] ?? 'lock']}<div class="sweep"></div><b></b>`;
          delete cache.get(box).deg;
          pulse(loc, 'slam');
        });
        const left = cc ? cc.left : lock[1];
        sweep(box, left, cc ? cc.duration : 8, '');
        text($('#loc-name'), cc ? cc.name : `${lock[0]} locked`);
        text($('#loc-time'), left.toFixed(1));
      }

      clock = match.winner === null ? match.time : clock + dt;
      const line = chat.poll(clock);
      if (line) say(line);
      if (sayLeft > 0 && (sayLeft -= dt) <= 0) plates[1 - playerId].querySelector('.say').textContent = '';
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

      // Suggested spell: a small prompt plus a glow on the button.
      const sug = hint(match, playerId), slot = sug?.key ? bar.indexOf(sug.key) : -1;
      const hintEl = $('#hint');
      show(hintEl, !!sug);
      if (sug) {
        const [ic, kbd, label] = hintEl.children;
        set(ic, 'key', sug.key ?? '', k => ic.innerHTML = k ? ICONS[k] : '');
        show(kbd, !!keys[slot]);
        text(kbd, keys[slot] ? keyLabel(keys[slot]) : '');
        text(label, sug.text);
      }
      buttons.forEach((b, i) => toggle(b, 'glow', i === slot));
      const hurting = lowHealth(low, me.hp / me.maxHp);
      if (hurting !== low) {
        low = hurting;
        if (low) shout({ text: 'Low health', kind: 'bad' });
      }
      toggle($('#vignette'), 'on', low);
      if (errorLeft > 0 && (errorLeft -= dt) <= 0) text($('#error'), '');

      match.units.forEach((u, i) => {
        const [x, y, w] = project(u.x, 3.9 + u.y, u.z), p = plates[i];
        // Your own health is in your frame, so only the enemy gets a nameplate.
        show(p, i !== playerId && w > 0 && u.hp > 0 && !unseen);
        p.style.transform = `translate(${x | 0}px,${y | 0}px) translate(-50%,-70%)`;
        scale(p.querySelector('.hpb i'), u.hp / u.maxHp);
        if (i !== playerId) castBar(p.querySelector('.cast'), u, broke[u.id]);
      });
      floats = floats.filter(f => {
        f.age += dt;
        const u = match.units[f.id], [x, y, w] = project(u.x, f.y, u.z);
        f.d.style.transform = `translate(${(x + f.x) | 0}px,${(y - f.age * 55) | 0}px) translate(-50%,-50%)`;
        f.d.style.opacity = w > 0 && !(f.id !== playerId && unseen) ? Math.max(0, Math.min(1, 2.6 - f.age * 2)) : 0;
        if (f.age < 1.3) return true;
        f.d.remove();
        return false;
      });
    },
  };
}
