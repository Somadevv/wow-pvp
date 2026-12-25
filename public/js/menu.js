// Main menu (play, spell book, controls) and the results screen.
import { ABILITIES, CLASSES } from './sim.js';
import { ICONS } from './icons.js';
import { PORTRAITS, EMBLEM, BACKDROP } from './art.js';
import { defaultKeys, loadKeys, keyLabel, barRows } from './controls.js';
import { facts, tooltip, showTip, hideTip } from './tooltip.js';
import { wasted, top, clock } from './stats.js';
import { bindPress, saveKeys, resetKeys } from './binds.js';
import { makeOpponent, cleanName, playerName, session } from './names.js';

const $ = s => document.querySelector(s);
const INFO = {
  rimecaller: { role: 'Ranged control caster', blurb: 'Freeze them, shatter them, never let them touch you.', stars: 2, tools: ['rimeLance', 'glacialRing', 'mooncalf', 'glacierTomb'] },
  ironsworn: { role: 'Armoured melee bruiser', blurb: 'Charge in, cripple their healing, finish the job.', stars: 1, tools: ['rush', 'cripplingStrike', 'gagStrike', 'mirrorGuard'] },
  rogue: { role: 'Stealth assassin', blurb: 'Open from the shadows, lock them down, vanish.', stars: 3, tools: ['stealth', 'cheapShot', 'kidneyShot', 'vanish'] },
};
const ORDER = ['rimecaller', 'ironsworn', 'rogue'];
const LEVELS = [['easy', 'Easy', 'slow reactions'], ['normal', 'Normal', 'a fair duel'], ['hard', 'Hard', 'kicks and fakes']];
const CAMERAS = [['classic', 'Classic', 'behind you'], ['lock', 'Lock', 'holds the enemy']];

export const record = () => {
  try { return { w: 0, l: 0, ...JSON.parse(localStorage.getItem('emberpit-record') ?? '{}') }; } catch { return { w: 0, l: 0 }; }
};
export function addResult(won) {
  const r = record();
  r[won ? 'w' : 'l']++;
  localStorage.setItem('emberpit-record', JSON.stringify(r));
}
const recordText = r => `<b>${r.w}</b> wins <i></i> <b>${r.l}</b> losses`;

