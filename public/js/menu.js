// Main menu (play, spell book, controls) and the results screen.
import { ABILITIES, CLASSES } from './sim.js';
import { ICONS } from './icons.js';
import { PORTRAITS, EMBLEM, BACKDROP } from './art.js';
import { loadKeys, keyLabel, barRows, pagesOf } from './controls.js';
import { facts, tooltip, showTip, hideTip } from './tooltip.js';
import { wasted, top, clock } from './stats.js';
import { bindPress, saveKeys, resetKeys } from './binds.js';
import { cleanName, playerName, session } from './names.js';
import { MAPS } from './maps.js';

const $ = s => document.querySelector(s);
const INFO = {
  rimecaller: { role: 'Ranged control caster', blurb: 'Freeze them, shatter them, never let them touch you.', stars: 2, tools: ['rimeLance', 'glacialRing', 'mooncalf', 'glacierTomb'] },
  ironsworn: { role: 'Armoured melee bruiser', blurb: 'Charge in, cripple their healing, finish the job.', stars: 1, tools: ['rush', 'cripplingStrike', 'gagStrike', 'mirrorGuard'] },
  druid: { role: 'Restoration shapeshifter', blurb: 'Keep your team alive; turn bear, cat or stag.', stars: 3, tools: ['rejuvenation', 'swiftmend', 'cyclone', 'bearForm'] },
  rogue: { role: 'Stealth assassin', blurb: 'Open from the shadows, lock them down, vanish.', stars: 3, tools: ['stealth', 'cheapShot', 'kidneyShot', 'vanish'] },
};
const ORDER = ['rimecaller', 'ironsworn', 'rogue', 'druid'];
const LEVELS = [['easy', 'Easy', 'slow reactions'], ['normal', 'Normal', 'a fair duel'], ['hard', 'Hard', 'kicks and fakes']];
const MODES = [['1v1', '1 v 1', 'a duel'], ['2v2', '2 v 2', 'one teammate']];
const MAP_LIST = [...Object.entries(MAPS).map(([id, m]) => [id, m.name, m.note]), ['random', 'Random', 'surprise me']];

export const record = () => {
  try { return { w: 0, l: 0, ...JSON.parse(localStorage.getItem('emberpit-record') ?? '{}') }; } catch { return { w: 0, l: 0 }; }
};
export function addResult(won) {
  const r = record();
  r[won ? 'w' : 'l']++;
  localStorage.setItem('emberpit-record', JSON.stringify(r));
}
const recordText = r => `<b>${r.w}</b> wins <i></i> <b>${r.l}</b> losses`;

