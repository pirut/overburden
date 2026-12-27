// Panels opened from inside a run: recipe picker (E on an assembler), research (T), stock and hand crafting (I).
import { el, svg, glyph, gun, item, icon, key, text, html, show, cls, css, tr, num, N, S, O, clamp } from './ui-kit.js';

// The road to a win in six steps, wherever it needs showing.
export function createPlan(G, c = '') {
  const items = ['camp', 'road', 'grip', 'guard', 'mast', 'air'].map((id, i) => { const n = el('b', 'pn', String(i + 1)), t = el('span', 'pt'), s = el('span', 'ps'), e = el('li', '', n, el('div', '', t, s)); return { e, n, t, s }; }), box = el('ol', `plan ${c}`, ...items.map(q => q.e));
  return { el: box, update() { const P = G.finale?.plan; show(box, !!P); if (P) P.forEach((p, i) => { const q = items[i]; html(q.n, p.done ? glyph('check') : String(i + 1)); text(q.t, p.text); text(q.s, p.note ?? ''); show(q.s, p.note); cls(q.e, 'done', p.done); cls(q.e, 'now', p.now); }); } };
}

export function createPanels(G, U) {
  const C = G.cfg, RE = C.RECIPES, T = C.TECH, F = () => G.factory, iname = k => C.ITEMS[k]?.name ?? k;
  const closer = () => { const b = el('button', 'x', svg(glyph('cross')), el('span', '', 'Close')); b.type = 'button'; b.addEventListener('click', U.close); return b; };
  const parts = o => Object.entries(o).map(([k, n]) => `<span class="part" title="${iname(k)}">${item(G, k)}<b>${n}</b></span>`).join('');
  const btn = (c, fn, ...kids) => { const b = el('button', c, ...kids); b.type = 'button'; b.addEventListener('click', () => fn(b)); return b; };

  // ================================================================ recipe picker
  const rList = el('div', 'rlist'), rSub = el('p', 'sub'), rEl = el('section', 'side recipe', el('header', '', el('h2', '', 'Assembler recipe'), closer()), rSub, rList); let ent = null, rSig = '';
  const opts = Object.entries(RE).filter(([, r]) => r.at === 'assembler').map(([id, r], i) => {
    const out = Object.keys(r.out)[0], ico = el('span', 'ico'), rate = el('span', 'rate'), stock = el('span', 'have'), b = btn('rec', () => pick(id), key(`Digit${i + 1}`), ico, el('span', 'nm', el('b', '', iname(out)), stock), el('span', 'inp'), svg(glyph('arrow', 'to')), rate); b.querySelector('.inp').innerHTML = parts(r.in); rList.append(b);
    return { id, r, out, b, ico, rate, stock };
  });
  const pick = id => { if (ent) { F().setRecipe(ent, id); } U.close(); };
  const recipe = {
    el: rEl, open(e) { ent = O(e) ?? ent; rSig = ''; recipe.update(); (opts.find(o => o.id === ent?.recipe) ?? opts[0]).b.focus({ preventScroll: true }); },
    key(e) { const m = /^Digit([1-9])$/.exec(e.code), o = m && opts[m[1] - 1]; if (o) pick(o.id); return !!o; },
    update() {
      if (ent && F().entities?.get && !F().entities.get(ent.id)) { U.close(); return; }
      const speed = N(G.mods.craftSpeed, 1) * (ent && ent.sat > 0 ? ent.sat : 1), sig = `${ent?.recipe}|${speed.toFixed(2)}`; if (sig !== rSig) { rSig = sig; text(rSub, ent?.recipe && RE[ent.recipe] ? `Now making ${iname(Object.keys(RE[ent.recipe].out)[0]).toLowerCase()}. Changing it returns what is inside.` : 'Pick what this assembler makes. Bring the parts in by belt or loader arm.'); }
      for (const o of opts) { html(o.ico, icon(G, o.out)); cls(o.b, 'on', ent?.recipe === o.id); const n = Object.values(o.r.out)[0]; text(o.rate, `${+(60 / o.r.time * n * speed).toFixed(1)} a minute`); const box = C.AMMO_PER_BOX[o.out]; text(o.stock, `${num(F().stock?.[o.out])} in stock${box ? `, ${box} per box` : ''}`); }
    },
  };

  // ================================================================ research: the plan on top, six branches by five tiers, one project explained below
  const DATA = ['sci_red', 'sci_blue', 'intel'], ICON = { match: 'aim', quickhands: 'up', magazines: 'book', ballistic1: 'ammo', ballistic2: 'ammo', piercing: 'arrow', vitals: 'heart', adrenal: 'bolt', demolition: 'grenade', secondwind: 'cross', revision: 'asset', plating1: 'defence', autoload: 'ammo', nanites: 'gear', logistics: 'logistics', drills: 'gear', overclock: 'clock', accounting: 'book', overtime: 'clock', listening: 'ear', leaflets: 'paper', boilers: 'power', informants: 'intel', broadcast: 'operation', tuning: 'clock', slats: 'defence', tank: 'tank', heavyshell: 'rockets' };
  const pic = (id, t) => t.unlock?.weapon ? gun(t.unlock.weapon) : t.unlock?.building && !t.fx && id !== 'broadcast' ? icon(G, t.unlock.building) : glyph(ICON[id] ?? 'info');
  const plan = createPlan(G), grid = el('div', 'tree'), links = svg('<svg class="links" aria-hidden="true"></svg>'), warn = el('p', 'labs'), rs = el('div', 'sci'); grid.append(links);
  C.TIERS.forEach(([name, needs], i) => { const h = el('div', 'tier', el('b', '', `${'I II III IV V'.split(' ')[i]}  ${name}`), el('span', '', needs)); h.style.gridColumn = i + 2; h.style.gridRow = 1; grid.append(h); });
  C.BRANCHES.forEach(([id, name, about], i) => { const h = el('div', `branch${id === 'operation' ? ' goal' : ''}`, svg(glyph(id)), el('b', '', name), el('span', '', about)); h.style.gridRow = i + 2; grid.append(h); });
  const dName = el('b'), dText = el('span', 'dt'), dNeed = el('span', 'dn'), dGo = btn('btn small', () => pickTech(look)), detail = el('div', 'detail', el('div', '', dName, dText, dNeed), dGo); let look = null;
  const resEl = el('section', 'full research', el('header', '', el('h2', '', 'Research'), rs, closer()), plan.el, warn, el('div', 'scroll', grid), detail);
  const pickTech = id => { if (id && !G.research.done.has(id)) { G.research.set(id); research.update(1); } };
  const nodes = Object.entries(T).map(([id, t]) => {
    const st = el('span', 'st'), cost = el('div', 'nc'), fill = el('i', 'fill'), b = btn('node', () => pickTech(id), el('span', 'np'), el('span', 'nb', el('b', '', t.name), el('span', 'nd', t.short)), st, cost, el('i', 'bar thin', fill)); b.style.gridColumn = t.col + 2; b.style.gridRow = t.row + 2; b.dataset.id = id; b.setAttribute('aria-label', `${t.name}. ${t.short}`); if (t.path) b.classList.add('path');
    b.addEventListener('pointerenter', () => { look = id; show_(); }); b.addEventListener('focus', () => { look = id; show_(); }); grid.append(b); return { id, t, b, st, cost, fill, np: b.firstChild };
  });
  // The project under the pointer: what it does, and what clicking it would line up.
  function show_() {
    const t = T[look]; show(detail, !!t); if (!t) return; const R = G.research, road = R.path(look), done = R.done.has(look), on = R.active === look, q = R.queue.indexOf(look); text(dName, t.name); text(dText, `${t.short}. ${t.desc}`);
    const total = {}; for (const id of road) for (const n of R.need(id)) total[n.item] = (total[n.item] ?? 0) + n.n - n.have; const before = road.slice(0, -1);
    html(dNeed, done ? 'Finished.' : `${before.length ? `Comes after ${before.map(id => T[id].name).join(', ')}. In all: ` : 'Needs '}${Object.entries(total).map(([k, n]) => `<span>${item(G, k)}${n}</span>`).join('')}${total.intel && !(N(F().stock?.intel) >= total.intel) ? ' <em>Intel comes from camps, veterans and Dredges.</em>' : ''}`);
    show(dGo, !done && !on); text(dGo, before.length ? `Line up ${road.length} projects` : q >= 0 ? 'Study this first' : 'Study this');
  }
  let drawn = '', acc = 1; const lines = () => {
    const r = grid.getBoundingClientRect(), at = new Map(nodes.map(n => { const q = n.b.getBoundingClientRect(); return [n.id, { l: q.left - r.left, r: q.right - r.left, y: q.top - r.top + q.height / 2, t: q.top - r.top }]; })); links.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`); links.setAttribute('width', r.width); links.setAttribute('height', r.height);
    links.innerHTML = nodes.flatMap(n => (n.t.req ?? []).map(q => { const a = at.get(q), b = at.get(n.id), road = n.t.path && T[q].path, far = n.t.col - T[q].col > 1, m = b.l - (far ? 9 : 14), lane = b.t - 4; return `<path class="${road ? 'road' : ''}${G.research.done.has(q) ? ' lit' : ''}" d="M${a.r} ${a.y}${far ? `H${a.r + 9}V${lane}H${m}V${b.y - 5}H${b.l}` : `H${m}V${b.y}H${b.l}`}"/>`; })).join('');
  };
  addEventListener('resize', () => { drawn = ''; });
  const research = {
    el: resEl, open() { drawn = ''; look = G.research.active ?? nodes.find(n => n.t.path && G.research.available(n.id))?.id ?? nodes[0].id; research.update(1); nodes.find(n => n.id === look).b.focus({ preventScroll: true }); },
    key(e) { // arrows walk the grid
      const d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.code]; if (!d) return false; const c = T[document.activeElement?.dataset?.id]; if (!c) { nodes[0].b.focus(); return true; } nodes.find(q => q.t.col === c.col + d[0] && q.t.row === c.row + d[1])?.b.focus(); return true; },
    update(dt) {
      if ((acc += dt) < .2) return; acc = 0; const R = G.research, labs = F().byType?.('lab') ?? [], on = labs.filter(l => l.sat > 0).length, stock = F().stock ?? {}; plan.update();
      html(rs, DATA.map(k => `<span>${item(G, k)}<b>${num(stock[k])}</b> ${iname(k).toLowerCase()}</span>`).join(''));
      const act = R.active && T[R.active], lack = act && R.need(R.active).find(q => q.have < q.n && !(stock[q.item] >= 1) && !labs.some(l => l.inv?.[q.item] > 0 || l.cur === q.item)); cls(warn, 'bad', !labs.length || !on || !act || (lack && lack.item === 'intel'));
      text(warn, !labs.length ? 'You have no field lab. Build one (Production) and feed it field data, or nothing here moves.' : !on ? 'Your lab has no power. Put a pole within 5 tiles of it.' : !act ? 'Pick something to study. Labs wait until you do.' : lack ? lack.item === 'intel' ? `${act.name} is waiting for intel. Clear a camp: it cannot be made.` : `${act.name} is waiting for ${iname(lack.item).toLowerCase()}. Set an assembler to make it.` : `${labs.length === 1 ? 'One lab is' : `${labs.length} labs are`} studying ${act.name}.${R.queue.length ? ` Then ${R.queue.map(id => T[id].name).join(', ')}.` : ''}`);
      for (const n of nodes) {
        const done = R.done.has(n.id), av = R.available(n.id), is = R.active === n.id, q = R.queue.indexOf(n.id); html(n.np, pic(n.id, n.t)); cls(n.b, 'done', done); cls(n.b, 'open', av && !is); cls(n.b, 'active', is); cls(n.b, 'shut', !done && !av); cls(n.b, 'queued', q >= 0);
        html(n.st, done ? glyph('check') : is ? 'Studying' : q >= 0 ? `${q + 2}` : av ? '' : glyph('lock')); show(n.cost, !done); if (!done) html(n.cost, R.need(n.id).map(k => `<span>${item(G, k.item)}${is || k.have ? `${k.have}/` : ''}${k.n}</span>`).join('')); tr(n.fill, `scaleX(${done ? 0 : R.frac(n.id).toFixed(3)})`);
      }
      show_(); const sig = [...R.done].join() + resEl.clientWidth + resEl.clientHeight; if (sig !== drawn) { drawn = sig; lines(); }
    },
  };

  // ================================================================ the transmitter's switch
  const aText = el('p'), aFacts = el('dl', 'stats'), aGo = btn('btn main', () => { if (G.finale.start()) U.close(); }, 'Go on the air'), aNot = btn('btn', () => U.close(), 'Not yet'), aWhy = el('p', 'note2'), airEl = el('section', 'side air', el('header', '', el('h2', '', 'Go on the air'), closer()), aText, aFacts, aWhy, el('div', 'line', aGo, aNot)); aGo.dataset.focus = '';
  const air = { el: airEl, open() { air.update(); }, update() {
    const A = G.finale, r = G.story.regime, grip = Math.ceil(r.stability), why = A.why(), short = Math.max(0, C.BUILDINGS.transmitter.power - N(A.spare)), left = Math.round(A.left);
    text(aText, `The country hears that ${r.short.replace(/^The /, 'the ')} has resigned, and starts to believe it. Everyone he has left comes to stop you, and they keep coming until it is over. Hold until he reaches 0%.`);
    const rows = [['His grip now', `${grip}%`], ['Time on the air', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`], ['Spare power', `${Math.max(0, Math.round(N(A.spare)))} of ${C.BUILDINGS.transmitter.power} kW`]]; const sig = JSON.stringify(rows); if (aFacts._s2 !== sig) { aFacts._s2 = sig; aFacts.replaceChildren(...rows.map(([k, v]) => el('div', '', el('dt', '', k), el('dd', '', v)))); }
    text(aWhy, why || (short > 5 ? 'You are short of power. The broadcast slows down, and so does everything else. Add generators first.' : grip > C.FINALE.floor ? `Holding assaults and clearing camps still brings him down, to ${C.FINALE.floor}% at the lowest. That makes this shorter.` : 'He is as weak as he will get. This is the moment.')); cls(aWhy, 'bad', !!why || short > 5); aGo.disabled = !!why; } };

  // ================================================================ stock and hand crafting
  const cList = el('div', 'clist'), queue = el('div', 'queue'), table = el('div', 'table'), facEl = el('section', 'full fab', el('header', '', el('h2', '', 'Stock and hand crafting'), closer()), el('div', 'scroll halves', el('div', '', el('h3', '', 'Make by hand'), el('p', 'sub', 'The core makes these one at a time, with parts from stock.'), cList, el('h3', '', 'Queue'), queue), el('div', '', el('h3', '', 'Stock'), table)));
  const crafts = Object.entries(RE).filter(([id]) => id !== 'recycle').sort((a, b) => (a[1].at === 'furnace') - (b[1].at === 'furnace')).map(([id, r]) => { const out = Object.keys(r.out)[0], inp = el('span', 'inp'), five = btn('mk', () => make(id, 5), '5'), one = btn('mk', () => make(id, 1), '1'); one.setAttribute('aria-label', `Make 1 ${iname(out)}`); five.setAttribute('aria-label', `Make 5 ${iname(out)}`); const ico = el('span', 'ico'); cList.append(el('div', 'cr', ico, el('b', '', iname(out)), inp, el('span', 'ml', 'Make'), one, five)); return { id, r, out, inp, one, five, ico }; });
  const make = (id, n) => { const ok = F().handCraft(id, n); if (!ok) U.toast('Not enough parts in stock', 'warn', 'parts'); facT = 0; fab.update(0); };
  const cell = {}; table.append(el('div', 'tr hd', el('span', '', 'Item'), el('span', '', 'In stock'), el('span', '', 'Made'), el('span', '', 'Used'), el('span', '', 'Net a minute')));
  for (const k in C.ITEMS) { const n = el('b'), a = el('span'), b = el('span'), t = el('span'), r = el('div', 'tr', el('span', 'in', svg(item(G, k)), iname(k)), n, a, b, t); table.append(r); cell[k] = { r, n, a, b, t }; }
  let facT = 0; const qRows = [];
  const fab = {
    el: facEl, open() { facT = 0; fab.update(0); },
    update(dt) {
      if ((facT -= dt) > 0) return; facT = .15; const st = F().stock ?? {}, ra = O(F().rates) ?? {};
      for (const c of crafts) { html(c.ico, icon(G, c.out)); const can = n => Object.entries(c.r.in).every(([k, q]) => N(st[k]) >= q * n); c.one.disabled = !can(1); c.five.disabled = !can(5); html(c.inp, Object.entries(c.r.in).map(([k, q]) => `<span class="part ${N(st[k]) >= q ? '' : 'no'}" title="${iname(k)}">${item(G, k)}<b>${q}</b></span>`).join('')); }
      const q = Array.isArray(F().craftQueue) ? F().craftQueue : []; for (let i = 0; i < Math.max(q.length, qRows.length, 1) && i < 6; i++) { let r = qRows[i]; if (!r) { const f = el('i', 'fill'), t = el('span'), x = btn('qx', () => { F().cancelCraft?.(i); facT = 0; }, svg(glyph('cross'))); x.setAttribute('aria-label', 'Cancel'); r = qRows[i] = { el: el('div', 'qr', t, x, el('i', 'bar thin', f)), f, t, x }; queue.append(r.el); } const o = q[i]; show(r.el, o || !i); cls(r.el, 'none', !o); show(r.x, o && typeof F().cancelCraft === 'function' && G.auth); if (!o) { text(r.t, 'Nothing queued'); continue; } const rc = RE[o.recipe]; text(r.t, `${iname(Object.keys(rc?.out ?? { [o.recipe]: 1 })[0])}, ${num(o.left)} to make${o.on === false && !i ? '. Waiting for parts' : ''}`); tr(r.f, `scaleX(${clamp(N(o.t), 0, 1).toFixed(2)})`); }
      for (const k in cell) { const c = cell[k], r = ra[k], m = Math.round(N(r?.made)), u = Math.round(N(r?.used)), net = m - u; text(c.n, num(st[k])); text(c.a, m ? num(m) : ''); text(c.b, u ? num(u) : ''); text(c.t, m || u ? net ? `${net > 0 ? '+' : '−'}${Math.abs(net)}` : 'even' : ''); cls(c.t, 'neg', net < 0); cls(c.t, 'pos', net > 0); cls(c.r, 'zero', !N(st[k]) && !m && !u); }
    },
  };
  // ================================================================ blueprints: what you saved, what comes with the game, and codes to share
  const CATC = { logistics: '#9aa0a4', production: '#e4dfd2', power: '#f0b400', defence: '#ff7a2e', walls: '#8d8468', operation: '#8fcf4f' }, bpList = el('div', 'bplist'), bpName = el('input'), bpSave = btn('btn small', () => { if (G.plans.save(bpName.value)) { bpName.value = ''; bpFill(); } }, 'Save'), bpCode = el('input'), bpLoad = btn('btn small', async () => { const b = await G.plans.read(bpCode.value); if (!b) { U.toast('That is not a blueprint code', 'warn', 'bpcode'); return; } G.plans.save(b.name, b); bpCode.value = ''; bpFill(); }, 'Add'), bpHold = el('div', 'bphold');
  for (const [n, p, l] of [[bpName, 'Name it', 'Name for this blueprint'], [bpCode, 'Paste a code', 'Blueprint code']]) { n.type = 'text'; n.placeholder = p; n.setAttribute('aria-label', l); n.spellcheck = false; n.autocomplete = 'off'; } bpName.maxLength = 40; bpName.addEventListener('go', () => bpSave.click()); bpCode.addEventListener('go', () => bpLoad.click());
  const pic_ = b => { const c = el('canvas'), q = 132, k = Math.min(q / (b.w + 1), 92 / (b.h + 1), 12), x = c.getContext('2d'); c.width = q * 2; c.height = 92 * 2; x.scale(2, 2); x.translate((q - b.w * k) / 2, (92 - b.h * k) / 2); for (const [t, a, z, r] of b.ents) { const d = C.BUILDINGS[t], [w, h] = r & 1 ? [d.size[1], d.size[0]] : d.size, i = Math.min(.8, k * .08); x.fillStyle = CATC[d.cat] ?? '#ccc'; x.globalAlpha = t === 'belt' ? .55 : 1; x.fillRect(a * k + i, z * k + i, w * k - i * 2, h * k - i * 2); if (t === 'belt' && k > 4) { const D = C.DIRS[r]; x.globalAlpha = .9; x.fillStyle = '#15191c'; x.fillRect((a + .5 + D[0] * .18) * k - k * .12, (z + .5 + D[1] * .18) * k - k * .12, k * .24, k * .24); } } return c; };
  const bpRow = (b, i) => { const mine = i >= 0, name = el('b', '', b.name), act = el('div', 'acts', btn('btn small', () => { U.close(); G.plans.use(b); }, 'Use')); if (mine) act.append(btn('btn small ghost', async q => { const s = await G.plans.code(b); try { await navigator.clipboard.writeText(s); U.toast('Code copied. Anyone can paste it here', 'good', 'bpcode'); } catch { bpCode.value = s; bpCode.focus(); bpCode.select(); } }, 'Copy code'), btn('btn small ghost', () => { const f = el('input'); f.type = 'text'; f.value = b.name; f.maxLength = 40; f.setAttribute('aria-label', 'New name'); const end = () => { G.plans.rename(i, f.value); bpFill(); }; f.addEventListener('go', end); f.addEventListener('blur', end); name.replaceWith(f); f.focus(); f.select(); }, 'Rename'), btn('btn small ghost', q => { if (q._sure) { G.plans.forget(i); bpFill(); } else { q._sure = 1; q.textContent = 'Really delete'; setTimeout(() => { q._sure = 0; q.textContent = 'Delete'; }, 2500); } }, 'Delete')); return el('div', 'bprow', pic_(b), el('div', 'bpt', name, el('span', '', `${b.w} × ${b.h}, ${b.ents.length} buildings${b.note ? `. ${b.note}` : ''}`), Object.assign(el('span', 'inp'), { innerHTML: parts(G.plans.cost(b)) }), act)); };
  function bpFill() { const b = G.plans.clip; show(bpHold, b); if (b) bpHold.replaceChildren(pic_(b), el('div', 'bpt', el('b', '', 'In hand'), el('span', '', `${b.name}, ${b.w} × ${b.h}`), el('div', 'bpin', bpName, bpSave))); bpList.replaceChildren(...(G.plans.lib.length ? [el('h3', '', 'Yours'), ...G.plans.lib.map(bpRow)] : []), el('h3', '', 'Ready made'), ...G.plans.ready.map(q => bpRow(q, -1))); }
  const plans = { el: el('section', 'side plans', el('header', '', el('h2', '', 'Blueprints'), closer()), el('p', 'sub', G.input.touch ? 'Copy something you built, then place it again.' : 'Press Ctrl C and drag a box over something you built, then Ctrl V to place it again.'), bpHold, bpList, el('div', 'bpin foot', bpCode, bpLoad)), open: bpFill, update() {} };

  // ================================================================ motor pool: what it can build, and what you already have
  const mpList = el('div', 'mplist'), mpWhy = el('p', 'sub bad'); let mpEnt = null; const mpCards = Object.entries(C.VEHICLES.yours).map(([id, d]) => { const cost = el('span', 'inp'), go = btn('btn', () => { const why = G.vehicles.order(id, mpEnt); text(mpWhy, why); show(mpWhy, why); if (!why) U.close(); }, 'Build it'), note = el('span', 'mpn'); cost.innerHTML = parts(d.cost); const e = el('div', 'mpcard', svg(`<span class="mpi">${glyph(id)}</span>`), el('div', '', el('b', '', d.name), el('p', '', d.desc), cost, note), go); mpList.append(e); return { id, d, go, note, cost }; });
  const motor = { el: el('section', 'side motor', el('header', '', el('h2', '', 'Motor pool'), closer()), mpList, mpWhy, el('p', 'sub', 'Drive with W A S D and aim with the mouse. Left mouse fires, F fires the roof gun, right mouse zooms, E gets in and out. Park beside this pad to repair and rearm.')),
    open(e) { mpEnt = O(e) ?? mpEnt; text(mpWhy, ''); show(mpWhy, false); motor.update(); }, update() { for (const q of mpCards) { const lock = q.d.tech && !G.research.done.has(q.d.tech), poor = Object.entries(q.d.cost).filter(([k, n]) => !(N(F().stock?.[k]) >= n)); q.go.disabled = !!lock || poor.length > 0; text(q.note, lock ? `Research ${T[q.d.tech].name.toLowerCase()} first` : poor.length ? `Short of ${poor.map(([k]) => iname(k).toLowerCase()).join(', ')}` : 'Everything is in stock'); cls(q.note, 'ok', !lock && !poor.length); } } };

  return { recipe, research, fabricate: fab, air, plans, motor };
}
