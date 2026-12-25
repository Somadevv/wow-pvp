// HTML overlay: unit frames, action bar, cast bars, combat text.
import { ABILITIES, CLASSES, use } from './sim.js';
import { project } from './render.js';
import { ICONS } from './icons.js';
import { hint } from './hint.js';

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

// Same slots on both classes: 1-5 attacks, E Q R control, F C defence, V trinket.
const DEFAULT_KEYS = {
  rimecaller: ['1', '2', '3', '4', '5', 'q', 'e', 'r', 'f', 'c', 'v'],
  ironsworn: ['1', '2', '3', '4', '5', 'q', 'e', 'r', 'f', 'c', 'v'],
};

function iconHTML(key) {
  return `<div class="icon">${ICONS[key]}<div class="sweep"></div><b></b></div>`;
}
function sweep(el, left, total, label = left > 0 ? String(Math.ceil(left)) : '') {
  const deg = left > 0 && total ? Math.round(Math.min(1, left / total) * 72) * 5 : 0;
  set(el, 'deg', deg, d => el.querySelector('.sweep').style.background = d ? `conic-gradient(transparent ${360 - d}deg,#000c ${360 - d}deg)` : 'none');
  text(el.querySelector('b'), label);
}

function buildFrame(el, tag) {
  el.innerHTML = `<div class="tag">${tag}</div><div class="row"><div class="portrait"></div><div class="bars"><div class="name"></div>
    <div class="bar hp"><i></i><span></span></div><div class="bar res"><i></i><span></span></div></div></div>
    <div class="auras"></div><div class="dr"></div><div class="icons"></div><div class="cast"><i></i><span></span></div>`;
}
function fillBar(bar, v, label) {
  const w = Math.round(v * 500) / 5;
  set(bar, 'w', w, x => bar.firstElementChild.style.width = x + '%');
  text(bar.lastElementChild, label);
}
function castBar(el, u) {
  const c = u.cast;
  set(el, 'vis', c ? 'visible' : 'hidden', x => el.style.visibility = x);
  if (!c) return;
  const p = c.channel ? c.left / c.total : 1 - c.left / c.total;
  el.firstElementChild.style.width = (p * 100).toFixed(1) + '%';
  text(el.lastElementChild, `${ABILITIES[c.key].name}  ${c.left.toFixed(1)}`);
}
const AURA_ICON = { chilled: 'rimeLance', crippled: 'cripplingStrike' };
const AURA_STYLE = {
  stun: ['💫', '#806020'], incap: ['🐑', '#a060a0'], fear: ['☠', '#5a2a5a'], root: ['❉', '#2a70a0'], slow: ['🐌', '#306080'],
  absorb: ['⬡', '#60a0c0'], reflect: ['◈', '#7a7a9a'], dot: ['🩸', '#801818'], hot: ['✚', '#2a7a3a'], tomb: ['⬢', '#70b0d0'],
  disarm: ['✋', '#555'], buff: ['▲', '#3a6a3a'], pet: ['💧', '#2a80a0'], debuff: ['▼', '#8a2a2a'],
};
function auraRow(el, u) {
  set(el, 'sig', u.auras.map(a => a.key).join(), () => {
    el.innerHTML = u.auras.map(a => { const [g, c] = AURA_STYLE[a.kind];
      return `<div class="icon" title="${a.name}" style="background:${c}">${ICONS[AURA_ICON[a.key] ?? a.key] ?? g}<b></b></div>`; }).join('');
  });
  u.auras.forEach((a, i) => text(el.children[i].querySelector('b'), String(Math.ceil(a.left))));
}
const drText = u => Object.entries(u.dr).map(([k, v]) => `${k} DR ${['', '½', '¼', 'immune'][Math.min(v.n, 3)]} ${Math.ceil(v.left)}s`).join(' · ');

function updateFrame(el, u, name) {
  show(el, !!u);
  el.classList.toggle('none', !u);
  if (!u) return;
  const c = CLASSES[u.cls], q = s => el.querySelector(s);
  set(el, 'who', name + u.cls, () => {
    q('.portrait').textContent = u.cls === 'rimecaller' ? '❄' : '⚔';
    q('.portrait').style.background = c.color;
    q('.name').textContent = `${name} · ${c.name}`;
    q('.name').style.color = c.color;
    q('.bar.res').className = `bar res ${c.res}`;
  });
  fillBar(q('.bar.hp'), u.hp / u.maxHp, `${Math.ceil(u.hp)} / ${u.maxHp}`);
  fillBar(q('.bar.res'), u.res / u.maxRes, String(Math.floor(u.res)));
  auraRow(q('.auras'), u);
  text(q('.dr'), drText(u));
  castBar(q('.cast'), u);
}

