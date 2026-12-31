// Everything drawn over the game while you play. Fast parts (crosshair, markers, arcs) run every frame with
// transforms only; the rest is refreshed 5 to 20 times a second and writes text only when it changed.
import * as THREE from 'three';
import { el, svg, glyph, gun, item, icon, key, text, tr, css, cls, attr, show, html, pool, clamp, num, short, clock, plural, N, S, O, foe, still, metres } from './ui-kit.js';
import { createMinimap } from './minimap.js';

const TAU = Math.PI * 2, DEG = Math.PI / 180, wrap = a => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const CLASS = { Sidearm: 'side', Knife: 'knife', 'Assault rifle': 'rifle', Shotgun: 'shot', 'Marksman rifle': 'mark', 'Rotary cannon': 'rotary', Launcher: 'launch', 'Field mortar': 'launch', 'Guided missile': 'launch' };

import { createOpsHud } from './ui-ops.js';
export function createHud(G, U, survey, paint) {
  const C = G.cfg, B = C.BUILDINGS, W = C.WEAPONS, v = new THREE.Vector3(), scr = { x: 0, y: 0, behind: false, off: false };
  let w = innerWidth, h = innerHeight, rem = 16, clockT = 0, t20 = 0, t10 = 0, t5 = 0, ppd = 3.6;
  const WHY = { breach: 'They have noticed your walls', siege: 'Mortars, for your autoguns', overwatch: 'Snipers, for your autoguns', gunline: 'Machine guns, to pin you down', rush: 'Fast, to get in close', side: 'That is your weakest side', camp: 'From their biggest camp' };
  const root = el('div', 'hud');
  const project = pos => { v.copy(pos).project(G.camera); scr.behind = v.z > 1; scr.x = (v.x * .5 + .5) * w; scr.y = (.5 - v.y * .5) * h; scr.off = scr.behind || scr.x < 0 || scr.x > w || scr.y < 0 || scr.y > h; return scr; };
  const bearing = (x, z) => { const p = G.player.pos; return wrap(Math.atan2(x - p.x, -(z - p.z)) + N(G.player.yaw)); }; // 0 ahead, + to the right
  const local = by => by == null || by === G.player.id;

  // ================================================================ centre: crosshair, hitmarker, arcs
  const cross = el('div', 'cross', ...pool(4, i => el('i', 'c' + i)), el('i', 'dot'));
  const hit = svg(`<svg class="hit" viewBox="-20 -20 40 40" aria-hidden="true"><g class="ar"><path d="M-8-4V-8H-4M8-4V-8H4M-8 4V8H-4M8 4V8H4"/></g><g class="n"><path d="M-4.500-4.500l-5-5M4.500-4.500l5-5M-4.500 4.500l-5 5M4.500 4.500l5 5"/></g><g class="wk"><path d="M-4.500-4.500l-5.500-5.500M4.500-4.500l5.500-5.500M-4.500 4.500l-5.500 5.500M4.500 4.500l5.500 5.500"/></g><g class="k"><path class="bk" d="M-4.500-4.500l-6-6M4.500-4.500l6-6M-4.500 4.500l-6 6M4.500 4.500l6 6"/><path d="M-4.500-4.500l-6-6M4.500-4.500l6-6M-4.500 4.500l-6 6M4.500 4.500l6 6"/></g><g class="kh"><path d="M0-17.500l2.500 3-2.500 3-2.500-3z"/></g></svg>`);
  const shot = el('div', 'headshot'); let shotT = 0; const callout = s => { text(shot, s); shotT = .8; };
  const HM = { t: 0, life: .3, power: 0, last: 0, kind: 'n' };
  const arcs = pool(5, () => { const n = svg('<svg class="arc" viewBox="-160 -160 320 320" aria-hidden="true"><path d="M-62-122A137 137 0 0 1 62-122L52-114A125 125 0 0 0-52-114Z"/></svg>'); return { el: n, t: 0, x: 0, z: 0, k: 1 }; });
  const threats = pool(3, () => { const n = svg('<svg class="threat" viewBox="-14 -14 28 28" aria-hidden="true"><path d="M0-10 11 6 0 1-11 6Z"/></svg>'); return { el: n, on: 0, x: 0, z: 0 }; });
  const nades = pool(3, () => { const g = el('span', 'ng', svg(glyph('grenade'))), a = svg('<svg class="na" viewBox="-14 -14 28 28" aria-hidden="true"><path d="M0-10 9 5H-9Z"/></svg>'); return { el: el('div', 'nade', a, g), a, t: 0, pos: null }; });
  const dmg = pool(20, () => ({ el: el('i', 'dmg'), t: 0, x: 0, y: 0, z: 0, dx: 0, n: 0, id: 0 })); let dmgI = 0;
  const popSum = el('b', 'sum'), popRows = pool(4, () => el('div', 'row', el('span'), el('em'))), pops = el('div', 'pops', popSum, ...popRows), POP = { sum: 0, t: 0, list: [] };
  const brF = el('i', 'fill'), breathT = el('span'), breath = el('div', 'breath', key('Breath'), breathT, el('div', 'bar thin', brF)); breath.hidden = true;
  const prompt = el('div', 'prompt plate'), promptBar = el('i', 'fill');
  const marks = pool(7, () => { const g = el('span', 'mg'), a = el('span', 'ma', svg(glyph('chev'))), t = el('span', 'mt'); return { el: el('div', 'wmark', a, g, t), g, a, t }; });
  const lookHint = el('div', 'lookhint plate', 'Click to take control'); lookHint.hidden = true;

  // ================================================================ top centre: compass, boss, banner
  const strip = el('div', 'strip'), cmarks = pool(22, () => el('span', 'cm')), compass = el('div', 'compass', el('div', 'win', strip, ...cmarks), el('i', 'needle')), cName = el('div', 'cname');
  { let d = ''; for (let a = -180; a <= 540; a += 15) { const x = (a + 180) * 10, m = ((a % 360) + 360) % 360, big = m % 45 === 0; d += `M${x} 0v${big ? 8 : 5}`; if (big) { const t = el('span', m % 90 ? '' : 'main', { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[m]); t.style.left = `${(a + 180) / 7.2}%`; strip.append(t); } }
    strip.append(svg(`<svg viewBox="0 0 7200 40" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`)); }
  const bossName = el('span'), bossHp = el('i', 'fill'), boss = el('div', 'boss', bossName, el('div', 'bar', bossHp)); boss.hidden = true;
  const banT = el('b'), banS = el('span'), banner = el('div', 'banner', banT, banS), BAN = { t: 0, len: 1 };
  const medal = el('div', 'medal', el('span', 'mi'), el('b')), MED = { t: 0, q: [] };

  // ================================================================ top right: wave sign, core, feed
  const wNum = el('b', 'tile'), wTitle = el('span', 'wt'), wBig = el('b', 'wb'), wBar = el('i', 'fill'), wComp = el('div', 'comp'), wGates = el('div', 'gates'), wEarlyT = el('span'), wEarly = el('button', 'early', key('KeyN'), wEarlyT); wEarly.type = 'button'; wEarly.tabIndex = -1; wEarly.addEventListener('click', () => G.waves.callEarly()); const wFixT = el('span'), wFix = el('button', 'early', key('KeyH'), wFixT); wFix.type = 'button'; wFix.tabIndex = -1; wFix.addEventListener('click', () => G.rebuild?.all?.());
  const coreHp = el('i', 'fill'), coreT = el('span', 'cv'), coreLab = el('span', 'cl', 'Core'), core = el('div', 'core', svg(glyph('core')), coreLab, el('div', 'bar', coreHp), coreT), regBar = el('i', 'fill'), regT = el('span', 'cv'), regLab = el('span', 'cl'), regime = el('div', 'core regime', svg(glyph('flag')), regLab, el('div', 'bar', regBar), regT), mastBar = el('i', 'fill'), mastT = el('span', 'cv'), mastLab = el('span', 'cl'), mast = el('div', 'core regime mast', svg(glyph('operation')), mastLab, el('div', 'bar', mastBar), mastT), hunt = el('div', 'core hunt', svg(glyph('siren')), el('span', 'cl'), el('span', 'pips', ...[0, 1, 2, 3].map(() => el('i')))), wWhy = el('div', 'why2'), wHear = el('div', 'hear'); let mastHurt = 0;
  const feed = el('div', 'feed'), wave = el('div', 'wave', el('div', 'sign plate', el('div', 'head', wNum, el('div', 'txt', wTitle, wBig)), el('div', 'bar thin', wBar), wComp, wGates, wHear, wWhy, wEarly, wFix), el('div', 'plate corebox', core, mast, regime, hunt), feed);
  const rows = [], freeRows = pool(6, () => { const a = el('span', 'who'), g = el('span', 'how'), b = el('span', 'whom'), n = el('em'), hd = el('span', 'hd', svg(glyph('head'))); return { el: el('div', 'fr', a, g, hd, b, n), a, g, b, n, t: 0, key: '', count: 0 }; });
  let peak = 1, peakT = 1, alarm = 0; const small = () => G.input.touch && innerHeight <= 520, host = () => root.parentNode; let lowH = 0; // host: the interface root, for what stands beside this one

  // ================================================================ top left: minimap, objective
  const map = createMinimap(G, U, survey, paint), oText = el('b'), oHint = el('span', 'hint'), oBar = el('i', 'fill'), oNum = el('em'), oBarBox = el('div', 'bar thin', oBar), obj = el('div', 'obj', el('div', 'ot', svg(glyph('mark')), oText, oNum), oBarBox, oHint);
  const left = el('div', 'tl', map.el, obj);

  // ================================================================ bottom left: squad, health
  const squad = el('div', 'squad'), sq = pool(3, () => { const n = el('span', 'nm'), s = el('span', 'ss'), b = el('i', 'fill'), c = el('i', 'chip'); return { el: el('div', 'sq', c, n, s, el('div', 'bar', b)), n, s, b, c }; });
  // your own set: microphone, radio, and how well the radio reaches from here
  const vMic = el('span', 'vi'), vMicT = el('span', 'vt'), vBars = el('span', 'vb', ...[0, 1, 2, 3].map(() => el('i'))), vRadT = el('span', 'vt'), vRad = el('div', 'vr', key('KeyY'), svg(glyph('radio')), vRadT, vBars), vSet = el('div', 'vset plate', el('div', 'vr', key('KeyU'), vMic, vMicT), vRad); squad.append(...sq.map(s => s.el), vSet); let vWas = '';
  const hpN = el('b'), hpF = el('i', 'fill'), hpG = el('i', 'ghost'), health = el('div', 'health', svg(glyph('heart')), hpN, el('div', 'bar', hpG, hpF)), power = el('div', 'power plate', svg(glyph('bolt')), el('span')); let ghost = 1;

  // ================================================================ bottom right: guns, streaks
  const aMag = el('b', 'mag'), aRes = el('span', 'res'), aName = el('span', 'gn'), aGun = el('span', 'gi'), aBar = el('i', 'fill'), aNote = el('div', 'note'), aNade = el('div', 'nades'), aSlots = el('div', 'slots'), aGain = el('div', 'gain');
  const vN = el('b'), vHp = el('i', 'fill'), vHpT = el('span'), vMain = el('b'), vMainL = el('span'), vBelt = el('b'), vRe = el('i', 'fill'), vNote = el('span', 'vn2'), vBox = el('div', 'vbox', el('div', 'vh', vN, vHpT), el('div', 'bar', vHp), el('div', 'vg', el('div', '', vMain, vMainL, el('i', 'bar thin', vRe)), el('div', '', vBelt, el('span', '', 'rounds, .50'))), vNote), vDot = el('i', 'vdot'), vRing = el('i', 'vring'); let rideT = 0; vBox.hidden = vDot.hidden = vRing.hidden = true;
  const ammo = el('div', 'ammo', aGain, aNote, aSlots, el('div', 'count', aMag, aRes), el('div', 'bar thin', aBar), el('div', 'gunrow', aGun, aName, aNade)); let gainT = 0, gains = {};
  const slotEls = Object.entries(W).map(([id, d]) => { const n = el('i', '', G.input.touch ? null : String(d.slot)); if (G.input.touch) { n.innerHTML = gun(id); n.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); G.weapons.equip(id); }); } n.dataset.id = id; aSlots.append(n); return n; }); let recent = [], rack = false; const more = el('i', 'more'); if (G.input.touch) { aSlots.append(more); more.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); rack = !rack; mid(true, true); }); } G.bus.on('weapon:switch', ({ id }) => { recent = [id, ...recent.filter(q => q !== id)]; rack = false; }); // thumbs get the last three guns, and the rest behind a button
  if (G.input.touch) ammo.addEventListener('pointerdown', e => { e.preventDefault(); if (G.state.mode === 'play' && !U.blocking) { G.input.press('KeyR'); G.input.next.push(() => G.input.release('KeyR')); } }); // the magazine is the reload button too
  const streaks = el('div', 'streaks'), sk = Object.entries(C.STREAKS).map(([id, d]) => { const fill = el('i', 'lvl'), n = el('button', 'sk', fill, svg(glyph(id)), key(d.key), el('span', 'pc')); n.type = 'button'; n.tabIndex = -1; n.title = `${d.name}. ${d.desc}`; n.addEventListener('click', () => G.streaks.use(id)); streaks.append(n); return { id, d, n, fill, pc: n.lastChild }; });

  // ================================================================ build bar
  const bar = el('div', 'tools'), bName = el('b'), bDesc = el('span', 'bd'), bCost = el('div', 'cost'), bFacts = el('span', 'bf'), bWhy = el('div', 'why'), bNote = el('div', 'bnote'), bHave = el('div', 'bhave'), bMakeT = el('span'), bMake = el('button', 'bmake', key('KeyF'), bMakeT), bRot = el('span', 'rot', svg(glyph('arrow'))), bKeys = el('div', 'keys');
  const card = el('div', 'bcard plate', el('div', 'btxt', el('div', 'bn', bName, bRot, bFacts), bDesc), bHave, bCost, bMake), tabBar = el('div', 'tabs plate'), dock = el('div', 'dock', tabBar, bar), build = el('div', 'build', bWhy, bNote, dock, bKeys), tools = [], tabs = []; let tab = 'logistics', tabWas = null;
  const addTab = (id, label, g) => { const keys = Object.values(B).filter(d => d.cat === id && !d.hidden && d.key).map(d => d.key).join(' '), n = el('button', 'tab', el('span', '', label), keys ? el('small', '', keys) : null); n.type = 'button'; n.tabIndex = -1; n.addEventListener('click', () => { tab = id; }); tabs.push({ id, n, g }); return n; };
  for (const [cat, label] of Object.entries(C.BUILD_CATS)) {
    const g = el('div', 'grp plate', el('span', 'gl', label)), r = el('div', 'gr');
    for (const [id, d] of Object.entries(B)) if (d.cat === cat && !d.hidden) { const n = el('button', 'tool', el('span', 'ico'), d.key ? el('kbd', '', d.key) : null, el('span', 'lk')); n.type = 'button'; n.tabIndex = -1; n.setAttribute('aria-label', d.name); n.title = d.name; n.addEventListener('click', () => { G.build.sel === id ? G.build.cancel() : G.build.select(id); }); n.addEventListener('pointerenter', () => { peek = id; t5 = 0; }); n.addEventListener('pointerleave', () => { if (peek === id) peek = null; }); r.append(n); tools.push({ id, d, n, ico: n.firstChild, lk: n.lastChild }); }
    g.append(r); bar.append(g); tabBar.append(addTab(cat, label, g));
  }
  const PL_ = [['copy', 'Copy', 'Ctrl C', () => G.plans.start('copy')], ['cut', 'Cut', 'Ctrl X', () => G.plans.start('cut')], ['paste', 'Paste', 'Ctrl V', () => G.plans.start('paste')], ['plan', 'Blueprints', 'L', () => U.open('plans')]].map(([id, name, k, fn]) => { const n = el('button', 'tool bp', el('span', 'ico', svg(glyph(id))), el('kbd', '', k)); n.type = 'button'; n.tabIndex = -1; n.title = name; n.setAttribute('aria-label', name); n.addEventListener('click', fn); return { id, n }; });
  const bpRow = el('div', 'gr', ...PL_.map(q => q.n)), waitT = el('button', 'waits'); waitT.type = 'button'; waitT.tabIndex = -1; waitT.title = 'Forget what is waiting'; waitT.addEventListener('click', () => G.plans.clear()); { const g = el('div', 'grp plate', el('span', 'gl', 'Blueprints'), bpRow); bar.prepend(g); tabBar.append(addTab('plans', 'Blueprints', g)); } build.append(waitT);
  const hint = (...a) => el('span', '', ...a);
  const KEYSETS = { place: [[key('LMB'), 'Place'], [key('KeyR'), 'Turn'], [key('RMB'), 'Put away'], [key('KeyF'), 'Make more'], [key('KeyQ'), 'Pick what you aim at']], none: [[key('Digit1'), 'to', key('Digit0'), 'Pick'], [key('RMB'), 'Hold to remove'], [key('KeyQ'), 'Pick'], [key('KeyL'), 'Blueprints']], tac: [[key('KeyW'), key('KeyA'), key('KeyS'), key('KeyD'), 'Move the view'], [key('RMB'), 'Hold to remove'], [key('Tab'), 'Back to first person']], area: [[key('LMB'), 'Drag a box'], [key('RMB'), 'Put away']], paste: [[key('LMB'), 'Place'], [key('KeyR'), 'Turn'], [key('KeyF'), 'Mirror'], [key('KeyL'), 'Save or pick another'], [key('RMB'), 'Put away']] };
  const keysets = {}; for (const k in KEYSETS) { keysets[k] = el('div', 'ks plate', ...KEYSETS[k].map(a => hint(...a))); bKeys.append(keysets[k]); }
  bMake.type = 'button'; bMake.tabIndex = -1; bMake.addEventListener('click', () => G.build.make(1)); let peek = null, denyT = 0, cardT = 0, cardId = '', cardCan = 0;

  // ================================================================ tactical: resources, power, hover card
  const res = el('div', 'res'), pwBar = el('i', 'fill'), pwT = el('span'), pwS = el('span', 'sub'), pw = el('div', 'pw', svg(glyph('bolt')), el('div', '', pwT, el('div', 'bar thin', pwBar), pwS)), stock = el('div', 'stockbar plate', pw, res), cells = {};
  for (const id in C.ITEMS) { const n = el('b'), i = el('span'), c = el('div', 'cell', i, n); c.title = C.ITEMS[id].name; cells[id] = { c, n, i }; res.append(c); }
  const iName = el('b'), iHp = el('i', 'fill'), iHpT = el('span'), iStat = el('div', 'stat'), iBody = el('div', 'ib'), iIco = el('span', 'ico'), info = el('div', 'info plate', el('div', 'ih', iIco, el('div', '', iName, el('div', 'hp', el('div', 'bar', iHp), iHpT))), iStat, iBody); info.hidden = true;

  // ================================================================ down, deployment
  const downN = el('b'), downS = el('span'), down = el('div', 'down', el('span', 'dt', 'You are down'), downN, downS); down.hidden = true; let downT = 0;
  const plN = el('b'), plS = el('span'), placeCard = el('div', 'placecard', plN, plS), PL = { t: 0, id: null, at: -99 }; placeCard.hidden = true;
  const inf = el('div', 'infil', el('b', '', 'Protect the core'), el('span')); inf.hidden = true;

  const column = el('div', 'tc', boss, banner, medal), low = el('div', 'blk cbl', squad, power, health);
  root.append(el('div', 'centre', cross, vRing, vDot, hit, ...arcs.map(a => a.el), ...threats.map(a => a.el), pops, breath, shot, ...nades.map(n => n.el)), ...dmg.map(d => d.el), ...marks.map(m => m.el), left, compass, cName, column, wave, stock, info, card,
    low, el('div', 'blk cbr', streaks, vBox, ammo), el('div', 'bc', lookHint, prompt, build), placeCard, down, inf); const ops = createOpsHud(G); root.append(ops.el);
  for (const n of [prompt, pops, banner, medal, power, boss]) n.hidden = true;

  const resize = () => { w = innerWidth; h = innerHeight; rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16; const cw = Math.min(28 * rem, w * .34); ppd = cw / 120; css(strip, 'width', `${(720 * ppd).toFixed(1)}px`); css(compass, '--cw', cw + 'px'); };
  addEventListener('resize', resize); setTimeout(resize); let sized = false;

  // ================================================================ events
  const on = G.bus.on;
  on('enemy:hit', ({ enemy, amount, weak, src, point, killed, by, armored }) => {
    if (src !== 'player' || !local(by)) return;
    const now = clockT, kind = killed ? 'k' : weak ? 'wk' : armored || enemy?.def?.armor >= .3 ? 'ar' : 'n'; HM.power = now - HM.last < .1 ? Math.min(.8, HM.power + .1) : 0; HM.last = now;
    if (!(HM.kind[0] === 'k' && HM.t > .22)) { HM.kind = kind; HM.t = HM.life = kind === 'k' ? .4 : .22; }
    if (G.settings.dmgNumbers && point && amount > 0) {
      let d = dmg.find(q => q.t > .62 && q.id === enemy?.id); if (!d) { d = dmg[dmgI = (dmgI + 1) % dmg.length]; d.n = 0; d.x = point.x; d.y = point.y; d.z = point.z; d.dx = (G.rng() - .5) * 34; }
      d.id = enemy?.id; d.n += amount; d.t = .75; text(d.el, String(Math.round(d.n))); cls(d.el, 'wk', weak); cls(d.el, 'k', killed); d.el.style.display = 'block';
    }
  });
  on('enemy:kill', ({ enemy, src, weapon, weak, by }) => {
    const def = enemy?.def; if (!def) return; const p = by != null ? G.players.byId(by) : src === 'player' ? G.player : null;
    if (src === 'player') { if (local(by)) { HM.kind = weak ? 'kh' : 'k'; HM.life = HM.t = .4; } push(p?.name ?? 'Asset 11', p?.color ?? '#e8590c', weapon, def.name, weak ? 'weak' : ''); if (weak && local(by)) callout(def.boss ? 'Vent hit' : 'Headshot'); }
    else if (src === 'streak') push(weapon === 'orbital' ? 'Hammerfall' : 'Overwatch', '#e4dfd2', weapon ?? 'gunship', def.name);
    else push(B[weapon]?.name ?? 'Turret', '#e4dfd2', weapon ?? 'turret', def.name);
  });
  const push = (a, color, how, b, kind = '') => {
    const k = a + how + b; let r = rows.find(x => x.key === k && x.t < 3.5);
    if (r) { r.count++; r.t = 0; text(r.n, `×${r.count}`); return; }
    r = freeRows.pop() ?? rows.pop(); const i = rows.indexOf(r); if (i >= 0) rows.splice(i, 1);
    r.t = 0; r.key = k; r.count = 1; text(r.a, a); css(r.a, '--who', color); html(r.g, gun(how)); text(r.b, b); text(r.n, ''); attr(r.el, 'data-kind', kind); r.el.classList.remove('out'); feed.prepend(r.el); rows.unshift(r);
  };
  let lost = 0, lostT = 0, dryT = 0, scrap = 0, scrapT = 0;
  on('ent:die', () => { lost++; lostT = .6; });
  on('turret:empty', ({ ent }) => { if (clockT - dryT > 14 || !dryT) { dryT = clockT; U.toast(`${ent?.def?.name ?? 'Turret'} is out of ${(C.ITEMS[ent?.def?.ammo]?.name ?? 'ammo').toLowerCase()}`, 'warn', 'dry'); } });
  on('score', ({ amount, label, kind }) => { if (kind === 'assist') return; // turret kills belong to the feed, not the middle of the screen
    POP.sum += amount; POP.t = 1.9; if (kind !== 'medal') { const last = POP.list[0]; if (last?.label === label && last.age < .8) { last.amount += amount; last.age = 0; } else { POP.list.unshift({ label, amount, age: 0, kind }); POP.list.length = Math.min(4, POP.list.length); } } POP.dirty = true; });
  on('medal', ({ name }) => MED.q.push({ g: 'chev', name })); on('rank', ({ n }) => MED.q.push({ g: 'check', name: `Rank ${n}`, rank: true }));
  on('player:hurt', ({ amount, from }) => { if (!from) return; let a = arcs.find(q => q.t > .5 && Math.hypot(q.x - from.x, q.z - from.z) < 3) ?? arcs.reduce((m, q) => q.t < m.t ? q : m); a.x = from.x; a.z = from.z; a.t = 1.4; a.k = clamp(.8 + amount / 60, .8, 1.35); });
  on('player:wind', () => callout('Second opinion')); on('player:die', () => { downT = C.PLAYER.respawn * N(G.mods.respawn, 1); POP.t = 0; }); on('player:spawn', () => { downT = 0; ghost = 1; });
  on('core:hurt', () => { alarm = 2.6; }); on('build:deny', () => { denyT = .4; t5 = 0; }); on('build:toggle', () => { t5 = 0; }); on('view', () => { t5 = t10 = 0; peek = null; setTimeout(resize, 30); });
  on('enemy:grenade', ({ pos, time }) => { if (!pos) return; const n = nades.reduce((m, q) => q.t < m.t ? q : m); n.pos = pos; n.t = N(time, 2.6); });
  on('night', ({ on: dark }) => { if (dark) say('Night', G.night.has ? 'They see half as far. Follow the torches, and keep it quiet' : 'They see half as far, and so do you. Follow the torches', 'info', 5.5); });
  on('camp:clear', ({ level, loot, town, name, quiet }) => { if (town) say(`${name} is free`, town === 2 ? 'A whole city less for him to be president of' : 'The next assault will be weaker', 'good', 5); else say('Camp cleared', quiet ? 'Nobody raised the alarm' : 'The next assault will be weaker', 'good', 4); const got = O(loot) ?? gained(); if (Object.keys(got).length) U.toast(town ? 'Left behind in the square' : 'Taken from the camp', 'good', 'camp', Object.entries(got).map(([k, n]) => `<span class="loot">${item(G, k)}${num(n)}</span>`).join('')); });
  // Stock is paid out before we hear about the camp, so compare with the last look at the shelves.
  const shelf = {}, gained = () => { const o = {}; for (const k in C.ITEMS) { const n = Math.floor(N(G.factory.stock?.[k]) - N(shelf[k])); if (n > 2) o[k] = n; } return o; };
  // Crossing into another kind of country: say so once, and not again for wobbling along the border.
  on('biome', ({ id, name }) => { const k = id ?? name; if (!name || k === PL.id) return; const back = k === PL.was && clockT - PL.at < 25; PL.was = PL.id; PL.id = k; PL.at = clockT; if (back || G.state.mode !== 'play') return; text(plN, name); text(plS, survey.whereabouts(G.player.pos.x, G.player.pos.z)); PL.t = 4.5; });
  on('world:ready', () => { PL.id = PL.was = null; PL.t = 0; });
  on('enemy:telegraph', ({ enemy }) => { if (enemy?.pos) nudge(enemy.pos, 1.1); }); on('enemy:shot', ({ enemy }) => { if (enemy) enemy._shot = clockT; });
  // ['North road', 'South-east road'] → "the north and south-east roads"
  const names = a => { const l = gateNames(a); if (!l.length) return ''; const kind = l[0].split(' ').at(-1), same = l.every(n => n.endsWith(' ' + kind)), w = l.map(n => (same ? n.slice(0, -kind.length - 1) : n).toLowerCase()); return `the ${w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w.at(-1)}` : w[0]}${same ? ` ${kind}${w.length > 1 ? 's' : ''}` : ''}`; };
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
  const gateNames = a => (Array.isArray(a) ? a : []).map(g => typeof g === 'number' ? survey.gates()[g]?.name : S(g?.name, S(g))).filter(Boolean);
  const say = (title, sub, kind, sec = 3.4) => { text(banT, title); text(banS, sub ?? ''); show(banS, sub); attr(banner, 'data-kind', kind); BAN.t = BAN.len = sec; };
  on('wave:warn', ({ wave, name, set }) => { const g = names(O(G.waves.next)?.gates); say(set ? `${name} in 20 seconds` : `Assault ${wave} in 20 seconds`, set ? cap(`from ${g}`) : g ? `${S(name) ? `${name} from` : 'From'} ${g}` : S(name), 'warn'); });
  // the other side's moves
  const where = (x, z) => survey.whereabouts(x, z), LEVEL = ['', 'Patrols are out, and sabotage teams look for whatever you left unguarded', 'More soldiers on the roads, and more of them answer a call for help', 'Specialists are being sent for you', 'Everything he has is on the road'];
  on('command:level', ({ level, name }) => say(name, LEVEL[level] ?? '', 'warn', 5.5)); on('hunt:warn', () => say('Specialists are after you', 'Four of them, and they know where you are', 'hot', 5));
  on('enemy:call', ({ enemy, id, time }) => { const e = enemy ?? G.enemies.byId?.(id); if (e) calls.push({ e, t: N(time, 4.5) }); });
  on('enemy:backup', ({ time, n, x, z }) => { say('He got through', `${n} more in ${time} seconds${x || z ? `, from the camp ${where(x, z)}` : ''}`, 'hot', 4.5); });
  on('arty:warn', ({ x, z, eta, type }) => { say('Shells incoming', `${cap(where(x, z))}, in ${eta} seconds`, 'hot', 4.5); pings.unshift({ pos: { x, y: 0, z }, t: eta + 6, name: 'Shells', color: '#ff5a4a' }); pings.length = Math.min(4, pings.length); });
  on('arty:heard', ({ first }) => { if (first) say('They have artillery', 'Your map shows roughly where. It gets clearer with every salvo', '', 5); }); on('arty:found', () => say('Their gun is on your map', 'Shell it, fly there or walk in', 'good', 5)); on('arty:down', ({ how }) => say(how === 'camp' ? 'That gun is gone with the camp' : 'Their gun has stopped', '', 'good', 4));
  on('raid:warn', ({ type, x, z }) => { say(`They are attacking your ${S(B[type]?.name, 'building').toLowerCase()}`, cap(where(x, z)), 'hot', 5); pings.unshift({ pos: { x, y: 0, z }, t: 25, name: B[type]?.name ?? 'Raid', color: '#ff5a4a' }); pings.length = Math.min(4, pings.length); });
  const thing = type => S(B[type]?.name, 'building').toLowerCase(), post = l => S(C.COMMAND.camps[l], 'Camp').toLowerCase(), chips = o => Object.entries(O(o) ?? {}).map(([k, n]) => `<span class="loot">${item(G, k)}${num(n)}</span>`).join('');
  on('patrol:saw', ({ id, type, x, z, time }) => { const e = G.enemies.byId?.(id); if (e) calls.push({ e, t: N(time, 9), what: `Reporting your ${thing(type)}` }); U.toast(`A patrol has seen your ${thing(type)} ${where(x, z)}`, 'warn', 'eye'); });
  on('report', ({ type, x, z, soon }) => { say(`They have reported your ${thing(type)}`, soon ? `${cap(where(x, z))}. Expect a demolition team` : `${cap(where(x, z))}. It is in the file now`, 'warn', 5); });
  on('convoy:go', ({ how, level, x, z, seen }) => { if (seen) U.toast(how === 'grow' ? `Supply convoy on its way to the ${post(level)} ${where(x, z)}` : `Convoy on its way to set up a camp ${where(x, z)}`, 'warn', 'truck'); });
  on('convoy:halt', () => U.toast('The convoy has stopped. The men are getting out', 'warn', 'truck')); on('convoy:open', () => U.toast('Nobody is guarding the truck. Walk up to it and take the cargo', 'good', 'truck'));
  on('convoy:down', ({ how, loot, goal, level }) => { say('Convoy stopped', goal === 'grow' ? `The ${post(level)} stays as it is` : 'No new camp today', 'good', 4); U.toast(how === 'taken' ? 'Taken from the truck' : 'Saved from the fire', 'good', 'truck', chips(loot)); });
  const sends = o => Object.entries(O(o) ?? {}).map(([k, n]) => `<span class="loot">${item(G, k)}${num(n)}</span>`).join(''); on('stock:old', ({ left }) => { U.toast('You now carry what you build with', 'good', 'old1'); if (left > 0) U.toast('The rest is still in the core: walk up and take it. Put crates at the end of those belts', 'good', 'old2'); }); on('town:free', ({ name, gives }) => { if (gives) U.toast(`${name} will give you this every five minutes`, 'good', 'town', sends(gives)); }); on('town:gift', ({ name, gives, to }) => U.toast(to === 'crate' ? `In the crate in ${name}` : `${name} has loaded your ${to}`, 'good', 'gift' + name, sends(gives))); on('town:lost', ({ name }) => U.toast(`They have taken ${name} back`, 'bad', 'town'));
  on('camp:supplied', ({ how, level, x, z }) => U.toast(how === 'grow' ? `A convoy got through. There is a ${post(level)} ${where(x, z)}` : how === 'retake' ? `They have moved back in ${where(x, z)}` : `They have set up a checkpoint ${where(x, z)}`, 'warn', 'camp'));
  on('radio:lost', ({ why }) => U.toast(why === 'power' ? 'A radio tower has no power' : 'A radio tower is down', 'warn', 'radio'));
  on('plans:put', ({ n, wait, bad, asked, made, fly }) => { const a = [n ? `${n} placed` : '', wait ? fly && !asked ? `drones will build ${fly}${wait > fly ? `, ${wait - fly} planned` : ''}` : asked ? `${wait} sent to the host` : made ? `${made} being made` : `${wait} planned` : '', bad ? `${bad} did not fit` : ''].filter(Boolean); U.toast(a.join(', '), bad && !n ? 'warn' : 'good', 'plans'); }); on('plans:taken', ({ n, cut }) => U.toast(`${plural(n, 'building')} ${cut ? 'picked up' : 'copied'}`, 'good', 'plans')); on('plans:done', () => U.toast('Every plan is built', 'good', 'plans'));
  on('veh:ready', ({ kind }) => U.toast(`${C.VEHICLES.yours[kind].name} ready at the motor pool`, 'good', 'veh')); on('veh:lost', ({ kind }) => say(`${C.VEHICLES.yours[kind].name} lost`, '', 'hot', 4));
  on('rebuild', ({ n, left, made }) => { U.toast([n ? `${plural(n, 'building')} back up` : '', made ? `${made} being made` : '', left > made ? `${left - made} planned. Bring the parts` : ''].filter(Boolean).join(', '), n || made ? 'good' : 'warn', 'rebuild'); });
  on('ent:hurt', ({ ent }) => { if (ent?.type === 'transmitter') mastHurt = 2.4; });
  on('finale:stage', ({ stage }) => say(stage >= C.FINALE.stages.length ? 'The transmitter is up' : `Transmitter: ${C.FINALE.stages[stage].name.toLowerCase()} next`, stage >= C.FINALE.stages.length ? 'Give it 10,000 kW and go on the air' : '', 'good', 4)); on('finale:off', ({ why }) => { if (why === 'lost') say('The transmitter is down', 'Hold on, then build it again', 'hot', 5); }); on('palace:go', () => say('He does not accept it', `He is in the palace in ${G.palace.where?.name ?? 'the capital'}. Go and see him`, 'hot', 7)); on('palace:stage', ({ stage, n, back }) => { if (back) say('They have the square back', n > 0 ? `The Guard, ${n + 1} of 3, is waiting for you` : 'Go back when you are ready', 'hot', 5); if (stage === 2) say(n > 1 ? `The Guard, ${n} of 3` : 'They have seen you', n > 1 ? 'Out of both wings' : 'Take the square', 'hot', 4); if (stage === 3) say('The doors are open', 'His office is up the stairs', 'good', 5); if (stage === 4) say('Nobody left but him', 'He is behind the desk', 'good', 5); }); on('win', ({ stats }) => say(`${stats.regime.short} has resigned`, 'They are putting their guns down', 'good', 7));
  on('set:clear', ({ name, intel }) => queueMicrotask(() => say(`${name} is beaten`, `+${intel} intel`, 'good', 5)));
  on('wave:start', ({ wave, boss, last, set, name, sub }) => { peak = 1; if (set) return say(name, sub, 'hot', 5); if (last) return say('On the air', 'Everyone he has left is coming. Protect the transmitter', 'hot', 5); const out = G.palace?.here ? ' at home' : ''; say(boss ? `Assault ${wave}${out}: Dredge` : `Assault ${wave}${out}`, boss ? 'Its vents glow before it fires. Shoot them.' : cap(names(O(G.waves.next)?.wave === wave ? G.waves.next.gates : null)), 'hot'); });
  on('wave:clear', ({ wave, bonus }) => { const n = G.story?.regime?.n; queueMicrotask(() => { const r = G.story?.regime; say(`Assault ${wave} held`, r?.n > n ? 'Government overthrown' : r?.name ? r.stability <= C.FINALE.floor ? `${r.short} is down to ${C.FINALE.floor}%, the lowest he goes without the transmitter` : `${r.short}: ${Math.ceil(r.stability)}% in control` : N(bonus) ? `+${num(bonus)} points` : '', 'good'); }); }); // a tick later: the story has counted this assault by then
  on('core:die', () => say('The core is gone', '', 'hot', 5));
  on('supply', ({ kind, n }) => { gains[kind] = (gains[kind] ?? 0) + n; gainT = 1.8; gain(); }); on('pack:got', ({ item, n }) => { gains[item] = (gains[item] ?? 0) + n; gainT = 1.8; gain(); });
  const gain = () => html(aGain, Object.entries(gains).map(([k, n]) => `<span>+${num(n)} ${item(G, k)}</span>`).join(''));
  let hintT = 0, hintFor = ''; obj.addEventListener('pointerdown', e => { if (!G.input.touch) return; e.preventDefault(); hintT = hintT > 0 ? 0 : 14; });
  on('objective', ({ text: s, done }) => { obj.classList.remove('flash'); void obj.clientWidth; obj.classList.add('flash'); if (done && s) U.toast(s, 'good'); });
  const pings = []; on('ping', ({ pos, by }) => { const p = by != null ? G.players.byId(by) : G.player; pings.unshift({ pos: { x: pos.x, y: pos.y ?? 0, z: pos.z }, t: 9, name: p?.name ?? '', color: p?.color ?? '#e8590c' }); pings.length = Math.min(4, pings.length); });
  on('mode', ({ mode }) => { if (mode === 'infil' || mode === 'menu') { peak = peakT = 1; POP.t = POP.sum = 0; POP.list.length = 0; BAN.t = MED.t = 0; MED.q.length = 0; downT = alarm = 0; pings.length = 0; for (const r of rows.splice(0)) { r.el.remove(); freeRows.push(r); } for (const a of arcs) a.t = 0; for (const q of nades) q.t = 0; } if (mode === 'infil') text(inf.lastChild, `The first assault arrives in ${clock(G.state.timer)}.`); });

  const nudge = (pos, sec) => { const b = bearing(pos.x, pos.z); if (Math.abs(b) < .6) return; const a = threats.find(q => q.on > 0 && Math.hypot(q.x - pos.x, q.z - pos.z) < 4) ?? threats.reduce((m, q) => q.on < m.on ? q : m); a.x = pos.x; a.z = pos.z; a.on = Math.max(a.on, sec); };

  // ================================================================ every frame
  function fast(real, fps, play) {
    ops.update(real, play, fps);
    const p = G.player, wp = G.weapons, d = W[wp.cur], busy = U.blocking, building = G.build.active === true;
    // crosshair
    const seen = fps && play && !busy && p.alive !== false, ads = N(p.adsT), wheel_ = p.ride && p.seat === 0, a = !seen || wheel_ ? 0 : building ? .9 : clamp(1 - ads * 1.8, 0, 1) * (p.st?.sprint ? .35 : 1);
    css(cross, 'opacity', a.toFixed(2));
    if (a > 0) {
      attr(cross, 'data-c', building ? 'tool' : CLASS[d?.cls] ?? 'rifle');
      const gap = building ? 4 : clamp(Math.tan(N(wp.spread, 2) * DEG) / Math.tan(N(G.camera.fov, 80) * DEG / 2) * h / 2, 3, h * .24), c = cross.children, g = gap.toFixed(1);
      tr(c[0], `translate(${-g}px,0)`); tr(c[1], `translate(${g}px,0)`); tr(c[2], `translate(0,${-g}px)`); tr(c[3], `translate(0,${g}px)`);
    }
    show(vRing, seen && wheel_); show(vDot, seen && wheel_); if (seen && wheel_) { // the ring is where you look, the dot is where the gun points by now
      const v = p.ride, D = G.vehicles.info[v.kind], L = Math.max(12, Math.hypot(G.vehicles.aimPoint.x - v.x, G.vehicles.aimPoint.z - v.z)); v2.set(v.x - Math.sin(v.ty) * L, v.y + D.turret.at[1] + D.gun.at[1] + Math.tan(v.gp) * L, v.z - Math.cos(v.ty) * L); const s = project(v2); show(vDot, !s.behind); tr(vDot, `translate(${(s.x - w / 2).toFixed(1)}px,${(s.y - h / 2).toFixed(1)}px)`); cls(vRing, 'on', v.on);
    }
    const scoped = seen && !building && d?.scope && ads > .9 && typeof p.breath === 'number'; show(breath, scoped); if (scoped) text(breathT, G.input.device === 'keys' || typeof G.input.steady === 'boolean' ? 'Hold your breath' : 'Steady'); if (scoped) tr(brF, `scaleX(${clamp(p.breath, 0, 1).toFixed(2)})`);
    // hitmarker
    if (HM.t > 0) { HM.t -= real; const k = 1 - clamp(HM.t / HM.life, 0, 1); attr(hit, 'data-k', HM.kind); css(hit, 'opacity', (k < .45 ? 1 : 1 - (k - .45) / .55).toFixed(2)); const dead = HM.kind[0] === 'k', q = Math.max(0, 1 - k * (dead ? 7 : 5)); /* a small snap, a firmer one for a kill: it says yes without covering what you shot at */ tr(hit, `scale(${(dead ? 1 + .35 * q * q : (1 + HM.power * .2) * (1 + .22 * q * q)).toFixed(3)})`); } else css(hit, 'opacity', '0');
    // damage arcs and threat arrows
    for (const q of arcs) if (q.t > 0) { q.t -= real; css(q.el, 'opacity', q.t <= 0 || !seen ? '0' : clamp(q.t * 1.4, 0, .95).toFixed(2)); tr(q.el, `rotate(${(bearing(q.x, q.z) / DEG).toFixed(1)}deg) scale(${q.k.toFixed(2)})`); }
    for (const q of threats) if (q.on > 0 || q.vis) { q.on -= real; const b = bearing(q.x, q.z), vis = q.on > 0 && seen && Math.abs(b) > .5; q.vis = vis; css(q.el, 'opacity', vis ? clamp(q.on * 3, 0, .9).toFixed(2) : '0'); if (vis) tr(q.el, `translate(${(Math.sin(b) * h * .3).toFixed(1)}px,${(-Math.cos(b) * h * .3).toFixed(1)}px) rotate(${(b / DEG).toFixed(1)}deg)`); }
    // live grenades: which way, and how close
    for (const q of nades) { if (q.t <= 0 && !q.vis) continue; q.t -= real; const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, far = Math.hypot(dx, dz), vis = q.t > 0 && seen && far < 13; q.vis = vis; css(q.el, 'opacity', vis ? clamp((13 - far) / 3, .25, 1).toFixed(2) : '0'); if (!vis) continue; const b = bearing(q.pos.x, q.pos.z), k = clamp(1.7 - far / 13, .8, 1.6); tr(q.el, `translate(${(Math.sin(b) * h * .27).toFixed(1)}px,${(-Math.cos(b) * h * .27).toFixed(1)}px) scale(${k.toFixed(2)})`); tr(q.a, `rotate(${(b / DEG).toFixed(0)}deg) translateY(-1.75rem)`); }
    if (shotT > 0) { shotT -= real; css(shot, 'opacity', clamp(shotT * 5, 0, 1).toFixed(2)); }
    // floating numbers
    for (const q of dmg) if (q.t > 0) { q.t -= real; if (q.t <= 0) { q.el.style.display = 'none'; continue; } const s = project(q); const k = 1 - q.t / .75; css(q.el, 'opacity', s.off ? '0' : Math.min(1, q.t * 5).toFixed(2)); tr(q.el, `translate(${(s.x + 14 + q.dx * k).toFixed(1)}px,${(s.y - 12 - 46 * k * (1.6 - k * .6)).toFixed(1)}px)`); }
    // score
    if (POP.t > 0) { POP.t -= real; show(pops, true); css(pops, 'opacity', clamp(POP.t * 4, 0, 1).toFixed(2)); if (POP.dirty) { POP.dirty = false; text(popSum, `+${num(POP.sum)}`); popRows.forEach((r, i) => { const q = POP.list[i]; show(r, q); if (q) { text(r.firstChild, q.label ?? ''); text(r.lastChild, num(q.amount)); cls(r, 'alt', q.kind !== 'kill'); } }); } for (const q of POP.list) q.age += real; }
    else if (POP.sum) { POP.sum = 0; POP.list.length = 0; show(pops, false); }
    // compass
    if (fps) {
      const head = ((-N(p.yaw) / DEG) % 360 + 360) % 360; tr(strip, `translate3d(${(-(head + 180) * ppd).toFixed(1)}px,0,0)`); let i = 0;
      const put = (x, z, g, kind, color, clampIt) => { const m = cmarks[i]; if (!m) return; let b = bearing(x, z) / DEG; if (Math.abs(b) > 57) { if (!clampIt) return; b = Math.sign(b) * 57; } i++; html(m, glyph(g)); attr(m, 'data-k', kind); css(m, 'color', color ?? ''); show(m, true); tr(m, `translateX(${(b * ppd).toFixed(1)}px)`); return b; };
      const c = survey.home(), hd = Math.hypot(c.x - p.pos.x, c.z - p.pos.z); let label = ''; const near = (b, name) => { if (b != null && Math.abs(b) < 5) label = name; };
      near(put(c.x, c.z, 'core', alarm > 0 ? 'alarm' : 'core', null, true), `Home, ${metres(hd)}`);
      for (const g of coming) near(put(g.x, g.z, 'gate', G.state.phase === 'assault' ? 'hot' : 'gate'), `${g.name}, ${metres(Math.hypot(g.x - p.pos.x, g.z - p.pos.z))}`);
for (const q of camps) near(put(q.x, q.z, q.town ? 'town' : 'camp', 'camp'), `${q.town ? q.name : C.COMMAND.camps[q.level] ?? 'Camp'}, ${metres(Math.hypot(q.x - p.pos.x, q.z - p.pos.z))}`); for (const q of G.command.movers) if (q.kind === 'convoy' && Math.hypot(q.x - p.pos.x, q.z - p.pos.z) < 420) near(put(q.x, q.z, 'truck', 'camp', '#ffb347'), `Convoy, ${metres(Math.hypot(q.x - p.pos.x, q.z - p.pos.z))}`); const wp = survey.waypoint; if (wp) near(put(wp.x, wp.z, 'flag', 'way', null, true), `Waypoint, ${metres(Math.hypot(wp.x - p.pos.x, wp.z - p.pos.z))}`);
      const o = O(O(G.objectives.current)?.marker); if (o) near(put(o.x, o.z, 'mark', 'obj', null, true), metres(Math.hypot(o.x - p.pos.x, o.z - p.pos.z)));
      for (const q of G.players.list) if (!q.local && q.alive) near(put(q.pos.x, q.pos.z, 'chev', 'mate', q.color), q.name); for (const q of pings) near(put(q.pos.x, q.pos.z, 'ping', 'ping', q.color, true), q.name);
      for (; i < cmarks.length; i++) show(cmarks[i], false); text(cName, label);
    }
    // markers in the world: faint over the crosshair; out of view in first person they dock under the compass instead of
    // sliding over the gun
    let m = 0; const docked = [0, 0]; const place = (pos, g, kind, label, color, lift) => {
      const e = marks[m++]; if (!e) return; v2.set(pos.x, pos.y + lift, pos.z); const s = project(v2); let x = s.x - w / 2, y = s.y - h / 2, turn = 0, out = false;
      if (fps) { out = s.behind || Math.abs(x) > w / 2 - 50 || y > h * .3 || y < -h * .5 + 5.6 * rem; if (out) { const b = bearing(pos.x, pos.z); x = clamp(b / DEG * ppd, -56 * ppd, 56 * ppd); y = -h / 2 + (4.9 + docked[x > 0 ? 1 : 0]++ * 1.6) * rem; turn = Math.abs(b) < .5 ? (s.behind || y > 0 ? 180 : 0) : b > 0 ? 90 : -90; } }
      else { const mx = w * .5 - 40, my = h * .3; if (s.behind) { x = -x; y = Math.abs(y) + h; } out = s.behind || Math.abs(x) > mx || Math.abs(y) > my; if (out) { const k = Math.min(mx / Math.max(1, Math.abs(x)), my / Math.max(1, Math.abs(y))); x *= k; y *= k; turn = Math.atan2(y, x) / DEG + 90; } }
      const near = fps && !out && Math.hypot(x, y) < Math.max(60, h * .075);
      show(e.el, true); html(e.g, glyph(g)); attr(e.el, 'data-k', kind); css(e.el, 'color', color ?? ''); css(e.el, 'opacity', near ? '.35' : '1'); text(e.t, label); cls(e.el, 'out', out); cls(e.el, 'dock', out && fps); cls(e.el, 'r', out && fps && x > 0); if (out) tr(e.a, `rotate(${turn.toFixed(0)}deg)`); tr(e.el, `translate(${(x + w / 2).toFixed(1)}px,${(y + h / 2).toFixed(1)}px)`);
    };
    if (play && !busy) { const o = O(O(G.objectives.current)?.marker); if (o) place(o, 'mark', 'obj', fps ? metres(Math.hypot(o.x - p.pos.x, o.z - p.pos.z)) : '', null, 1.6); const wp = survey.waypoint; if (wp) place(wp, 'flag', 'way', fps ? metres(Math.hypot(wp.x - p.pos.x, wp.z - p.pos.z)) : '', null, 2); const hm = survey.home(), hd = Math.hypot(hm.x - p.pos.x, hm.z - p.pos.z); if (fps && hd > 150) place(home3.set(hm.x, 0, hm.z), 'core', 'home', `Home ${metres(hd)}`, null, 9); for (const q of pings) place(q.pos, 'ping', 'ping', q.name, q.color, 1); for (const t of G.convoys?.list ?? []) if ((t.st === 'halt' || t.st === 'go') && Math.hypot(t.x - p.pos.x, t.z - p.pos.z) < 130) place(v2.set(t.x, G.world.heightAt(t.x, t.z), t.z), 'truck', 'truck', t.hp < t.max ? `${Math.ceil(t.hp / t.max * 100)}%` : fps ? metres(Math.hypot(t.x - p.pos.x, t.z - p.pos.z)) : '', '#ffb347', 3.9); for (let i = calls.length - 1; i >= 0; i--) { const q = calls[i]; q.t -= G.time.dt; if (q.t <= 0 || q.e.dead || (G.auth !== false && !q.e.calling)) { calls.splice(i, 1); continue; } place(q.e.pos, 'radio', 'call', `${q.what ?? 'Calling for help'} ${Math.ceil(q.t)}`, '#ff5a4a', 2.35); } }
    for (; m < marks.length; m++) show(marks[m].el, false);
    // health ghost trail
    const f = clamp(N(p.hp, 100) / N(p.maxHp, 100), 0, 1); ghost = f > ghost ? f : Math.max(f, ghost - real * .55); tr(hpF, `scaleX(${f.toFixed(3)})`); tr(hpG, `scaleX(${ghost.toFixed(3)})`);
    // ammo: the numbers a player reads mid-fight
    if (d) { const full = wp.magOf?.(wp.cur) ?? d.mag, mag = N(wp.mag?.[wp.cur], full), r = wp.reloading, rl = typeof r === 'number'; text(aMag, String(Math.floor(mag))); tr(aBar, `scaleX(${clamp(rl ? r : mag / full, 0, 1).toFixed(3)})`); cls(ammo, 'rl', rl); }
  }
  const calls = [], v2 = new THREE.Vector3(), home3 = new THREE.Vector3(); let coming = [], camps = [];

  // ================================================================ ten times a second
  function mid(fps, play) {
    const st = G.state, wp = G.weapons, d = W[wp.cur], p = G.player, assault = st.phase === 'assault', nx = O(G.waves.next);
    coming = gateNames(nx?.gates).map(n => survey.gates().find(g => g.name === n)).filter(Boolean); camps = fps ? survey.camps(p.pos.x, p.pos.z, 170).filter(q => !q.cleared && survey.known(q.x, q.z)) : []; if (survey.waypoint && Math.hypot(survey.waypoint.x - p.pos.x, survey.waypoint.z - p.pos.z) < 7) { survey.waypoint = null; U.toast('You are at the waypoint', 'info'); }
    // health
    const hp = Math.ceil(N(p.hp, 100)); text(hpN, String(Math.max(0, hp))); cls(health, 'low', hp / N(p.maxHp, 100) < .35);
    // ammo
    if (d) {
      const cost = d.cost ?? 1, full = wp.magOf?.(wp.cur) ?? d.mag, mag = N(wp.mag?.[wp.cur], full), left = d.ammo ? Math.floor(N(wp.reserve?.[d.ammo]) / cost) : Infinity, low = mag <= Math.ceil(full * .25) && full > 1, rl = typeof wp.reloading === 'number';
      text(aRes, left === Infinity ? '∞' : num(left)); text(aName, d.name); html(aGun, gun(wp.cur)); cls(ammo, 'low', !d.melee && (low || mag <= 0)); cls(ammo, 'blade', d.melee);
      const near = G.supply.near === true;
      text(aNote, rl ? 'Reloading' : mag <= 0 && left <= 0 ? 'No ammo. Make some, or find a locker' : mag <= 0 ? 'Empty. Press R' : low && left > 0 ? 'Low. Press R' : left <= 0 ? 'Last magazine' : ''); cls(aNote, 'on', aNote._t);
      const cap = C.GRENADE.max + N(G.mods.grenades), n = N(wp.grenades); let g = ''; for (let i = 0; i < cap; i++) g += glyph('grenade', i < n ? 'has' : ''); html(aNade, g);
      const own = Array.isArray(wp.owned) ? wp.owned : [], near3 = [...new Set([wp.cur, ...recent, ...own])].filter(id => own.includes(id)).slice(0, 3); if (G.input.touch) { show(more, own.length > 3); text(more, rack ? 'Less' : `+${own.length - 3}`); cls(aSlots, 'all', rack); } for (const s of slotEls) { const L = wp.slots?.[W[s.dataset.id].slot], mine = own.includes(s.dataset.id); show(s, G.input.touch ? mine && (rack || own.length < 4 || near3.includes(s.dataset.id)) : mine && L?.[0] === s.dataset.id); cls(s, 'on', G.input.touch ? s.dataset.id === wp.cur : W[s.dataset.id].slot === d.slot); }
    }
    { const h = low.offsetHeight; if (h !== lowH) { lowH = h; host()?.style.setProperty('--low', `${h}px`); } } // the radio stands on top of whatever is in the corner
    // killstreaks
    const score = N(G.streaks.score), gs = O(G.streaks.gunship);
    show(streaks, score > 0 || gs || sk.some(s => G.streaks.ready?.[s.id])); // nothing to show before the first point
    for (const s of sk) { const rdy = !!G.streaks.ready?.[s.id], act = s.id === 'gunship' && gs, k = act ? gs.t / (25 * N(G.mods.gunTime, 1)) : rdy ? 1 : (score % (s.d.need * N(G.mods.streak, 1))) / (s.d.need * N(G.mods.streak, 1)); cls(s.n, 'ready', rdy); cls(s.n, 'act', act); tr(s.fill, `scaleY(${k.toFixed(2)})`); text(s.pc, act ? Math.ceil(gs.t) + ' s' : rdy ? 'Ready' : `${Math.floor(k * 100)}%`); }
    // wave sign
    const rem_ = N(G.waves.remaining); if (assault) { peak = Math.max(peak, rem_); peakT = 1; } else peakT = Math.max(peakT, st.timer);
    const pal = G.finale?.on !== true && !!G.palace?.here; cls(wave, 'hot', assault && !pal); if (G.finale?.on !== true && !pal) { wNum._h = null; if (wNum.firstElementChild) wNum._t = null; text(wNum, String(assault ? st.wave : N(nx?.wave, st.wave + 1))); }
    const airs = G.finale?.on === true, leftS = airs ? N(G.finale.left) : 0; cls(wave, 'air', airs || pal); if (airs || pal) html(wNum, glyph(airs ? 'operation' : 'town'));
    cls(wave, 'plot', !airs && !pal && !!nx?.set); const pg = pal ? G.palace.goal : null; text(wTitle, pal ? G.palace.text : airs ? 'On the air, hold for' : assault ? 'Hostiles left' : nx?.set ? `${nx.name} in` : `Assault ${N(nx?.wave, st.wave + 1)} in`); text(wBig, pal ? G.palace.stage === 2 ? `${num(G.palace.left)} left` : pg ? `${num(Math.round(Math.hypot(pg.x - G.player.pos.x, pg.z - G.player.pos.z)))} m` : '' : airs ? clock(leftS) : assault ? num(rem_) : clock(st.timer)); cls(wBig, 'soon', !assault && !pal && st.timer <= 20);
    tr(wBar, `scaleX(${clamp(pal ? [0, 0, (G.palace.lots[0] - 1) / 3, .8, 1][G.palace.stage] : assault ? rem_ / peak : st.timer / peakT, 0, 1).toFixed(3)})`);
    const comp = assault || pal ? null : O(nx?.comp); show(wComp, comp && Object.keys(comp).length); if (comp) html(wComp, Object.entries(comp).filter(([, n]) => n > 0).map(([t, n]) => `<span title="${C.ENEMIES[t]?.name ?? t}"${C.ENEMIES[t]?.boss ? ' class="bs"' : ''}>${glyph(foe(t))}<b>${n}</b></span>`).join(''));
    const gl = assault || pal ? '' : names(nx?.gates); show(wGates, gl || pal); cls(wGates, 'home', pal); cls(wGates, 'hot', pal && assault); if (pal) text(wGates, assault ? `At home: ${plural(rem_, 'hostile')} left` : `At home: ${nx?.set ? nx.name : `assault ${N(nx?.wave, st.wave + 1)}`} in ${clock(st.timer)}`); else if (gl) text(wGates, `${S(nx.name) && !nx.set ? `${nx.name} from` : 'From'} ${gl}`);
    const ears = N(G.command?.feeding); show(wHear, !assault && !pal && ears > 0 && N(nx?.wave) > 2); if (ears) text(wHear, `${plural(ears, 'camp')} in earshot ${ears > 1 ? 'send' : 'sends'} men`); const why_ = assault || pal ? '' : WHY[S(nx?.why)] ?? ''; show(wWhy, why_); if (why_) text(wWhy, why_);
    const can = !assault && !pal && play && st.timer > 4; show(wEarly, can); const down_ = N(G.rebuild?.n); show(wFix, play && down_ > 0); if (down_) text(wFixT, `Rebuild ${plural(down_, 'lost building')}`); if (can) text(wEarlyT, `Start now for +${num(Math.round(st.timer * C.WAVES.earlyBonus / 10) * 10)}`);
    // core
    const ce = O(G.factory.core); if (ce) { const f = clamp(ce.hp / ce.maxHp, 0, 1); tr(coreHp, `scaleX(${f.toFixed(3)})`); text(coreT, num(ce.hp)); cls(core, 'alarm', alarm > 0); cls(core, 'low', f < .35); text(coreLab, alarm > 0 ? small() ? 'Under attack' : 'Core under attack' : f < .35 ? 'Core critical' : 'Core'); }
    const rg = st.result?.regime ? { name: 1, short: st.result.regime.short, stability: 0 } : G.story?.regime; show(regime, !!rg?.name); if (rg?.name) { text(regLab, rg.short); text(regT, st.result ? 'Resigned' : `${Math.ceil(N(rg.stability))}%`); tr(regBar, `scaleX(${clamp(N(rg.stability) / 100, 0, 1).toFixed(3)})`); }
    const lv = N(G.command?.level); show(hunt, (lv > 0 || st.wave > 0) && !st.result); text(hunt.children[1], G.command.name); [...hunt.lastChild.children].forEach((q, i) => css(q, 'opacity', (i < lv ? 1 : i === lv ? .2 + .5 * N(G.command.thick) : .2).toFixed(2))); cls(hunt, 'high', lv > 2);
    const me = O(G.finale?.ent), oq = !me && G.orders?.cur && (G.orders.frac > 0 || G.factory.byType('terminal').length) ? G.orders : null; show(mast, me || oq); if (oq) { text(mastLab, small() ? `Order ${oq.n + 1}` : `Order ${oq.n + 1}: ${oq.cur.name}`); text(mastT, `${Math.floor(oq.frac * 100)}%`); tr(mastBar, `scaleX(${oq.frac.toFixed(3)})`); cls(mast, 'alarm', false); cls(mast, 'low', false); } if (me) { const up = G.finale.stage >= C.FINALE.stages.length, f = up ? clamp(me.hp / me.maxHp, 0, 1) : (G.finale.stage + G.finale.done) / C.FINALE.stages.length; mastHurt -= G.time.real || 0; text(mastLab, up ? 'Transmitter' : `Transmitter, ${C.FINALE.stages[G.finale.stage].name.toLowerCase()}`); text(mastT, up ? num(me.hp) : `${Math.floor(f * 100)}%`); tr(mastBar, `scaleX(${f.toFixed(3)})`); cls(mast, 'alarm', mastHurt > 0 && up); cls(mast, 'low', up && f < .35); }
    // objective
    const o = O(G.objectives.current); show(obj, o && S(o.text)); if (o) { if (G.input.touch) { if (hintFor !== o.id) { hintFor = o.id; hintT = 16; } hintT -= .1; const calm = st.phase !== 'assault' || ['defend', 'wave1', 'hold', 'palace'].includes(o.id) || !small(); if (!calm) hintT += .1; cls(obj, 'open', hintT > 0 && calm); } text(oText, S(o.text)); text(oHint, S(o.hint)); const goal = N(o.goal), has = goal > 1; show(oNum, has); show(oBarBox, has); if (has) { text(oNum, `${Math.min(goal, Math.floor(N(o.progress)))} / ${goal}`); tr(oBar, `scaleX(${clamp(N(o.progress) / goal, 0, 1).toFixed(3)})`); } }
    // interaction prompt: plain text, or { key, text, progress }
    rideT = p.ride ? rideT + (G.time.real || .016) : 0; const fl = p.ride?.kind === 'heli', box = fl && p.seat === 0 && !p.ride.dying ? p.ride.load ? p.ride.land || p.ride.y - G.world.heightAt(p.ride.x, p.ride.z) < 6 ? '[F] Put the crate down' : '' : G.air.under(p.ride) ? '[F] Pick up the crate' : '' : '', rideP = p.ride ? box || ((fl ? p.ride.land && (rideT > 14 || p.seat > 0) : rideT < 6) ? '[E] Get out' : '') : G.rails?.near ? `[E] ${G.rails.near.text}` : G.palace?.near ? `[E] ${G.palace.near.text}` : G.stairs?.near ? `[E] ${G.stairs.near.text}` : O(G.vehicles.near) ? `[E] ${G.vehicles.near.seats[0] ? 'Ride along in' : G.vehicles.near.kind === 'heli' ? 'Fly' : 'Drive'} the ${C.VEHICLES.yours[G.vehicles.near.kind].name.toLowerCase()}` : ''; const v_ = O(p.ride); show(vBox, v_ && p.seat === 0); show(ammo, !(v_ && p.seat === 0)); if (v_ && p.seat === 0) { const Y = C.VEHICLES.yours[v_.kind], f = clamp(v_.hp / v_.max, 0, 1); text(vN, Y.name); text(vHpT, `${num(Math.ceil(v_.hp))} / ${num(v_.max)}`); tr(vHp, `scaleX(${f.toFixed(3)})`); cls(vBox, 'low', f < .35); const fuel = fl ? clamp(v_.fuel / G.air.tank(), 0, 1) : 0, cap = G.vehicles.mags(v_.kind); show(vMain.parentNode, fl || cap); text(vMain, fl ? `${Math.ceil(fuel * 100)}%` : String(v_.shells)); text(vMainL, fl ? 'fuel' : `of ${cap} shells`); tr(vRe, `scaleX(${(fl ? fuel : clamp(1 - G.vehicles.reload / (Y.reload * N(G.mods.vehReload, 1)), 0, 1)).toFixed(2)})`); cls(vMain.parentNode, 'low', fl && fuel < .2); text(vBelt, num(Math.floor(v_.belt))); text(vNote, fl ? v_.dying ? 'Going down' : v_.served ? v_.fuel < G.air.tank() || v_.hp < v_.max || v_.shells < cap || v_.belt < Y.belt ? 'Repairing, rearming and refuelling' : 'Ready to go' : v_.land ? v_.fuel <= 0 ? 'No fuel. A helipad fills it from cans' : v_.spool < .85 ? 'Starting up' : `${G.input.device === 'pad' ? 'A' : G.input.device === 'touch' ? 'The up arrow' : 'Space'} lifts off` : `${Math.max(0, Math.round(v_.y - G.world.heightAt(v_.x, v_.z)))} m up${cap ? `, ${v_.shells} rockets` : ''}${v_.load ? ', carrying a crate' : ''}` : v_.served ? v_.hp < v_.max || v_.shells < Y.shells || v_.belt < Y.belt ? 'Repairing and rearming' : 'Ready to go' : !Y.shells ? 'E gets out' : 'F fires the roof gun, E gets out'); }
    const q = G.build.prompt || rideP, raw = typeof q === 'string' ? q : S(O(q)?.text), taking = N(G.build.removeT), hands = G.input.device !== 'keys' && /\[E\]/.test(raw), ps = G.input.device === 'touch' ? raw.replace(/  ·  Hold \[E\] /, ' · hold to ').replace(/^Hold \[E\] /, 'Hold to ').replace(/\[\w+\] ?/g, '') : G.input.device === 'pad' ? raw.replace(/Hold \[E\] /g, '[E] ') : raw, on_ = play && !U.blocking && (taking > 0 || ps && !(hands && G.input.device === 'touch')); U.prompt = hands && play ? ps : ''; show(prompt, on_);
    if (on_) {
      const sig = taking > 0 ? `Removing ${S(O(G.build.hover)?.def?.name, 'building').toLowerCase()}` : G.input.device + (O(q)?.key ?? '') + ps;
      if (prompt._sig !== sig) { prompt._sig = sig; const parts = (taking > 0 ? sig : G.input.device === 'touch' || /\[/.test(ps) ? ps : O(B[G.build.sel])?.tool ? ps : `[E] ${ps}`).split(/\s+·\s+/); prompt.replaceChildren(...parts.map(t => el('span', 'pp', ...t.split(/\[(\w+)\]/).map((x, i) => i % 2 ? key(x === 'E' ? 'KeyE' : x) : x.trim() || null))), promptBar); }
      const pr = taking > 0 ? taking : O(q)?.progress; show(promptBar, typeof pr === 'number'); if (typeof pr === 'number') tr(promptBar, `scaleX(${clamp(pr, 0, 1).toFixed(2)})`);
    }
    // power shortfall
    const pwr = O(G.factory.power), short = pwr && pwr.demand > 0 && N(pwr.sat, 1) < .98; show(power, short && play); if (short) text(power.lastChild, pwr.supply <= 0 ? 'No power. Machines have stopped' : `Power short. Machines run at ${Math.round(pwr.sat * 100)}%`);
    // threats: close, unseen, closing in
    if (fps && play) for (const e of G.enemies.list ?? []) { if (e.dead) continue; const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, dd = dx * dx + dz * dz; if (dd < 81 || (dd < 900 && clockT - N(e._shot, -9) < .5)) nudge(e.pos, .35); }
    show(lookHint, play && fps && !U.blocking && !G.input.locked && !G.input.lockRefused && !G.input.touch && G.input.device !== 'pad' && !document.hidden && p.alive !== false && G.input.wantLock);
  }

  // ================================================================ five times a second
  const statusOf = createStatus(G);
  function slow(fps, play) {
    let b = null; for (const e of G.enemies.list ?? []) if (e.def?.boss && !e.dead) { b = e; break; } show(boss, b && play); if (b) { text(bossName, b.def.name); tr(bossHp, `scaleX(${clamp(b.hp / b.maxHp, 0, 1).toFixed(3)})`); }
    const mates = G.players.list.filter(q => !q.local); show(squad, mates.length); sq.forEach((s, i) => { const q = mates[i]; show(s.el, q); if (!q) return; text(s.n, q.name); css(s.c, 'background', q.color); cls(s.el, 'dead', !q.alive); const talk = G.voice.heard(q.id), sees = talk || (q.alive ? '' : 'down') || (G.voice.isMuted(q.id) ? 'muted' : ''); if (s.sees !== sees) { s.sees = sees; html(s.s, sees === 'down' ? 'Down' : sees === 'muted' ? glyph('micoff') : sees ? glyph(sees === 'radio' ? 'radio' : 'voice') : ''); } cls(s.el, 'talk', talk); tr(s.b, `scaleX(${clamp(q.hp / q.maxHp, 0, 1).toFixed(2)})`); });
    const V = G.voice, talkOn = mates.length > 0 && V.on; show(vSet, talkOn); if (talkOn) {
      const at = G.radio.at(G.player.pos), bars = at.q > 0 ? Math.max(1, Math.ceil(at.q * 4)) : 0, reach = V.reach().length, m = V.mic !== 'on' ? 'off' : V.tx || V.live ? 'live' : V.muted ? 'muted' : 'on', sig = m + (G.settings.voiceTalk ?? '') + V.fault; if (sig !== vWas) { vWas = sig; html(vMic, glyph(m === 'off' || m === 'muted' ? 'micoff' : 'mic')); text(vMicT, m === 'off' ? V.fault ? 'Microphone blocked' : 'Turn on microphone' : m === 'muted' ? 'Muted' : G.settings.voiceTalk === 'push' ? 'Hold to talk nearby' : 'Microphone on'); }
      cls(vSet, 'live', m === 'live'); cls(vRad, 'tx', V.tx); cls(vRad, 'none', !bars || !reach); text(vRadT, V.tx ? reach ? 'Sending' : 'Nobody in range' : !bars ? 'No tower in range' : !reach ? 'Nobody in range' : `Radio, ${reach} in range`); [...vBars.children].forEach((b, i) => cls(b, 'on', i < bars)); }
    for (const k in C.ITEMS) shelf[k] = N(G.factory.stock?.[k]);
    const building = G.build.active === true || !fps; attr(root, 'data-build', building && play ? '1' : null); if (play && building) buildBar(fps); if (play && !fps) resources();
    const hv = play && building ? O(G.build.hover) : null; show(info, hv && hv.def); if (hv?.def) card_(hv);
  }
  function buildBar(fps) {
    const F = G.factory, bd = G.build, sel = S(bd.sel, null), id = peek ?? sel, d = B[id];
    const pk = G.packs.me, tick_ = (bar._t = (bar._t | 0) + 1); for (const t of tools) {
      const open = !t.d.tech || G.unlocked.has(t.id), cnt = t.d.tool ? null : pk.count(t.id), poor = t.d.tool ? !pk.has(t.d.cost) : !cnt; html(t.ico, icon(G, t.id)); cls(t.n, 'on', sel === t.id); cls(t.n, 'poor', open && poor); cls(t.n, 'locked', !open); const near_ = open || G.research.available(t.d.tech); show(t.n, near_); if (near_) t.n.parentNode._any = tick_; html(t.lk, !open ? glyph('lock') : cnt ? `<b>${short(cnt)}</b>` : '');
      if (sel === t.id && t.n !== bar._sel) { bar._sel = t.n; if (bar.scrollWidth > bar.clientWidth) t.n.scrollIntoView({ block: 'nearest', inline: 'center' }); }
    }
    for (const g of bar.children) { const r = g.querySelector('.gr'); if (r?._any !== undefined) show(g, r._any === tick_); }
    const inHand = G.plans.mode ? 'plans' : B[sel]?.cat ?? null; if (inHand !== tabWas) { tabWas = inHand; if (inHand) tab = inHand; } // the tab follows what you pick, and stays where you left it otherwise
    if (tabs.find(q => q.id === tab)?.g.hidden) tab = 'logistics'; for (const q of tabs) { show(q.n, !q.g.hidden); cls(q.n, 'on', q.id === tab); cls(q.g, 'cur', q.id === tab); }
    if (tick_ % 6 === 1) root.style.setProperty('--bar', `${dock.offsetHeight}px`); show(card, d); if (d) {
      const open = !d.tech || G.unlocked.has(id); text(bName, d.name); text(bDesc, open ? d.desc : `Research ${C.TECH[d.tech].name.toLowerCase()} first. ${d.desc}`);
      text(bFacts, [`${d.size[0]} × ${d.size[1]}`, d.power > 0 ? `uses ${d.power} kW` : d.power < 0 ? `makes ${-d.power} kW` : ''].filter(Boolean).join(', ')); show(bRot, id === sel && !['wall', 'bastion', 'sandbag', 'razor', 'step', 'mine', 'chest', 'pole', 'locker', 'lamp', 'tesla'].includes(id)); G.camera.getWorldDirection(v); tr(bRot, `rotate(${(N(bd.rot) * 90 - Math.atan2(v.x, -v.z) / DEG).toFixed(0)}deg)`); // as seen on screen
      const mine = pk.count(id), q = pk.queue.reduce((a, o) => a + (o.recipe === id ? o.left : 0), 0), can = d.tool ? 0 : (cardT = cardId === id && cardT > 0 ? cardT - 1 : (cardCan = open ? G.packs.can(pk, id, 99) : 0, cardId = id, 8), cardCan);
      html(bHave, d.tool ? '' : `<b class="${mine ? '' : 'no'}">${mine ? `${num(mine)} in your backpack` : 'None in your backpack'}</b>${q ? ` <em>${num(q)} being made</em>` : ''}`); show(bHave, !d.tool);
      html(bCost, `${d.tool ? '' : '<i>To make one</i>'}${Object.entries(d.cost ?? {}).map(([k, n]) => { const have = pk.count(k), ok = have >= n || can > 0; return `<span class="${ok ? '' : 'no'}">${item(G, k)}<b>${n}</b><em>${have >= n ? `of ${num(have)}` : ok ? 'makes itself' : `need ${num(n - have)} more`}</em></span>`; }).join('')}`); show(bMake, sel === id && open && !d.tool); if (sel === id) { const per = d.drag ? 5 : 1; text(bMakeT, can ? `Make ${per > 1 ? Math.min(per, can) : 'one'}` : 'Not enough parts to make one'); cls(bMake, 'off', !can); }
    }
    attr(root, 'data-sel', sel ? '1' : null); const gh = O(bd.ghost), why = sel && gh ? S(gh.reason) : ''; show(bWhy, why); if (why) { html(bWhy, glyph('cross')); bWhy.append(why); bWhy._h = null; } cls(bWhy, 'deny', denyT > 0 && !still.matches); const note = why || !sel ? null : O(gh?.note); show(bNote, note); if (note) { text(bNote, note.text); cls(bNote, 'ok', note.ok); }
    const pm = G.plans.mode, nw = G.plans.todo.size; for (const q of PL_) cls(q.n, 'on', pm === q.id); show(waitT, nw); if (nw) text(waitT, `${plural(nw, 'plan')} waiting. Bring what they need. Click to forget`);
    show(keysets.place, !!sel); show(keysets.none, !sel && fps && !pm); show(keysets.tac, !sel && !fps && !pm); show(keysets.area, pm === 'copy' || pm === 'cut'); show(keysets.paste, pm === 'paste');
    if (pm) { // the card describes the blueprint in hand
      show(card, true); show(bRot, false); const V = G.plans.view, b = G.plans.clip, n = G.plans.picked.length;
      if (pm === 'paste' && b) { text(bName, b.name); text(bFacts, `${b.w} × ${b.h}, ${plural(b.ents.length, 'building')}`); text(bDesc, V.bad ? `${V.bad} will not fit here${V.reason ? `: ${V.reason.toLowerCase()}` : ''}` : V.lack ? 'What you are not carrying is made if you have the parts. The rest stays as a plan and goes up when you come by with it.' : 'Fits here.'); html(bCost, Object.entries(V.cells.length ? V.cost : G.plans.cost(b)).map(([k, q]) => { const have = N(F.stock?.[k]); return `<span class="${have >= q ? '' : 'no'}">${item(G, k)}<b>${num(q)}</b><em>of ${num(have)}</em></span>`; }).join('')); }
      else { text(bName, pm === 'cut' ? 'Cut' : 'Copy'); text(bFacts, n ? plural(n, 'building') : ''); text(bDesc, pm === 'cut' ? 'Drag a box over what you want to move. It comes down, and you get it back in hand.' : 'Drag a box over what you want to copy.'); html(bCost, ''); }
    }
  }
  function resources() {
    const F = G.factory, p = O(F.power) ?? {}; for (const id in cells) { const c = cells[id], n = N(F.stock?.[id]); show(c.c, n > 0); if (n > 0) { html(c.i, item(G, id)); text(c.n, short(n)); } }
    const d = N(p.demand), s = N(p.supply); text(pwT, small() ? `${num(d)} / ${num(s)} kW` : `${num(d)} of ${num(s)} kW`); tr(pwBar, `scaleX(${clamp(s ? d / s : d ? 1 : 0, 0, 1).toFixed(3)})`); cls(pw, 'bad', d > s); text(pwS, d > s ? 'Short: add generators' : 'Power in use');
  }
  function card_(e) {
    const d = e.def, s = statusOf(e); html(iIco, icon(G, e.type)); text(iName, d.name); tr(iHp, `scaleX(${clamp(e.hp / e.maxHp, 0, 1).toFixed(3)})`); text(iHpT, `${num(e.hp)} / ${num(e.maxHp)}`); html(iStat, glyph(s.ok ? 'check' : s.idle ? 'info' : 'warn')); iStat.append(s.text); iStat._h = null; attr(iStat, 'data-s', s.ok ? 'ok' : s.idle ? 'idle' : 'bad');
    const list = (o, label) => { const k = Object.entries(o ?? {}).filter(([, n]) => n > 0); return k.length ? `<div class="il"><span>${label}</span>${k.map(([i, n]) => `<b>${item(G, i)}${num(n)}</b>`).join('')}</div>` : ''; };
    const r = C.RECIPES[e.recipe]; html(iBody, (r ? `<div class="il"><span>Makes</span>${Object.entries(r.in).map(([i, n]) => `<b>${item(G, i)}${n}</b>`).join('')}${glyph('arrow', 'to')}${Object.entries(r.out).map(([i, n]) => `<b>${item(G, i)}${n}</b>`).join('')}</div>` : '') + list(e.inv, 'Holding') + list(e.out, 'Ready') + (d.power > 0 ? `<div class="il"><span>Power</span><b>${d.power} kW</b></div>` : d.power < 0 ? `<div class="il"><span>Supplies</span><b>${-d.power} kW</b></div>` : ''));
  }

  return {
    el: root, map, column, mapFeed: () => ({ coming, pings, alarm: alarm > 0 }),
    update(real) {
      const mode = G.state.mode, fps = !U.tactical, play = mode === 'play'; clockT += real; if (!sized && (sized = true)) resize();
      attr(root, 'data-view', G.view); show(root, mode !== 'menu' && mode !== 'boot'); show(inf, mode === 'infil'); if (mode === 'menu' || mode === 'boot') return;
      fast(real, fps, play); alarm -= real; denyT -= real;
      if ((t10 -= real) <= 0) { t10 = .1; mid(fps, play); } if ((t5 -= real) <= 0) { t5 = .2; slow(fps, play); } if ((t20 -= real) <= 0) { t20 = .05; map.draw(clockT, coming, pings, alarm > 0); }
      if (BAN.t > 0) { BAN.t -= real; show(banner, true); const a = Math.min(1, (BAN.len - BAN.t) * 6, BAN.t * 3); css(banner, 'opacity', clamp(a, 0, 1).toFixed(2)); css(banner, 'clip-path', still.matches ? 'none' : `inset(0 ${(50 - 50 * clamp((BAN.len - BAN.t) * 5, 0, 1)).toFixed(1)}%)`); } else show(banner, false); const loud = BAN.t > 0 && small(); if (loud !== !!U.loud) { U.loud = loud; attr(host(), 'data-loud', loud ? '1' : null); }
      if (MED.t > 0) { MED.t -= real; css(medal, 'opacity', clamp(Math.min(MED.t * 4, (MED.len - MED.t) * 9), 0, 1).toFixed(2)); if (MED.t <= 0) show(medal, false); } else if (MED.q.length) { const m = MED.q.shift(); MED.t = MED.len = MED.q.length > 1 ? .8 : m.rank ? 2.4 : 1.4; html(medal.firstChild, glyph(m.g)); text(medal.lastChild, m.name); cls(medal, 'rank', m.rank); show(medal, true); }
      for (let i = rows.length - 1; i >= 0; i--) { const r = rows[i]; r.t += real; if (r.t > 6 && !r.el.classList.contains('out')) r.el.classList.add('out'); if (r.t > 6.4) { r.el.remove(); rows.splice(i, 1); freeRows.push(r); } }
      for (let i = pings.length - 1; i >= 0; i--) if ((pings[i].t -= real) <= 0) pings.splice(i, 1);
      if (PL.t > 0) { PL.t -= real; show(placeCard, play && PL.t > 0); css(placeCard, 'opacity', clamp(Math.min(PL.t * 1.4, (4.5 - PL.t) * 2.5), 0, 1).toFixed(2)); }
      if (gainT > 0) { gainT -= real; css(aGain, 'opacity', clamp(gainT * 3, 0, 1).toFixed(2)); if (gainT <= 0) { gains = {}; gain(); } }
      if (lostT > 0 && (lostT -= real) <= 0) { U.toast(lost === 1 ? 'Building lost' : `${lost} buildings lost`, 'bad', 'lost'); lost = 0; }
      const dead = play && G.player.alive === false; show(down, dead); attr(root, 'data-down', dead ? '1' : null); if (dead) { downT = N(G.player.respawnIn, Math.max(0, downT - G.time.dt)); text(downN, downT > 0 ? String(Math.ceil(downT)) : ''); text(downS, 'Back at the core in a moment. Your streak is gone, your factory is not.'); }
    },
  };
}

// What a building is doing, in plain words. A string from the factory wins if it offers one.
function createStatus(G) {
  const C = G.cfg, name = k => (C.ITEMS[k]?.name ?? k).toLowerCase(), any = o => Object.values(o ?? {}).some(n => n > 0);
  return e => {
    const d = e.def, t = e.type, bad = text => ({ text }), idle = text => ({ text, idle: true }), ok = text => ({ text, ok: true });
    if (e.hp < e.maxHp * .4) return bad('Badly damaged. Hold E to repair');
    const raw = S(G.factory.statusOf?.(e));
    if (raw) { const say = { 'No power: needs a pole nearby': `No power. Put a pole within ${C.BUILDINGS.pole.supply} tiles`, 'No power': 'No power. Its grid needs a generator', 'Low power': `Low power. Running at ${Math.round(N(e.sat) * 100)}%`, 'Ore exhausted': 'The ore here is used up', 'Nothing takes its ore': 'Nothing takes its ore. Put a conveyor at its front', 'Output blocked': 'Blocked. What it feeds is full', 'Pick a recipe': 'No recipe yet. Press E to pick one', 'Pick a research project': 'No research picked. Press T', 'Out of ammo': 'Out of ammo. Press E to load it by hand' }[raw] ?? raw; if (d.ammo && e.ammo > 0) return /^Low/.test(raw) ? bad(`Low: ${num(e.ammo)} shots left`) : ok(`Armed, ${num(e.ammo)} shots loaded`); return /^(Working|Digging|Analysing|Armed|Live|Connected|Running)/.test(raw) ? ok(raw) : /^(Waiting|Standing by|\d)/.test(raw) ? idle(raw) : bad(say); }
    if (d.power > 0 && N(e.sat, 1) <= 0) return bad(`No power. Needs a pole within ${C.BUILDINGS.pole.supply} tiles`);
    const slow = d.power > 0 && N(e.sat, 1) < .98 ? `Running at ${Math.round(e.sat * 100)}%: power is short` : '';
    if (t === 'drill') return !e.ore ? bad('Not on ore') : slow ? bad(slow) : e.active ? ok(`Digging ${name(e.ore)}`) : bad('Blocked: nothing takes the ore away');
    if (t === 'pump') return !e.ore ? bad('Not on an oil seep') : slow ? bad(slow) : e.active ? ok('Pumping crude oil') : bad('Blocked: nothing takes the oil away');
    if (t === 'terminal') return !G.orders.cur ? ok('Every order has shipped') : ok(`Order ${G.orders.n + 1}, ${G.orders.cur.name}: ${Math.floor(G.orders.frac * 100)}%`); if (t === 'depot' || t === 'station') return raw ? /No |lost|gone|Too|Full/.test(raw) ? bad(raw) : ok(raw) : idle(d.desc); if (t === 'turbine') return e.active || e.inv?.fuel > 0 ? ok('Burning fuel') : bad('Out of fuel'); if (t === 'solar') return ok('Making 60 kW'); if (t === 'pylon') return raw ? idle(raw) : idle('Reaches 42 m to the next pylon');
    if (t === 'furnace') return slow && e.active ? bad(slow) : e.active ? ok('Smelting') : any(e.out) ? bad('Output is full') : idle('Waiting for ore, plates or scrap');
    if (d.makes) { const r = C.RECIPES[e.recipe]; if (!r) return bad('No recipe yet. Press E to pick one'); if (!G.research.recipe(e.recipe)) return bad('Not researched'); if (e.active) return slow ? bad(slow) : ok(`Making ${name(Object.keys(r.out)[0])}`); const miss = Object.entries(r.in).filter(([k, n]) => N(e.inv?.[k]) < n).map(([k]) => name(k)); return miss.length ? bad(`Waiting for ${miss.join(' and ')}`) : bad('Output is full'); }
    if (t === 'generator') return e.active || N(e.inv?.coal) > 0 ? ok('Burning coal') : bad('Out of coal');
    if (t === 'lab') return !G.research.active ? bad('No research picked. Press T') : e.active ? (slow ? bad(slow) : ok(`Studying ${C.TECH[G.research.active].name.toLowerCase()}`)) : idle(`Waiting for ${Object.keys(C.TECH[G.research.active].cost).filter(k => G.research.wants(k)).map(name).join(' or ') || 'data'}`);
    if (d.ammo) return N(e.ammo) > 0 ? ok(`${num(e.ammo)} rounds loaded`) : bad(`Empty. Needs ${name(d.ammo)}`);
    if (t === 'tesla') return slow ? bad(slow) : ok('Charged');
    if (t === 'inserter') return e.held ? ok(`Carrying ${name(e.held)}`) : slow ? bad(slow) : idle('Waiting for something to move');
    if (t === 'belt' || t === 'splitter' || t === 'tunnel') return e.items?.length ? ok(`Moving ${name(e.items[0].id)}`) : idle('Empty');
    if (t === 'chest' || t === 'warehouse') { let n = 0; for (const k in e.inv) n += e.inv[k]; return idle(n ? `${num(n)} of ${d.capacity} items` : 'Empty'); }
    if (t === 'pole') return idle('Powers machines within 5 tiles'); if (t === 'locker') return any(e.inv) ? ok('Refills the guns of whoever stands here') : bad('Empty. Put ammunition in'); if (t === 'core') return idle('Keep it standing');
    return idle(d.desc);
  };
}