export function createMenu(choice, { onStart, onCamera }) {
  $('#menu').style.backgroundImage = `url("${BACKDROP}")`;
  for (const el of document.querySelectorAll('.emblem-slot')) el.innerHTML = EMBLEM;

  $('.pick[data-pick="me"]').innerHTML = ORDER.map(id => {
    const c = CLASSES[id], i = INFO[id];
    return `<button data-v="${id}" class="card" style="--class:${c.color}">
      <span class="art">${PORTRAITS[id]}</span>
      <span class="info"><b>${c.name}</b><em>${i.role}</em><span class="blurb">${i.blurb}</span>
      <span class="tools">${i.tools.map(k => `<span class="icon" title="${ABILITIES[k].name}">${ICONS[k]}</span>`).join('')}</span>
      <span class="diff">Difficulty <u>${'◆'.repeat(i.stars)}<s>${'◆'.repeat(3 - i.stars)}</s></u></span></span></button>`;
  }).join('');
  $('.pick[data-pick="foe"]').innerHTML = ORDER.map(id => `<button data-v="${id}" class="foe-pick" style="--class:${CLASSES[id].color}"><span class="art">${PORTRAITS[id]}</span><b>${CLASSES[id].name}</b></button>`).join('');
  const options = list => list.map(([v, name, note]) => `<button data-v="${v}"><b>${name}</b><small>${note}</small></button>`).join('');
  $('.pick[data-pick="level"]').innerHTML = options(LEVELS);
  $('.pick[data-pick="camera"]').innerHTML = options(CAMERAS);

  const mark = () => {
    for (const row of document.querySelectorAll('.pick')) row.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === choice[row.dataset.pick]));
    $('#go small').textContent = `${CLASSES[choice.me].name} vs ${CLASSES[choice.foe].name}`;
  };

  // Spell book.
  let bookClass = choice.me, binding = false, hover = null;
  const tip = $('#booktip');
  function book() {
    const keys = loadKeys(bookClass), bar = CLASSES[bookClass].bar;
    $('#booktabs').innerHTML = ORDER.map(id => `<button data-c="${id}" style="--class:${CLASSES[id].color}" class="${id === bookClass ? 'on' : ''}">${CLASSES[id].name}</button>`).join('');
    $('#guide').className = bar.length > 12 ? 'dense' : '';
    $('#guide').innerHTML = (barRows(bookClass)?.flat() ?? bar).map(k => `<div class="spell" data-k="${k}"><span class="icon">${ICONS[k]}</span><span><b>${ABILITIES[k].name}<kbd>${keyLabel(keys[bar.indexOf(k)] ?? defaultKeys(bookClass)[0])}</kbd></b><small>${facts(k, bookClass).join(' · ')}</small><p>${ABILITIES[k].desc}</p></span></div>`).join('');
    $('#page-book').classList.toggle('binding', binding);
    for (const el of $('#guide').children) {
      el.classList.toggle('bind', binding && el.dataset.k === hover);
      el.onmouseenter = () => {
        if (!binding) return showTip(tip, el.firstElementChild, tooltip(el.dataset.k, bookClass));
        hover = el.dataset.k;
        for (const other of $('#guide').children) other.classList.toggle('bind', other === el);
      };
      el.onmouseleave = () => {
        hideTip(tip);
        if (binding) { hover = null; el.classList.remove('bind'); }
      };
    }
  }
  $('#booktabs').onclick = e => { const b = e.target.closest('button'); if (b) { bookClass = b.dataset.c; book(); } };

  function tab(name) {
    hideTip(tip);
    for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('on', b.dataset.tab === name);
    binding = name === 'keys';
    hover = null;
    const page = binding ? 'book' : name;
    for (const s of document.querySelectorAll('.page')) s.classList.toggle('on', s.id === 'page-' + page);
    if (page === 'book') book();
  }
  $('#bind-done').onclick = () => tab('play');
  $('#bind-reset').onclick = e => { e.currentTarget.blur(); resetKeys(bookClass); book(); };
  function bindMenuKey(e) {
    if (e.key === 'Shift' || e.repeat) return;
    const name = e.code.startsWith('Digit') ? e.code.slice(5) : e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : e.key.toLowerCase();
    const bar = CLASSES[bookClass].bar;
    const r = bindPress(loadKeys(bookClass), hover === null ? null : bar.indexOf(hover), e.shiftKey ? 'shift+' + name : name);
    if (r.exit) return tab('play');
    $('#bind-note').textContent = r.error ?? '';
    if (r.keys) { saveKeys(bookClass, r.keys); book(); }
  }
  $('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) tab(b.dataset.tab); };

  for (const row of document.querySelectorAll('.pick')) row.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    choice[row.dataset.pick] = b.dataset.v;
    if (row.dataset.pick === 'me') bookClass = choice.me;
    if (row.dataset.pick === 'camera') onCamera(); else localStorage.setItem('emberpit-' + row.dataset.pick, b.dataset.v);
    mark();
  };
  // Matchmaking: a short theatrical queue, then the match. The opponent is always a bot.
  let timers = [];
  const queuing = () => !$('#queue').classList.contains('hide');
  function cancel() {
    timers.forEach(clearTimeout);
    timers = [];
    session.pending = null;
    $('#queue').classList.add('hide');
  }
  function enter() {
    const foe = session.pending;
    cancel();
    session.pending = foe;
    onStart();
  }
  function queue() {
    if (queuing()) return;
    const foe = makeOpponent(choice.level), c = CLASSES[choice.foe], q = $('#queue');
    session.pending = foe;
    q.className = 'searching';
    q.style.setProperty('--class', c.color);
    $('#queue h3').textContent = 'Searching for an opponent';
    $('#queue .art').innerHTML = PORTRAITS[choice.foe];
    $('#queue b').textContent = foe.name;
    $('#queue p').textContent = `${c.name} · rating ${foe.rating} · computer bot`;
    timers = [
      setTimeout(() => { q.className = 'found'; $('#queue h3').textContent = 'Opponent found'; }, 1100 + Math.random() * 900),
      setTimeout(enter, 3600),
    ];
  }
  $('#go').onclick = () => { $('#go').blur(); queue(); };
  $('#queue-cancel').onclick = cancel;

  const nameBox = $('#player-name');
  nameBox.value = cleanName(localStorage.getItem('emberpit-name'));
  nameBox.oninput = () => localStorage.setItem('emberpit-name', cleanName(nameBox.value));
  nameBox.onchange = () => nameBox.value = cleanName(nameBox.value);
  // Typing a name must not trigger game shortcuts such as M for sound.
  nameBox.onkeydown = e => e.stopPropagation();

  // Capture phase, so Enter goes through the queue instead of straight into a match.
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || !api.open()) return;
    if (binding && !$('#menu').classList.contains('hide') && !queuing()) {
      e.preventDefault();
      e.stopPropagation();
      return bindMenuKey(e);
    }
    if (e.key === 'Escape' && queuing()) cancel();
    else if (e.key === 'Enter' && (queuing() || e.target.tagName !== 'BUTTON')) {
      e.preventDefault();
      e.stopPropagation();
      if (queuing()) enter(); else queue();
    }
  }, true);

  const api = {
    mark,
    show() {
      cancel();
      $('#results').classList.add('hide');
      $('#menu').classList.remove('hide');
      $('#record').innerHTML = recordText(record());
      tab('play');
      mark();
    },
    hide() {
      binding = false;
      timers.forEach(clearTimeout);
      timers = [];
      $('#queue').classList.add('hide');
      hideTip(tip);
      $('#menu').classList.add('hide');
      $('#results').classList.add('hide');
    },
    results({ won, time, stats, classes, level }) {
      const [me, foe] = stats, names = classes.map(c => CLASSES[c].name);
      const mine = playerName(), them = session.foe?.name ?? 'Enemy';
      const row = (label, a, b) => {
        const most = Math.max(a, b, 1);
        return `<tr><td class="you"><i style="width:${a / most * 100}%"></i><span>${a.toLocaleString('en-US')}</span></td><th>${label}</th><td class="them"><i style="width:${b / most * 100}%"></i><span>${b.toLocaleString('en-US')}</span></td></tr>`;
      };
      const sources = s => top(s).map(([n, v]) => `<li><span>${n}</span><b>${v.toLocaleString('en-US')}</b></li>`).join('') || '<li><span>Nothing landed</span></li>';
      const box = $('#results');
      box.classList.toggle('lost', !won);
      $('#verdict').textContent = won ? 'Victory' : 'Defeat';
      $('#summary').textContent = `${names[0]} vs ${names[1]} · ${them} (${session.foe?.rating ?? '—'}, ${level} bot) · ${clock(time)}`;
      $('#parting').textContent = session.parting ?? '';
      $('#score').innerHTML = `<tr class="head"><td><span class="art">${PORTRAITS[classes[0]]}</span>${mine}</td><th></th><td><span class="art">${PORTRAITS[classes[1]]}</span>${them}</td></tr>`
        + row('Damage done', me.damage, foe.damage) + row('Healing', me.healing, foe.healing) + row('Absorbed', me.absorbed, foe.absorbed)
        + row('Biggest hit', me.biggest, foe.biggest) + row('Interrupts landed', me.landed, foe.landed) + row('Interrupts wasted', wasted(me), wasted(foe));
      $('#breakdown').innerHTML = `<div><h4>Your top damage</h4><ul>${sources(me)}</ul></div><div><h4>What hit you</h4><ul>${sources(foe)}</ul></div>`;
      $('#tally').innerHTML = 'Record &nbsp; ' + recordText(record());
      box.classList.remove('hide');
    },
    open: () => !$('#menu').classList.contains('hide') || !$('#results').classList.contains('hide') || queuing(),
  };
  $('#again').onclick = () => { $('#again').blur(); queue(); };
  $('#setup').onclick = () => api.show();
  api.show();
  return api;
}