// Arena frame cooldown tracker: an ability appears once the enemy has used it.
function updateTracker(el, foe, seen) {
  const box = el.querySelector('.icons');
  const keys = ['trinket', ...[...seen].filter(k => k !== 'trinket' && ABILITIES[k].cd >= 6)];
  set(box, 'sig', keys.join(), () => box.innerHTML = keys.map(iconHTML).join(''));
  box.style.flexWrap = 'wrap';
  keys.forEach((k, i) => sweep(box.children[i], foe.cooldowns[k] ?? 0, ABILITIES[k].cd));
}

export function createHud(match, playerId, { onSelect, onFocus, onError, onPress }) {
  const cls = match.units[playerId].cls, bar = CLASSES[cls].bar, storeKey = 'emberpit-keys2-' + cls;
  let keys = bar.map((_, i) => DEFAULT_KEYS[cls][i]);
  try { const saved = JSON.parse(localStorage.getItem(storeKey)); if (saved?.length === bar.length) keys = saved; } catch { /* keep defaults */ }

  buildFrame($('#me'), '');
  buildFrame($('#tgt'), 'TARGET');
  buildFrame($('#focus'), 'FOCUS');
  buildFrame($('#arena1'), 'ARENA 1');
  $('#log').innerHTML = '';
  $('#plates').innerHTML = '';
  for (const id of ['#arena1', '#tgt', '#focus']) $(id).onclick = e => (e.shiftKey ? onFocus : onSelect)();

  const actions = $('#actions'), tip = $('#tip');
  actions.innerHTML = bar.map(k => `<div class="slot">${iconHTML(k).replace('<div class="sweep">', '<small></small><div class="sweep">')}<em>${ABILITIES[k].name}</em></div>`).join('');
  const buttons = [...actions.querySelectorAll('.icon')];
  let binding = null;
  const labels = () => buttons.forEach((b, i) => b.querySelector('small').textContent = keys[i].toUpperCase());
  labels();
  buttons.forEach((b, i) => {
    const a = ABILITIES[bar[i]];
    b.onclick = () => { onPress(i); press(i); };
    b.oncontextmenu = e => { e.preventDefault(); buttons[binding]?.classList.remove('bind'); binding = i; b.classList.add('bind'); onError('Press a new key for ' + a.name); };
    b.onmouseenter = () => {
      const bits = [a.cost ? `${a.cost} ${CLASSES[cls].res}` : null, a.cast ? `${a.cast}s cast` : a.channel ? 'channelled' : 'instant',
        a.cd ? `${a.cd}s cooldown` : null, a.self ? null : `${a.range} yd`].filter(Boolean);
      tip.innerHTML = `<b style="color:#ffd35a">${a.name}</b><br><span style="color:#aaa">${bits.join(' · ')}</span><br>${a.desc}`;
      const r = b.getBoundingClientRect();
      tip.style.cssText = `display:block;left:${r.left + r.width / 2}px;top:${r.top - 8}px`;
    };
    b.onmouseleave = () => tip.style.display = 'none';
  });

  function press(i) {
    const r = use(match, playerId, bar[i]);
    if (!r.ok) onError(r.reason);
    onSelect(true);
  }

  const plates = match.units.map(u => {
    const d = document.createElement('div');
    d.className = 'plate';
    d.innerHTML = `<div style="color:${u.id === playerId ? '#8aff8a' : '#ff6a5a'}">${u.id === playerId ? 'You' : 'Enemy'}</div><div class="bar hp"><i></i></div><div class="cast"><i></i><span></span></div>`;
    $('#plates').appendChild(d);
    return d;
  });

  let floats = [], lines = [], errorLeft = 0;
  const seen = new Set();
  function float(str, color, id, big) {
    const d = document.createElement('div');
    d.className = 'float'; d.textContent = str; d.style.color = color;
    if (big) d.style.fontSize = '32px';
    $('#plates').appendChild(d);
    floats.push({ d, id, age: 0, y: 4.4 + floats.filter(f => f.id === id && f.age < 0.6).length * 0.9 });
  }
  function log(str, color = '#ddd') {
    lines.push(`<span style="color:${color}">${str}</span>`);
    lines = lines.slice(-7);
    $('#log').innerHTML = lines.join('<br>');
  }
  const who = id => id === playerId ? 'You' : 'Enemy';

  return {
    keys: () => keys,
    press,
    bindKey(k) {
      if (binding === null) return false;
      if (k !== 'escape') {
        const other = keys.indexOf(k);
        if (other >= 0) keys[other] = keys[binding];
        keys[binding] = k;
        localStorage.setItem(storeKey, JSON.stringify(keys));
        labels();
      }
      buttons[binding].classList.remove('bind');
      binding = null;
      return true;
    },
    error(msg) { text($('#error'), msg); errorLeft = 1.4; },
    event(e) {
      const a = e.key && ABILITIES[e.key], mine = e.src === playerId;
      if (e.type === 'damage') {
        if (e.tgt !== playerId || e.src !== playerId) float(e.absorbed && !e.amount ? 'Absorb' : e.amount + (e.crit ? '!' : ''), e.tgt === playerId ? '#ff6050' : '#fff26a', e.tgt, e.crit);
        log(`${who(e.src)}: ${e.name} hits for ${e.amount}${e.absorbed ? ` (${e.absorbed} absorbed)` : ''}`, e.tgt === playerId ? '#f99' : '#ddd');
      } else if (e.type === 'heal') float('+' + e.amount, '#5f5', e.tgt);
      else if (e.type === 'interrupt') { float('Interrupted!', '#ff9040', e.tgt, true); log(`${who(e.src)} interrupted the ${e.school} school.`, '#fa6'); }
      else if (e.type === 'ability') {
        if (!mine) seen.add(e.key);
        if (a.kick) log(`${who(e.src)} used ${a.name}.`, '#fc8');
        else if (e.key === 'trinket') float('Sigil!', '#fd6', e.src);
      } else if (e.type === 'aura') { if (e.src !== e.tgt) float(e.name, '#9ef', e.tgt); log(`${who(e.tgt)}: ${e.name}`, '#9cf'); }
      else if (e.type === 'immune') float('Immune', '#fff', e.tgt);
      else if (e.type === 'reflect') { float('Reflected!', '#ccf', e.src, true); log('Spell reflected.', '#ccf'); }
      else if (e.type === 'fail' && mine) this.error(e.reason);
      else if (e.type === 'gates') { this.error(''); log('The gates are open!', '#ffd35a'); }
    },
    update(dt, { target, focus }) {
      const me = match.units[playerId], foe = match.units[1 - playerId];
      updateFrame($('#me'), me, 'You');
      updateFrame($('#tgt'), target ? foe : null, 'Enemy');
      updateFrame($('#focus'), focus ? foe : null, 'Enemy');
      updateFrame($('#arena1'), foe, 'Enemy');
      updateTracker($('#arena1'), foe, seen);
      castBar($('#mycast'), me);

      buttons.forEach((b, i) => {
        const key = bar[i], a = ABILITIES[key], cd = me.cooldowns[key] ?? 0;
        const gcd = a.offGcd ? 0 : me.gcd, locked = me.locks[a.school] ?? 0;
        const left = Math.max(cd, gcd, a.cast || me.resType === 'mana' ? locked : 0);
        sweep(b, left, left === cd ? a.cd : left === gcd ? 1.5 : 8, left > 1.5 ? String(Math.ceil(left)) : '');
        const r = use(match, playerId, key, { dry: true });
        set(b, 'dim', !r.ok && !/Not ready|Already|moving/.test(r.reason), x => b.classList.toggle('dim', x));
      });

      const cc = me.auras.find(a => ['stun', 'incap', 'fear', 'root'].includes(a.kind));
      const lock = Object.entries(me.locks).find(([, v]) => v > 0);
      text($('#alert'), match.prep > 0 ? `Arena begins in ${Math.ceil(match.prep)}`
        : cc ? `${cc.name.toUpperCase()}  ${cc.left.toFixed(1)}s`
          : lock ? `${lock[0].toUpperCase()} LOCKED  ${lock[1].toFixed(1)}s` : '');
      set($('#alert'), 'col', match.prep > 0 ? '#ffd35a' : '#ff6a50', c => $('#alert').style.color = c);
      const tip = hint(match, playerId), slot = tip?.key ? bar.indexOf(tip.key) : -1;
      text($('#hint'), tip ? (slot >= 0 ? `[${keys[slot].toUpperCase()}]  ` : '') + tip.text : '');
      buttons.forEach((b, i) => set(b, 'glow', i === slot, x => b.classList.toggle('glow', x)));
      if ((errorLeft -= dt) <= 0) text($('#error'), '');

      match.units.forEach((u, i) => {
        const [x, y, w] = project(u.x, 4.6 + u.y, u.z), p = plates[i];
        show(p, w > 0);
        p.style.transform = `translate(${x | 0}px,${(y - 26) | 0}px)`;
        set(p, 'w', Math.round(u.hp / u.maxHp * 100), v => p.querySelector('.bar i').style.width = v + '%');
        castBar(p.querySelector('.cast'), u);
      });
      floats = floats.filter(f => {
        f.age += dt;
        const u = match.units[f.id], [x, y, w] = project(u.x, f.y, u.z);
        f.d.style.transform = `translate(${x | 0}px,${(y - f.age * 45) | 0}px) translate(-50%,-50%)`;
        f.d.style.opacity = w > 0 ? Math.min(1, 2.4 - f.age * 1.7) : 0;
        if (f.age < 1.4) return true;
        f.d.remove();
        return false;
      });
    },
  };
}
