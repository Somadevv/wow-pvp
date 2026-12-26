// The vendor: a full-screen wardrobe for trying on, buying and wearing cosmetics.
// Everything on sale comes from progress.js; the pictures are the game's own models, drawn on the spot.
import { CATALOG, ITEMS, loadProfile, itemStatus, equippedFor, buy, equip, unequip } from './progress.js';
import { CLASSES } from './sim.js';
import { BADGES } from './art.js';

const KINDS = { enchant: 'Weapon enchants', weapon: 'Weapons', skin: 'Skins', outfit: 'Outfits', armour: 'Armour', aura: 'Auras', title: 'Titles' };
const RARITY = [[100, 'Common', '#c9c4b8'], [150, 'Uncommon', '#5fd35f'], [200, 'Rare', '#4ea8ff'], [300, 'Epic', '#c06bff'], [Infinity, 'Legendary', '#ff9a2e']];
const RANK = Object.fromEntries(RARITY.map(r => [r[1].toLowerCase(), r]));
const FORMS = [[undefined, 'Own shape'], ['bear', 'Bear'], ['cat', 'Cat'], ['travel', 'Stag']];
const TW = 320, TH = 220, PROBE = 200;

const rarityOf = it => RANK[String(it.rarity ?? '').toLowerCase()] ?? RARITY.find(r => it.price < r[0]);
const kindName = k => KINDS[k] ?? k[0].toUpperCase() + k.slice(1);
const fits = (it, cls) => (!it.cls || it.cls === cls) && (!it.classes || it.classes.includes(cls));