export function createMenu(choice, { onStart, onVendor, wallet, title }) {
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
  const small = ORDER.map(id => `<button data-v="${id}" class="foe-pick" style="--class:${CLASSES[id].color}"><span class="art">${PORTRAITS[id]}</span><b>${CLASSES[id].name}</b></button>`).join('');
  for (const who of ['mate', 'foe', 'foe2']) $(`.pick[data-pick="${who}"]`).innerHTML = small;
  const options = list => list.map(([v, name, note]) => `<button data-v="${v}"><b>${name}</b><small>${note}</small></button>`).join('');
  $('.pick[data-pick="mode"]').innerHTML = options(MODES);
  $('.pick[data-pick="level"]').innerHTML = options(LEVELS);
  $('.pick[data-pick="map"]').innerHTML = options(MAP_LIST);
  $('.pick[data-pick="matchup"]').innerHTML = options([['random', 'Random', 'new classes every match'], ['choose', 'Choose', 'fix both sides']]);
  $('.pick[data-pick="hints"]').innerHTML = options([['on', 'Prompts on', 'suggests a spell'], ['off', 'Prompts off', 'no suggestions']]);
  $('.pick[data-pick="touch"]').innerHTML = options([['auto', 'Auto', 'on phones and tablets'], ['large', 'Large', 'bigger buttons'], ['small', 'Small', 'more room to see'], ['off', 'Off', 'keyboard and mouse']]);
  $('.pick[data-pick="haptics"]').innerHTML = options([['on', 'On', 'buzz on big hits'], ['off', 'Off', 'no vibration']]);
  $('.pick[data-pick="camview"]').innerHTML = options([['follow', 'Follow camera', 'behind your character'], ['fixed', 'Fixed camera', 'overhead']]);

  const mark = () => {
    for (const row of document.querySelectorAll('.pick')) row.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === choice[row.dataset.pick]));
    const size = Number(choice.mode[0]), name = k => CLASSES[choice[k]].name;
    $('#page-play').classList.toggle('duel', size === 1);
    const rolled = choice.matchup === 'random';
    $('#page-play').classList.toggle('rolled', rolled);
    const side = keys => keys.slice(0, size).map(name).join(' + ');
    $('#go small').textContent = rolled ? `${name('me')} · ${choice.mode} · random matchup` : `${side(['me', 'mate'])} vs ${side(['foe', 'foe2'])}`;
    purse();
  };
  // Rating and marks, and the title bought from the vendor.
  function purse() {
    const p = wallet();
    $('#wallet').innerHTML = `Rating <b>${p.rating}</b> <i></i> <b>${p.marks}</b> marks`;
    $('#my-title').textContent = title() ?? '';
  }
  $('#vendor').onclick = () => { $('#vendor').blur(); onVendor(purse); };

  // Spell book.
  let bookClass = choice.me, bookPage = 'normal', binding = false, hover = null;
  const tip = $('#booktip');
  function book() {
    const bar = CLASSES[bookClass].bar, pages = pagesOf(bookClass);
    if (!pages.includes(bookPage)) bookPage = 'normal';
    // Binding edits one bar page at a time; reading shows everything with whichever key it has.
    const keys = loadKeys(bookClass, bookPage);
    const all = pages.map(p => loadKeys(bookClass, p));
    const keyFor = i => (binding ? keys[i] : all.map(k => k[i]).find(Boolean)) ?? '';
    const list = binding || pages.length === 1 ? barRows(bookClass, bookPage)?.flat() ?? bar : bar;
    $('#bookpage').innerHTML = binding && pages.length > 1 ? pages.map(p => `<button data-page="${p}" class="${p === bookPage ? 'on' : ''}">${p === 'normal' ? 'Normal bar' : 'Stealth bar'}</button>`).join('') : '';
    $('#booktabs').innerHTML = ORDER.map(id => `<button data-c="${id}" style="--class:${CLASSES[id].color}" class="${id === bookClass ? 'on' : ''}">${CLASSES[id].name}</button>`).join('');
    $('#guide').className = bar.length > 12 ? 'dense' : '';
    $('#guide').innerHTML = list.map(k => `<div class="spell" data-k="${k}"><span class="icon">${ICONS[k]}</span><span><b>${ABILITIES[k].name}<kbd>${keyLabel(keyFor(bar.indexOf(k)))}</kbd></b><small>${facts(k, bookClass).join(' · ')}</small><p>${ABILITIES[k].desc}</p></span></div>`).join('');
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
  $('#bookpage').onclick = e => { const b = e.target.closest('button'); if (b) { bookPage = b.dataset.page; book(); } };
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
  $('#bind-reset').onclick = e => { e.currentTarget.blur(); resetKeys(bookClass, bookPage); book(); };
  function bindMenuKey(e) {
    if (e.key === 'Shift' || e.repeat) return;
    const name = e.code.startsWith('Digit') ? e.code.slice(5) : e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : e.key.toLowerCase();
    const bar = CLASSES[bookClass].bar;
    const r = bindPress(loadKeys(bookClass, bookPage), hover === null ? null : bar.indexOf(hover), e.shiftKey ? 'shift+' + name : name, bar);
    if (r.exit) return tab('play');
    $('#bind-note').textContent = r.error ?? '';
    if (r.keys) { saveKeys(bookClass, r.keys, bookPage); book(); }
  }
  $('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) tab(b.dataset.tab); };

  for (const row of document.querySelectorAll('.pick')) row.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    choice[row.dataset.pick] = b.dataset.v;
    if (row.dataset.pick === 'me') bookClass = choice.me;
    localStorage.setItem('emberpit-' + row.dataset.pick, b.dataset.v);
    mark();
  };
  $('#go').onclick = () => { $('#go').blur(); onStart(); };

  const nameBox = $('#player-name');
  nameBox.value = cleanName(localStorage.getItem('emberpit-name'));
  nameBox.oninput = () => localStorage.setItem('emberpit-name', cleanName(nameBox.value));
  nameBox.onchange = () => nameBox.value = cleanName(nameBox.value);
  // Typing a name must not trigger game shortcuts such as M for sound.
  nameBox.onkeydown = e => e.stopPropagation();

  // Capture phase, so keys being bound never reach the game.
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || !binding || $('#menu').classList.contains('hide')) return;
    e.preventDefault();
    e.stopPropagation();
    bindMenuKey(e);
  }, true);

  const api = {
    mark,
    show() {
      $('#results').classList.add('hide');
      $('#menu').classList.remove('hide');
      $('#record').innerHTML = recordText(record());
      tab('play');
      mark();
    },
    hide() {
      binding = false;
      hideTip(tip);
      $('#menu').classList.add('hide');
      $('#results').classList.add('hide');
    },
    results({ won, time, stats, units, level, map, reward }) {
      const mine = playerName(), name = i => i ? units[i].name : mine;
      const num = v => v.toLocaleString('en-US');
      const best = k => Math.max(1, ...stats.map(s => s[k]));
      const cell = (i, k) => `<td><i style="width:${stats[i][k] / best(k) * 100}%"></i><span>${num(stats[i][k])}</span></td>`;
      const team = t => `<tr class="team t${t}"><th colspan="6">${t ? 'Enemy team' : 'Your team'}</th></tr>` + units.map((u, i) => u.team !== t ? '' :
        `<tr class="t${t}${u.dead ? ' dead' : ''}"><td class="who"><span class="art">${PORTRAITS[u.cls]}</span><span><b>${name(i)}</b><small>${CLASSES[u.cls].name}${i ? ` · ${u.rating} bot` : ''}${u.dead ? ' · fell' : ''}</small></span></td>`
        + cell(i, 'damage') + cell(i, 'healing') + cell(i, 'absorbed') + cell(i, 'biggest') + `<td><span>${stats[i].landed} / ${wasted(stats[i])}</span></td></tr>`).join('');
      const sources = from => top(stats[0], 4, from).map(([n, v]) => `<li><span>${n}</span><b>${num(v)}</b></li>`).join('') || '<li><span>Nothing landed</span></li>';
      const side = t => units.map((u, i) => u.team === t ? CLASSES[u.cls].name : null).filter(Boolean).join(' + ');
      const box = $('#results');
      box.classList.toggle('lost', !won);
      $('#verdict').textContent = won ? 'Victory' : 'Defeat';
      $('#summary').textContent = `${side(0)} vs ${side(1)} · ${map} · ${level} bots · ${clock(time)}`;
      $('#parting').textContent = session.parting ?? '';
      $('#reward').innerHTML = `Rating <b>${reward.rating}</b> <em class="${reward.delta < 0 ? 'down' : 'up'}">${reward.delta > 0 ? '+' : ''}${reward.delta}</em> <i></i> <b>+${reward.marks}</b> marks <small>(${reward.balance} in your purse)</small>`;
      $('#score').innerHTML = '<tr class="head"><th></th><th>Damage done</th><th>Healing received</th><th>Absorbed</th><th>Biggest hit</th><th>Kicks hit / wasted</th></tr>' + team(0) + team(1);
      $('#breakdown').innerHTML = `<div><h4>Your top damage</h4><ul>${sources('sources')}</ul></div><div><h4>What hit you</h4><ul>${sources('taken')}</ul></div>`;
      $('#tally').innerHTML = 'Record &nbsp; ' + recordText(record());
      box.classList.remove('hide');
    },
    open: () => !$('#menu').classList.contains('hide') || !$('#results').classList.contains('hide'),
  };
  $('#again').onclick = () => { $('#again').blur(); onStart(); };
  $('#setup').onclick = () => api.show();
  api.show();
  return api;
}
