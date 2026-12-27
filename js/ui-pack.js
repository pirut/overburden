// Things in hands and in boxes: the backpack with its crafting menu (I), whatever a crate or a machine holds (E), and the recipe
// picker of a machine. Click a stack to move it. Shift moves all of that kind, the right button half a stack.
import { el, svg, glyph, gun, item, icon, text, html, show, cls, attr, tr, num, N, S, clamp } from './ui-kit.js';

export function createPackPanels(G, U, { closer, btn }) {
  const C = G.cfg, RE = C.RECIPES, T = C.TECH, B = C.BUILDINGS, F = () => G.factory, me = () => G.packs.me, iname = k => C.ITEMS[k]?.name ?? k, low = k => iname(k).toLowerCase(), outOf = id => Object.keys(RE[id].out)[0];
  const ORDER = Object.keys(C.ITEMS), RANK = Object.fromEntries(ORDER.map((k, i) => [k, C.ITEMS[k].build ? i - 1000 : i])), touchy = () => G.input.device !== 'keys'; let mouse = true; addEventListener('pointerdown', e => { mouse = e.pointerType === 'mouse'; }, true);

  // ================================================================ a grid of stacks
  const stacks = o => { const L = []; for (const k of Object.keys(o ?? {}).filter(k => o[k] >= 1 && C.ITEMS[k]).sort((a, b) => RANK[a] - RANK[b])) { let n = Math.floor(o[k]); const s = C.stackOf(k); while (n > 0 && L.length < 240) { L.push([k, Math.min(n, s)]); n -= s; } } return L; };
  function grid(least, pick, info) { // pick(item, n, how) with how = 'stack' | 'half' | 'all'
    const box = el('div', 'pslots'), cells = []; let list = [];
    const cellAt = i => { const ico = el('span', 'ico'), n = el('b'), b = el('button', 'slot', ico, n); b.type = 'button'; const go = how => { const q = list[i]; if (q) pick(q[0], how === 'half' ? Math.ceil(q[1] / 2) : how === 'all' ? 1e9 : q[1], how); }; b.addEventListener('click', e => go(e.shiftKey ? 'all' : 'stack')); b.addEventListener('contextmenu', e => { e.preventDefault(); if (mouse) go('half'); }); const tell = () => { const q = list[i]; info?.(q ? q[0] : null); }; b.addEventListener('pointerenter', tell); b.addEventListener('focus', tell); box.append(b); return { b, ico, n }; };
    return { el: box, fill(o) { list = stacks(o); const want = Math.max(least, list.length); while (cells.length < want) cells.push(cellAt(cells.length)); cells.forEach((c, i) => { const q = list[i]; show(c.b, i < want); if (i >= want) return; html(c.ico, q ? icon(G, q[0]) : ''); text(c.n, q ? num(q[1]) : ''); cls(c.b, 'none', !q); const name = q ? `${iname(q[0])}, ${q[1]}` : ''; if (c.b._l !== name) { c.b._l = name; c.b.title = q ? iname(q[0]) : ''; name ? c.b.setAttribute('aria-label', name) : c.b.removeAttribute('aria-label'); c.b.tabIndex = q ? 0 : -1; } }); return list.length; } };
  }
  const full = () => U.toast('Your backpack is full', 'warn', 'full'), click = () => G.audio?.play?.('pickup', { vol: .6 });
  // The heading over a backpack grid: how full it is
  const carried = () => { const t = el('span', 'dimt'), h = el('h3', 'bh', 'You carry', t); return { el: h, update() { const u = me().used; text(t, `${u} of ${G.packs.SLOTS} slots`); cls(t, 'bad', u >= G.packs.SLOTS); } }; };

  // ================================================================ the crafting menu, shared by hands and machines
  function menu(tabs, { act, verb, state }) { // act(id, how) on a click, state(id) → {n, off, on, badge}
    const bar = el('div', 'ctabs'), wrap = el('div', 'cgrid'), dIco = el('span', 'ico'), dName = el('b'), dSub = el('span', 'dimt'), dText = el('p', 'cd'), dIn = el('div', 'cin'), dBtns = el('div', 'cbt'), det = el('div', 'cdet', el('div', 'ch', dIco, el('div', '', dName, dSub)), dText, dIn, dBtns), M = { tab: tabs[0].id, look: null };
    const all = {}; for (const t of tabs) { t.b = btn('ctab', () => M.go(t.id), t.name); bar.append(t.b); for (const id of t.list) { const ico = el('span', 'ico'), n = el('b'), lk = el('span', 'lk'), b = el('button', 'cslot', ico, n, lk); b.type = 'button'; b.dataset.id = id; b.addEventListener('click', e => { M.look = id; M.held = 9; if (mouse && !touchy()) act(id, e.shiftKey ? 'all' : 'one'); M.paint(); }); b.addEventListener('contextmenu', e => { e.preventDefault(); if (mouse) { M.look = id; act(id, 'five'); M.paint(); } }); const over = () => { M.look = id; M.paint(); }; b.addEventListener('pointerenter', () => { if (mouse) over(); }); b.addEventListener('focus', over); all[id] = { id, tab: t.id, b, ico, n, lk }; wrap.append(b); } }
    const keys = verb.map(([label, how]) => { const b = btn('btn small', () => { if (M.look) act(M.look, how); M.paint(); }, label); dBtns.append(b); return { b, how }; });
    Object.assign(M, { el: el('div', 'cmenu', bar, wrap, det), all, keys, det, bar, wrap,
      go(t) { M.tab = t; if (all[M.look]?.tab !== t) M.look = tabs.find(q => q.id === t).list.find(id => G.research.recipe(id)) ?? null; M.paint(); },
      paint() {
        for (const t of tabs) cls(t.b, 'on', t.id === M.tab); show(bar, tabs.length > 1);
        for (const id in all) { const c = all[id], vis = c.tab === M.tab; show(c.b, vis); if (!vis) continue; const q = state(id), open = G.research.recipe(id); html(c.ico, icon(G, outOf(id))); cls(c.b, 'on', !!q.on); cls(c.b, 'shut', !open); cls(c.b, 'poor', open && !!q.off); cls(c.b, 'look', M.look === id); text(c.n, open ? q.badge ?? '' : ''); html(c.lk, open ? '' : glyph('lock')); c.b.title = iname(outOf(id)); }
        const id = M.look; show(det, !!id); if (!id) return; const r = RE[id], out = outOf(id), open = G.research.recipe(id), q = state(id), d = B[out], per = r.out[out];
        html(dIco, icon(G, out)); text(dName, iname(out)); text(dSub, q.sub ?? ''); text(dText, !open ? `Research ${T[r.tech].name.toLowerCase()} first.${d ? ` ${d.desc}` : ''}` : d?.desc ?? q.text ?? ''); show(dText, dText._t);
        html(dIn, Object.entries(r.in).map(([k, n]) => { const have = me().count(k), ok = have >= n, make = !ok && G.packs.byHand(k) && G.packs.can(me(), k, n - have) >= n - have; return `<span class="${q.plain ? '' : ok ? '' : make ? 'mk' : 'no'}">${item(G, k)}<b>${n}</b><em>${iname(k)}${q.plain ? '' : ok ? `, you have ${num(have)}` : make ? ', made on the way' : `, you have ${num(have)}`}</em></span>`; }).join('') + `<span class="tm">${glyph('clock')}<b>${+r.time.toFixed(1)} s</b><em>${per > 1 ? `makes ${per}` : 'each'}</em></span>`);
        for (const k of keys) { const w = q.keys?.[k.how]; show(k.b, open && w !== null); k.b.disabled = !!q.off; if (w) text(k.b, w); cls(k.b, 'main', open && !q.off && k.how === verb[0][1]); }
      } });
    return M;
  }

  // ================================================================ the backpack
  const kinds = [['bag', 'Backpack'], ['guns', 'Guns'], ['made', 'Production']], pInfo = el('p', 'pinfo'), pHead = carried(), pGrid = grid(24, k => { if (B[k] && !B[k].tool) { U.close(); G.build.select(k); } }, k => text(pInfo, !k ? HOWTO() : B[k] ? `${iname(k)}. Click to take it in your hand and place it.` : iname(k)));
  const HOWTO = () => '', queue = el('div', 'cqueue'), qHead = el('h3', 'bh', 'Being made', el('span', 'dimt')), qCells = [];
  const make = (id, how) => { const open = G.research.recipe(id), drag = B[outOf(id)]?.drag; if (!open) { U.toast(`Research ${T[RE[id].tech].name.toLowerCase()} first`, 'warn', 'craft'); return; } const n = { one: drag ? 5 : 1, five: drag ? 25 : 5, all: 500 }[how], can = G.packs.can(me(), id, n); if (!can) { U.toast(`Not enough parts for ${low(outOf(id))}`, 'warn', 'craft'); return; } F().handCraft(id, can); G.audio?.play?.('recipe', { vol: .5 }); fT = 0; };
  const craft = menu(C.CRAFT_TABS.map(t => ({ ...t })), { act: make, verb: [['Craft 1', 'one'], ['Craft 5', 'five'], ['Craft all', 'all']], state(id) { const can = G.research.recipe(id) ? cans[id] ?? 0 : 0, drag = B[outOf(id)]?.drag, have = me().count(outOf(id)); return { off: !can, badge: can ? can >= 99 ? '99' : String(can) : '', sub: have ? `You carry ${num(have)}` : 'You carry none', keys: { one: `Craft ${drag ? 5 : 1}`, five: `Craft ${drag ? 25 : 5}`, all: 'Craft all' } }; } }); let cans = {}, canT = 0, fT = 0;
  // Guns, cheapest road first. Bars compare them: damage in a second, reach, and how fast you move with it.
  const gList = el('div', 'gunlist'), gWhy = el('p', 'sub bad'), gunsEl = el('div', 'scroll guns', el('p', 'sub', 'Research unlocks a gun, and you make it from what you carry. One is enough for the whole squad: the others collect theirs at the core or a locker.'), gWhy, gList), GW = C.WEAPONS, per = d => d.dmg * (d.pellets ?? 1) * Math.min(d.rof, d.auto ? 9999 : 330) / 60, top = f => Math.max(...G.arms.ladder.map(id => f(GW[id]))), meters = [['Damage', d => Math.pow(per(d) / top(per), .6)], ['Reach', d => Math.pow(d.range / top(q => q.range), .6)], ['Speed', d => (d.move - .7) / .35]];
  const cards = G.arms.ladder.map(id => {
    const d = GW[id], st = el('span', 'gst'), cost = el('span', 'inp'), f = el('i', 'fill'), bar = el('i', 'bar thin', f), go = btn('btn', () => { const s = G.arms.state(id); if (s === 'locked') { U.close(); U.open('research', d.tech); return; } const why = G.arms.order(id); text(gWhy, why); show(gWhy, why); fT = 0; fab.update(0); }, 'Build it');
    const e = el('div', 'gcard', svg(gun(id), 'gart'), el('div', 'gtop', el('b', '', d.name), el('span', 'gcls', d.cls)), el('p', '', d.desc), el('div', 'gmeters', ...meters.map(([n, m]) => { const i = el('i'); i.style.width = `${Math.round(Math.max(.06, Math.min(1, m(d))) * 100)}%`; return el('div', '', el('span', '', n), el('i', 'gm', i)); })), cost, st, bar, go); gList.append(e); return { id, d, e, st, cost, go, bar, f };
  });
  const fillGuns = () => { for (const g of cards) {
    const s = G.arms.state(g.id), open = s === 'open', lack = open ? G.arms.lacks(g.id) : [], t = T[g.d.tech]; if (g.s !== s) { g.s = s; attr(g.e, 'data-s', s); } show(g.cost, open || s === 'locked'); if (open || s === 'locked') html(g.cost, Object.entries(g.d.parts).map(([k, n]) => { const h = me().count(k); return `<span class="part ${s === 'locked' || h >= n ? '' : 'no'}" title="${iname(k)}">${item(G, k)}<b>${s === 'locked' ? n : `${num(Math.min(h, n))}/${n}`}</b></span>`; }).join(''));
    text(g.st, { have: 'Yours', ready: 'Ready. Collect it at the core', making: `Making it, ${Math.ceil((1 - G.arms.frac(g.id)) * g.d.make)} s`, queued: 'Next in line', locked: t ? 'Not researched yet' : '' }[s] ?? (lack.length ? `Short of ${lack.map(([k]) => low(k)).join(' and ')}` : 'You carry everything it takes')); cls(g.st, 'ok', s === 'have' || s === 'ready' || open && !lack.length);
    show(g.bar, s === 'making'); if (s === 'making') tr(g.f, `scaleX(${G.arms.frac(g.id).toFixed(3)})`); show(g.go, open || s === 'locked'); text(g.go, s === 'locked' ? 'See research' : 'Build it'); cls(g.go, 'main', open && !lack.length); g.go.disabled = open && lack.length > 0; } };
  // What the whole site makes and uses
  const table = el('div', 'table'), rows = {}; table.append(el('div', 'tr hd', el('span', '', 'Item'), el('span', '', 'You carry'), el('span', '', 'Made'), el('span', '', 'Used'), el('span', '', 'Net a minute'))); const madeEl = el('div', 'scroll made', el('p', 'sub', 'What the whole site made and used in the last minute.'), table), noMade = el('p', 'sub', 'Nothing yet. Put a drill on some ore.'); madeEl.append(noMade);
  const fillMade = () => { const ra = F().rates ?? {}; let any = false; for (const k of ORDER) { const q = ra[k], m = Math.round(N(q?.made)), u = Math.round(N(q?.used)), net = m - u; if (!rows[k]) { if (!m && !u) continue; const i = el('span', 'tn'), n = el('b'), a = el('span'), b = el('span'), t = el('span'), r = el('div', 'tr', el('span', 'in', i, iname(k)), n, a, b, t); let next = null; for (const o of ORDER.slice(ORDER.indexOf(k) + 1)) if (rows[o]) { next = rows[o].r; break; } table.insertBefore(r, next); rows[k] = { r, i, n, a, b, t }; } const c = rows[k]; show(c.r, m || u); if (!m && !u) continue; any = true; html(c.i, item(G, k)); text(c.n, num(me().count(k))); text(c.a, m ? num(m) : ''); text(c.b, u ? num(u) : ''); text(c.t, net ? `${net > 0 ? '+' : '−'}${num(Math.abs(net))}` : 'even'); cls(c.t, 'neg', net < 0); cls(c.t, 'pos', net > 0); } show(noMade, !any); };

  const bagEl = el('div', 'scroll halves pk2', el('div', 'pcol', pHead.el, pGrid.el, pInfo, qHead, queue), el('div', 'pcol', el('h3', 'bh', 'Craft'), craft.el)), tabs = kinds.map(([id, name]) => ({ id, b: btn('tab', () => tab(id), name) })), facEl = el('section', 'full fab', el('header', '', el('div', 'tabs', ...tabs.map(t => t.b)), closer()), bagEl, gunsEl, madeEl); let at = 'bag';
  const tab = t => { at = t; for (const q of tabs) cls(q.b, 'on', q.id === t); show(bagEl, t === 'bag'); show(gunsEl, t === 'guns'); show(madeEl, t === 'made'); show(gWhy, false); fT = canT = 0; fab.update(0); };
  const paintQueue = () => { // one square for each thing in line. Click one to drop it
    const Q = me().queue; show(qHead, Q.length); show(queue, Q.length); if (!Q.length) return; text(qHead.lastChild, Q.some(q => q.on) ? 'click one to cancel it' : 'waiting for parts');
    for (let i = 0; i < Math.max(Q.length, qCells.length); i++) { let c = qCells[i]; if (!c) { const ico = el('span', 'ico'), n = el('b'), f = el('i', 'qf'), b = btn('slot', () => { F().cancelCraft(i); fT = 0; }, f, ico, n); c = qCells[i] = { b, ico, n, f }; queue.append(b); } const q = Q[i]; show(c.b, !!q); if (!q) continue; html(c.ico, icon(G, outOf(q.recipe))); text(c.n, num(q.left)); tr(c.f, `scaleY(${q.on ? clamp(q.t, 0, 1).toFixed(2) : 0})`); c.b.setAttribute('aria-label', `Cancel ${iname(outOf(q.recipe))}`); }
  };
  const fab = {
    el: facEl, open(want) { craft.go(craft.tab); tab(want && kinds.some(k => k[0] === want) ? want : 'bag'); (at === 'guns' ? cards.find(g => !g.go.hidden && !g.go.disabled && G.arms.state(g.id) === 'open')?.go ?? tabs[1].b : craft.all[craft.look]?.b ?? tabs[0].b)?.focus({ preventScroll: true }); },
    get tab() { return at; }, show(t) { tab(t === 'parts' ? 'bag' : t); }, craft,
    update(dt) {
      if (at === 'bag') paintQueue(); if ((fT -= dt) > 0) return; fT = .15; if (at === 'guns') { fillGuns(); return; } if (at === 'made') { fillMade(); return; }
      if ((canT -= .15) <= 0) { canT = .4; cans = {}; for (const id in craft.all) if (craft.all[id].tab === craft.tab && G.research.recipe(id)) cans[id] = G.packs.can(me(), id, 99); }
      pHead.update(); pGrid.fill(me().items); craft.paint();
    },
  };
  craft.bar.addEventListener('click', () => { canT = fT = 0; });

  // ================================================================ a crate, a machine, a depot: what is inside
  const bName = el('h2'), bStat = el('p', 'bstat'), bHead = carried(); let ent = null, bT = 0;
  const put = (k, n) => { if (!F().entities.has(ent.id)) return; if (!F().suits(ent, k)) { U.toast(`${ent.def.name} does not take ${low(k)}`, 'warn', 'suits'); return; } if (!F().accepts(ent, k)) { U.toast(`${ent.def.name} has enough ${low(k)}`, 'warn', 'suits'); return; } F().insertByHand(ent, k, n); click(); bT = 0; };
  const get = (k, n) => { if (!F().entities.has(ent.id)) return; if (me().room(k) < 1) { full(); return; } F().takeOut(ent, k, n); click(); bT = 0; };
  const bBag = grid(24, put), bIn = grid(8, get), bOut = grid(4, get), bInH = el('h3', 'bh', el('span'), el('span', 'dimt')), bOutH = el('h3', 'bh', el('span'), el('span', 'dimt')), bWork = el('div', 'bwork'), bBar = el('i', 'fill'), bBarB = el('div', 'bar', bBar);
  const STORE = ['chest', 'warehouse', 'core'], AMMO = Object.keys(C.AMMO_PER_BOX);
  const bAll = btn('btn small', () => { if (!F().takeOut(ent, '*')) full(); else click(); bT = 0; }, 'Take all'), bLike = btn('btn small', () => { let any = false; const has = STORE.includes(ent.type) ? k => ent.inv[k] > 0 : k => F().suits(ent, k); for (const k of Object.keys(me().items)) if (has(k) && F().accepts(ent, k)) { F().insertByHand(ent, k, 1e6); any = true; } any ? click() : U.toast(STORE.includes(ent.type) ? 'You carry nothing that is already in there' : 'You carry nothing it needs', 'warn', 'suits'); bT = 0; }, 'Put in'), bMore = btn('btn small ghost', () => { const e = ent, to = { assembler: 'recipe', refinery: 'recipe', hall: 'recipe', lab: 'research', depot: 'depot', station: 'station' }[e.type]; U.close(); U.open(to, to === 'research' ? undefined : e); }, '');
  const box = {
    el: el('section', 'full boxp', el('header', '', bName, bStat, closer()), el('div', 'scroll halves pk2', el('div', 'pcol', bHead.el, bBag.el), el('div', 'pcol', bWork, bBarB, bInH, bIn.el, bOutH, bOut.el, el('div', 'cbt', bAll, bLike, bMore)))),
    open(e) { ent = e ?? ent; bT = 0; box.update(0); (bBag.el.querySelector('button:not(.none)') ?? bAll).focus({ preventScroll: true }); },
    update(dt) {
      if ((bT -= dt) > 0) return; bT = .12; const e = ent && F().entities.get(ent.id); if (!e) { U.close(); return; } ent = e; const store = STORE.includes(e.type), lock = e.type === 'locker', r = e.recipe && RE[e.recipe], made = !store && !lock && e.type !== 'lab';
      text(bName, e.def.name); const st = store || lock ? `${num(e.count)}${e.def.capacity ? ` of ${num(e.def.capacity)}` : ''} things` : S(F().statusOf(e)); text(bStat, st); bHead.update(); bBag.fill(me().items);
      show(bWork, r); if (r) html(bWork, `${Object.entries(r.in).map(([k, n]) => `<span class="part">${item(G, k)}<b>${n}</b></span>`).join('')}${glyph('arrow', 'to')}${Object.entries(r.out).map(([k, n]) => `<span class="part big">${icon(G, k)}<b>${n > 1 ? n : ''}</b> ${iname(k)}</span>`).join('')}`); show(bBarB, r || e.type === 'lab'); tr(bBar, `scaleX(${clamp(e.cur ? N(e.progress) : 0, 0, 1).toFixed(3)})`);
      const need = r ? Object.keys(r.in) : e.type === 'furnace' ? [] : e.type === 'lab' ? C.DATA : lock ? AMMO : []; text(bInH.firstChild, store ? 'Inside' : e.type === 'depot' || e.type === 'station' ? 'To send' : 'Goes in'); text(bInH.lastChild, need.length && !store ? need.filter(k => e.type !== 'lab' || G.research.wants(k)).map(low).join(', ') : e.type === 'furnace' ? 'ore, stone, scrap, or iron plates for steel' : '');
      bIn.fill(e.inv); show(bOutH, made); show(bOut.el, made); if (made) { text(bOutH.firstChild, e.type === 'depot' || e.type === 'station' ? 'Arrived' : 'Made'); bOut.fill(e.out); }
      const any = store || lock ? e.count > 0 : e.outN > 0; show(bAll, store || lock || made); bAll.disabled = !any; text(bAll, store || lock ? 'Take all' : 'Take what is made'); show(bLike, e.type !== 'core'); text(bLike, store ? 'Put in what matches' : 'Put in what it needs');
      const more = { assembler: 'Change recipe', refinery: 'Change recipe', hall: 'Change recipe', lab: 'Research', depot: 'Trucks', station: 'Train' }[e.type]; show(bMore, more); if (more) text(bMore, more);
    },
  };

  // ================================================================ recipe picker of a machine
  let mach = null; const rName = el('h2'), rNow = el('p', 'bstat'), rHold = el('div', 'scroll rpick'), menus = {}, WHERE = { assembler: () => [...C.CRAFT_TABS.map(t => ({ ...t })), { id: 'x', name: 'Export', list: ['x_rifle', 'x_radio'] }], refinery: () => [{ id: 'r', name: 'Refinery', list: Object.keys(RE).filter(k => RE[k].at === 'refinery') }], hall: () => [{ id: 'h', name: 'Hall', list: Object.keys(RE).filter(k => RE[k].at === 'hall') }] };
  const choose = id => { if (!G.research.recipe(id)) { U.toast(`Research ${T[RE[id].tech].name.toLowerCase()} first`, 'warn', 'recipe'); return; } const e = mach; if (e) F().setRecipe(e, id); U.close(); };
  const speed = () => { const M = G.mods, k = mach?.def.makes; return N(M.craftSpeed, 1) * (k === 'hall' ? N(M.hallSpeed, 1) : k === 'refinery' ? N(M.refineSpeed, 1) : 1) * (mach?.sat > 0 ? mach.sat : 1); };
  const recipe = {
    el: el('section', 'full boxp recp', el('header', '', rName, rNow, closer()), rHold), last: 'parts',
    open(e) { mach = e ?? mach; const at = mach?.def.makes ?? 'assembler', first = !menus[at], m = menus[at] ??= menu(WHERE[at](), { act: choose, verb: [['Make this', 'one']], state: id => ({ plain: true, on: mach?.recipe === id, sub: `${+(60 / RE[id].time * RE[id].out[outOf(id)] * speed()).toFixed(1)} a minute${C.AMMO_PER_BOX[outOf(id)] ? `, ${C.AMMO_PER_BOX[outOf(id)]} shots in each` : ''}` }) }); rHold.replaceChildren(m.el); recipe.menu = m; const now = mach?.recipe; m.look = now ?? m.look; m.go(now ? m.all[now]?.tab ?? m.tab : first && at === 'assembler' ? 'parts' : m.tab); recipe.update(); m.all[m.look]?.b.focus({ preventScroll: true }); },
    update() { if (mach && !F().entities.get(mach.id)) { U.close(); return; } text(rName, mach?.def.name ?? 'Assembler'); text(rNow, mach?.recipe ? `Makes ${low(outOf(mach.recipe))} now. What is inside comes back to you.` : 'Pick what it makes. Bring the parts by belt, by loader arm or by hand.'); recipe.menu?.paint(); },
  };
  return { fabricate: fab, box, recipe };
}