const CSS_TEXT = `
.shop { position:fixed; inset:0; z-index:30; display:grid; grid-template-rows:auto auto minmax(0,1fr); gap:12px; padding:16px 22px 18px;
  background:radial-gradient(1100px 700px at 40% 0%,#2c1622,#09070e 70%); color:var(--text,#efe9dc); font-family:var(--body,system-ui); text-align:left; }
.shop button { font:inherit; color:inherit; cursor:pointer; background:#1d1927; border:1px solid #ffffff22; border-radius:8px; }
.shop button:hover:not(:disabled) { border-color:var(--gold-dim,#8a6a34); background:#262031; }
.shop button:focus-visible { outline:2px solid var(--gold,#f2c566); outline-offset:2px; }
.shop header { display:flex; align-items:center; gap:12px; }
.shop h2 { margin-right:auto; margin-top:0; text-transform:none; font:700 30px var(--display,serif); letter-spacing:4px; color:var(--gold,#f2c566); }
.shop h2 small { display:block; font:500 13px var(--body,system-ui); letter-spacing:0; color:var(--muted,#a89f90); }
.shop-stat { min-width:128px; padding:6px 14px; border-radius:8px; background:#15121e; border:1px solid #ffffff1a; }
.shop-stat b { display:block; font-size:24px; line-height:1.15; font-variant-numeric:tabular-nums; }
.shop-stat span { display:block; font-size:12px; color:var(--muted,#a89f90); }
.shop-stat.marks b { color:var(--gold,#f2c566); }
.shop button.close { align-self:stretch; padding:0 20px; font-size:15px; font-weight:700; }
.shop .tabs { display:flex; gap:8px; flex-wrap:wrap; }
.shop .tabs button { padding:10px 22px; font-size:16px; font-weight:700; }
.shop .tabs button em { margin-left:8px; font-style:normal; font-size:12px; font-weight:600; color:var(--muted,#a89f90); }
.shop button.on { background:#3d2b1b; border-color:var(--gold,#f2c566); }
.shop-main { display:grid; grid-template-columns:168px minmax(0,1fr) minmax(360px,40%); gap:14px; min-height:0; }
.shop .classes { display:flex; flex-direction:column; gap:6px; overflow:auto; min-height:0; }
.shop .classes button { display:flex; align-items:center; gap:10px; flex:none; padding:7px 10px; font-size:15px; font-weight:700; text-align:left; border-left:4px solid var(--class); }
.shop .classes img { width:30px; height:30px; }
.shop-view { display:flex; flex-direction:column; gap:10px; min-height:0; }
.shop-stage { position:relative; flex:1; min-height:0; overflow:hidden; border-radius:12px; border:1px solid #ffffff1c; background:#0c0a12; touch-action:none; cursor:grab; }
.shop-stage:active { cursor:grabbing; }
.shop canvas { position:static; }
.shop .shop-stage canvas { position:absolute; inset:0; width:100%; height:100%; }
.shop-nameplate { position:absolute; top:12px; left:0; right:0; text-align:center; pointer-events:none; font:700 19px var(--display,serif); letter-spacing:3px; color:var(--gold,#f2c566); text-shadow:0 2px 6px #000; }
.shop-trying { position:absolute; left:12px; bottom:12px; padding:3px 10px; border-radius:20px; background:#000a; font-size:12px; font-weight:700; pointer-events:none; }
.shop-help { position:absolute; right:12px; bottom:14px; font-size:12px; color:#ffffffa0; pointer-events:none; text-shadow:0 1px 3px #000; }
.shop .forms { position:absolute; top:44px; right:10px; display:flex; flex-direction:column; gap:5px; }
.shop .forms button { padding:5px 10px; font-size:12px; }
.shop-buy { display:flex; align-items:center; gap:16px; padding:12px 14px; border-radius:12px; background:#15121e; border:1px solid #ffffff1a; border-top:3px solid var(--rarity,#c9c4b8); }
.shop-buy > div { flex:1; min-width:0; }
.shop-buy h3 { margin:0; font:700 20px var(--display,serif); letter-spacing:1px; text-transform:none; line-height:1.2; color:var(--rarity); }
.shop-buy p { font-size:13px; color:var(--text,#efe9dc); }
.shop-buy small { display:block; margin-top:2px; font-size:12px; font-weight:700; color:var(--muted,#a89f90); }
.shop-buy small.bad { color:#ff8a78; }
.shop button.act { flex:none; min-width:200px; height:60px; font-size:18px; font-weight:800; }
.shop button.act.go { background:linear-gradient(#f6cd70,#c98a2c); border-color:#ffe3a0; color:#1c1004; }
.shop button.act.go:hover { filter:brightness(1.1); background:linear-gradient(#f6cd70,#c98a2c); }
.shop button.act:disabled { cursor:default; color:var(--muted,#a89f90); background:#1d1927; }
.shop-list { display:grid; grid-template-columns:repeat(auto-fill,minmax(210px,1fr)); grid-auto-rows:max-content; gap:10px; overflow:auto; overscroll-behavior:contain; min-height:0; padding:3px; }
.shop button.ware { display:flex; flex-direction:column; overflow:hidden; padding:0; text-align:left; border:2px solid #ffffff1a; border-radius:10px; }
.shop button.ware.on { border-color:var(--gold,#f2c566); box-shadow:0 0 0 2px var(--gold,#f2c566); background:#262031; }
.ware .pic { position:relative; display:block; aspect-ratio:${TW}/${TH}; background:#0e0b15; border-bottom:3px solid var(--rarity); }
.ware canvas { display:block; width:100%; height:100%; }
.ware.locked canvas { filter:saturate(.35) brightness(.65); }
.ware .titleonly { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; padding:10px; text-align:center; font:700 18px var(--display,serif); letter-spacing:2px; color:var(--gold,#f2c566); }
.ware .flag { position:absolute; top:7px; right:7px; padding:2px 8px; border-radius:20px; font-size:11px; font-weight:800; background:#000c; }
.ware .flag.equipped { background:#2f8f46; color:#fff; }
.ware .meta { display:block; padding:7px 10px 9px; }
.ware b { display:block; font:700 15px var(--body,system-ui); letter-spacing:normal; color:var(--text,#efe9dc); }
.ware i { display:block; font-style:normal; font-size:12px; font-weight:700; color:var(--rarity); }
.ware .state { display:block; margin-top:3px; font-size:13px; font-weight:700; color:var(--gold,#f2c566); }
.ware .state.bad { color:#ff8a78; }
.ware .state.have { color:var(--muted,#a89f90); }
@media (max-width:1100px) { .shop-main { grid-template-columns:140px minmax(0,1fr) 250px; } .shop button.act { min-width:140px; } .shop-help { display:none; } }
@media (max-width:760px) { .shop-main { grid-template-columns:110px minmax(0,1fr); } .shop-view { display:none; } }
`;

let current = null;
export const isShopOpen = () => !!current;

export function openShop({ cls, onClose } = {}) {
  if (current) return current;
  if (!document.getElementById('shop-css')) {
    const style = document.createElement('style');
    style.id = 'shop-css';
    style.textContent = CSS_TEXT;
    document.head.append(style);
  }
  const classes = Object.keys(CLASSES), kinds = [...new Set(CATALOG.map(i => i.kind))];
  const stored = (() => { try { return localStorage.getItem('emberpit-me'); } catch { return null; } })();
  let who = CLASSES[cls] ? cls : CLASSES[stored] ? stored : classes[0];
  let tab = kinds[0], form, picked = null, note = '';
  let spin = .35, zoom = 1, heldAt = -1e9, dragX = null;

  const root = document.createElement('div');
  root.className = 'shop';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Vendor');
  root.innerHTML = `<header></header><nav class="tabs" aria-label="Categories"></nav>
    <div class="shop-main"><nav class="classes" aria-label="Class"></nav>
      <div class="shop-view">
        <div class="shop-stage"><canvas></canvas><div class="shop-nameplate"></div><div class="shop-trying"></div>
          <span class="shop-help">Drag to turn · pinch to zoom</span><nav class="forms"></nav></div>
        <div class="shop-buy"></div>
      </div>
      <div class="shop-list"></div></div>`;
  const $ = s => root.querySelector(s);
  const itemsHere = (kind = tab) => CATALOG.filter(i => i.kind === kind && fits(i, who));
  // Something is always selected, so the one button always has a meaning.
  function settle() {
    const list = itemsHere();
    if (list.some(i => i.id === picked)) return;
    const p = loadProfile();
    picked = (list.find(i => itemStatus(i.id, who, p).equipped) ?? list[0])?.id ?? null;
  }

  /* what one item's card and buy bar should say */
  function describe(it, p) {
    const s = itemStatus(it.id, who, p), short = it.price - p.marks;
    if (s.equipped) return { s, flag: 'Equipped', line: 'Equipped', tone: 'have', act: 'Take off', on: true, why: `Worn by your ${CLASSES[who].name} now.` };
    if (s.owned) return { s, flag: 'Owned', line: 'Owned', tone: 'have', act: 'Equip', on: true, go: true, why: 'Yours already. Equip it any time.' };
    if (s.locked) return { s, flag: '🔒 Locked', line: `${it.price} marks · ${it.rating} rating`, tone: 'bad', act: `Locked · ${it.rating}`, why: `Reach ${it.rating} rating to unlock (your best is ${p.best}). Price ${it.price} marks.`, bad: true };
    if (!s.affordable) return { s, line: `${it.price} marks`, tone: 'bad', act: `Need ${short} marks`, why: `Costs ${it.price} marks, you have ${p.marks}. Win matches to earn more.`, bad: true };
    return { s, line: `${it.price} marks`, tone: '', act: `Buy · ${it.price} marks`, on: true, go: true, why: `Buys and equips it. ${p.marks - it.price} marks left after.` };
  }

  function render() {
    settle();
    const p = loadProfile(), keep = document.activeElement, focusKey = root.contains(keep) ? keep.dataset.key : null;
    $('header').innerHTML = `<h2>The Cinder Stall<small>Looks only. Every fighter has the same gear and the same numbers.</small></h2>
      <div class="shop-stat marks"><b>${p.marks}</b><span>marks to spend</span></div>
      <div class="shop-stat"><b>${p.rating}</b><span>rating · best ${p.best}</span></div>
      <div class="shop-stat"><b>${p.wins}–${p.losses}</b><span>won – lost</span></div>
      <button class="close" data-key="close">✕ Close <kbd>Esc</kbd></button>`;
    $('.tabs').innerHTML = kinds.map(k => {
      const list = itemsHere(k), have = list.filter(i => p.owned.includes(i.id)).length;
      return `<button data-tab="${k}" data-key="t-${k}" class="${k === tab ? 'on' : ''}" aria-pressed="${k === tab}">${kindName(k)}<em>${have}/${list.length}</em></button>`;
    }).join('');
    $('.classes').innerHTML = classes.map(id => `<button data-cls="${id}" data-key="c-${id}" class="${id === who ? 'on' : ''}" aria-pressed="${id === who}" style="--class:${CLASSES[id].color}">${BADGES[id] ?? ''}${CLASSES[id].name}</button>`).join('');

    const list = $('.shop-list'), scroll = list.scrollTop;
    list.innerHTML = itemsHere().map(it => {
      const d = describe(it, p), [, rarity, colour] = rarityOf(it);
      const pic = it.kind === 'title' ? `<span class="titleonly">${it.name}</span>` : `<canvas data-thumb="${it.id}" width="${TW}" height="${TH}"></canvas>`;
      return `<button class="ware ${it.id === picked ? 'on' : ''} ${d.s.locked ? 'locked' : ''}" data-id="${it.id}" data-key="i-${it.id}" aria-pressed="${it.id === picked}" style="--rarity:${colour}">
        <span class="pic">${pic}${d.flag ? `<span class="flag ${d.s.equipped ? 'equipped' : ''}">${d.flag}</span>` : ''}</span>
        <span class="meta"><b>${it.name}</b><i>${rarity}</i><span class="state ${d.tone}">${d.line}</span></span></button>`;
    }).join('');
    list.scrollTop = scroll;
    for (const c of list.querySelectorAll('canvas[data-thumb]')) paint(c);

    const it = ITEMS[picked], bar = $('.shop-buy');
    if (it) {
      const d = describe(it, p), [, rarity, colour] = rarityOf(it);
      bar.style.setProperty('--rarity', colour);
      bar.innerHTML = `<div><h3>${it.name}</h3><p>${it.desc ?? ''}</p><small class="${d.bad ? 'bad' : ''}">${rarity} · ${note || d.why}</small></div>
        <button class="act ${d.go ? 'go' : ''}" data-act="${d.s.equipped ? 'off' : d.s.owned ? 'equip' : 'buy'}" data-key="act" ${d.on ? '' : 'disabled'}>${d.act}</button>`;
    } else bar.innerHTML = '<div><p>Nothing in this category for this class.</p></div>';

    const worn = equippedFor(who);
    $('.shop-nameplate').textContent = (it?.kind === 'title' ? it.name : worn.title) ?? '';
    $('.shop-trying').textContent = !it ? '' : itemStatus(it.id, who, p).equipped ? 'Wearing' : 'Trying on';
    $('.shop-trying').hidden = !it;
    $('.forms').innerHTML = who === 'druid' ? FORMS.map(([f, name]) => `<button data-form="${f ?? ''}" data-key="f-${f ?? ''}" class="${f === form ? 'on' : ''}">${name}</button>`).join('') : '';
    if (focusKey) root.querySelector(`[data-key="${focusKey}"]:not(:disabled)`)?.focus({ preventScroll: true });
  }

  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('close')) return close();
    note = '';
    const { tab: t, cls: c, id, act } = b.dataset;
    if (t) { tab = t; picked = null; $('.shop-list').scrollTop = 0; }
    else if (c) { who = c; form = undefined; }
    else if (id) picked = id;
    else if ('form' in b.dataset) form = b.dataset.form || undefined;
    else if (act && ITEMS[picked]) {
      if (act === 'off') unequip(ITEMS[picked].kind, who);
      else {
        let r = act === 'buy' ? buy(picked) : { ok: true };
        if (r.ok) r = equip(picked, who);
        note = r.ok ? (act === 'buy' ? 'Bought and equipped.' : 'Equipped.') : r.reason;
      }
    } else return;
    render();
  });

  // Drag (or swipe sideways) to turn the model, pinch to zoom.
  const stage = $('.shop-stage');
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    dragX = e.clientX;
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', e => {
    if (dragX === null) return;
    spin += (e.clientX - dragX) * .012;
    dragX = e.clientX;
    heldAt = performance.now();
  });
  for (const type of ['pointerup', 'pointercancel']) stage.addEventListener(type, () => { dragX = null; });
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    if (e.ctrlKey) zoom = Math.min(1.5, Math.max(.75, zoom * Math.exp(e.deltaY * .01)));
    else { spin -= e.deltaX * .008 + e.deltaY * .004; heldAt = performance.now(); }
  }, { passive: false });
  // The arena behind must not scroll, zoom or turn while the stall is open.
  root.addEventListener('wheel', e => { e.stopPropagation(); if (e.ctrlKey) e.preventDefault(); }, { passive: false });

  // Capture phase on the window: no key pressed here reaches the game.
  const onKey = e => {
    if (e.metaKey || e.ctrlKey) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); return close(); }
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 }[e.key];
    if (!step) return;
    e.preventDefault();
    const list = itemsHere(), cards = root.querySelectorAll('.ware');
    const columns = [...cards].filter(c => c.offsetTop === cards[0].offsetTop).length || 1;
    const i = list.findIndex(x => x.id === picked) + (Math.abs(step) === 2 ? Math.sign(step) * columns : step);
    if (!list[i]) return;
    picked = list[i].id;
    note = '';
    render();
    const card = root.querySelector(`[data-key="i-${picked}"]`);
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'nearest' });
  };
  addEventListener('keydown', onKey, true);

  /* ---------- pictures: draw with the arena's renderer, then copy out of its canvas ---------- */
  const thumbs = new Map(); // class|item -> canvas
  const scratch = () => { const c = document.createElement('canvas'); return { c, pen: c.getContext('2d', { willReadFrequently: true }) }; };
  const full = [scratch(), scratch()], probe = [scratch(), scratch()];
  let draw = null, raf = 0, shots = 0;

  function paint(canvas) {
    const shot = thumbs.get(`${who}|${canvas.dataset.thumb}`);
    if (shot) canvas.getContext('2d').drawImage(shot, 0, 0);
  }

  function pose(t, skin, extra) {
    return { t, skin, speed: 0, walk: 0, dead: 0, cast: false, air: false, swing: 0, ...extra };
  }

  // Each item is drawn with and without; the picture is framed around whatever differs.
  function shoot(it, now) {
    const { canvas, beginFrame, endFrame, drawCharacter } = draw;
    const t = now / 1000, side = Math.min(canvas.width, canvas.height), id = `shot${shots++}`;
    const base = { ...equippedFor(who), [it.kind]: null };
    [base, { ...base, [it.kind]: it.id }].forEach((skin, n) => {
      beginFrame([0, 2.3, 5.3], [0, 1.45, 0], t, 1);
      drawCharacter(who, 0, 0, 0, .55, pose(t, skin, { id: id + n }), 1);
      endFrame();
      for (const [out, size] of [[full[n], side], [probe[n], PROBE]]) {
        out.c.width = out.c.height = size;
        out.pen.drawImage(canvas, (canvas.width - side) / 2, (canvas.height - side) / 2, side, side, 0, 0, size, size);
      }
    });
    const [a, b] = probe.map(x => x.pen.getImageData(0, 0, PROBE, PROBE).data);
    const cols = new Uint16Array(PROBE), rows = new Uint16Array(PROBE);
    for (let i = 0; i < a.length; i += 4) {
      if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) < 40) continue;
      cols[(i / 4) % PROBE]++;
      rows[(i / 4 / PROBE) | 0]++;
    }
    const span = counts => {
      const lo = counts.findIndex(n => n > 1);
      let hi = PROBE - 1;
      while (hi > lo && counts[hi] <= 1) hi--;
      return lo < 0 ? null : [lo, hi + 1];
    };
    const x = span(cols), y = span(rows);
    // A window of the thumbnail's shape around the change, never tighter than a third of the view.
    let w = PROBE * .8, cx = PROBE / 2, cy = PROBE / 2;
    if (x && y) {
      w = Math.max((x[1] - x[0]) * 1.45, (y[1] - y[0]) * 1.45 * TW / TH, PROBE * .45);
      cx = (x[0] + x[1]) / 2;
      cy = (y[0] + y[1]) / 2;
    }
    w = Math.min(w, PROBE);
    const h = w * TH / TW, k = side / PROBE;
    const left = Math.min(PROBE - w, Math.max(0, cx - w / 2)), top = Math.min(PROBE - h, Math.max(0, cy - h / 2));
    const out = document.createElement('canvas');
    out.width = TW; out.height = TH;
    out.getContext('2d').drawImage(full[1].c, left * k, top * k, w * k, h * k, 0, 0, TW, TH);
    thumbs.set(`${who}|${it.id}`, out);
  }

  const view = $('.shop-stage canvas'), pen = view.getContext('2d');
  let last = 0;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(.05, (now - last) / 1000 || 0);
    last = now;
    // One new thumbnail a frame, for the cards on show.
    const next = itemsHere().find(i => i.kind !== 'title' && !thumbs.has(`${who}|${i.id}`));
    if (next) {
      shoot(next, now);
      const card = root.querySelector(`canvas[data-thumb="${next.id}"]`);
      if (card) paint(card);
    }
    if (!view.clientWidth) return;
    if (now - heldAt > 2000 && dragX === null) spin += dt * .5;
    const { canvas, beginFrame, endFrame, drawCharacter } = draw;
    const t = now / 1000, tried = ITEMS[picked], skin = { ...equippedFor(who) };
    if (tried && tried.kind !== 'title') skin[tried.kind] = tried.id;
    const beast = who === 'druid' ? form : undefined;
    const shape = view.clientWidth / view.clientHeight;
    // Stand far enough back that the model fits a narrow stage as well as a wide one.
    const back = (beast ? 5.6 : 5.1) * zoom * Math.max(1, .85 / shape);
    beginFrame([0, 2.5, back], [0, beast ? 1.05 : 1.4, 0], t, 1);
    drawCharacter(who, 0, 0, 0, spin, pose(t, skin, { id: 'vendor', form: beast, swing: t % 3.5 < .2 ? 1 : 0 }), 1);
    endFrame();
    const height = Math.round(Math.min(canvas.height, view.clientHeight * (devicePixelRatio || 1))), width = Math.round(height * shape);
    if (view.width !== width || view.height !== height) { view.width = width; view.height = height; }
    const sh = canvas.height, sw = Math.min(canvas.width, sh * shape);
    pen.drawImage(canvas, (canvas.width - sw) / 2, 0, sw, sh, 0, 0, width, height);
  }
  // Models that arrive late would leave blank pictures behind, so take them all again shortly after opening.
  const retakes = [1500, 5000].map(ms => setTimeout(() => thumbs.clear(), ms));
  import('./render.js').then(module => {
    if (current !== api) return;
    draw = module;
    raf = requestAnimationFrame(loop);
  }).catch(err => console.warn('Vendor preview unavailable:', err));

  const before = document.activeElement;
  function close() {
    if (current !== api) return;
    current = null;
    cancelAnimationFrame(raf);
    retakes.forEach(clearTimeout);
    removeEventListener('keydown', onKey, true);
    root.remove();
    before?.focus?.();
    onClose?.();
  }
  const api = current = { close };
  document.body.append(root);
  render();
  $('.close').focus();
  return api;
}
