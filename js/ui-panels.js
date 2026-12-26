// Panels opened from inside a run: recipe picker (E on an assembler), research (T), stock and hand crafting (I).
import { el, svg, glyph, item, icon, key, text, html, show, cls, css, tr, num, N, S, O, clamp } from './ui-kit.js';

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

  // ================================================================ research
  const grid = el('div', 'tree'), links = svg('<svg class="links" aria-hidden="true"></svg>'), warn = el('p', 'labs'), rs = el('div', 'sci'), resEl = el('section', 'full research', el('header', '', el('h2', '', 'Research'), rs, closer()), warn, el('div', 'scroll', grid)); grid.append(links);
  const nodes = Object.entries(T).map(([id, t]) => {
    const st = el('span', 'st'), cost = el('div', 'nc'), fill = el('i', 'fill'), b = btn('node', () => { if (G.research.available(id)) { G.research.set(id); research.update(1); } }, el('span', 'nh', el('b', '', t.name), st), el('span', 'nd', t.desc), cost, el('i', 'bar thin', fill)); b.style.gridColumn = t.col + 1; b.style.gridRow = t.row + 1; b.dataset.id = id; grid.append(b); return { id, t, b, st, cost, fill };
  });
  let drawn = '', acc = 1; const lines = () => {
    const r = grid.getBoundingClientRect(), at = new Map(nodes.map(n => { const q = n.b.getBoundingClientRect(); return [n.id, { l: q.left - r.left, r: q.right - r.left, y: q.top - r.top + q.height / 2 }]; })); links.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`); links.setAttribute('width', r.width); links.setAttribute('height', r.height);
    links.innerHTML = nodes.flatMap(n => (n.t.req ?? []).map(q => { const a = at.get(q), b = at.get(n.id), m = (a.r + b.l) / 2; return `<path class="${G.research.done.has(q) ? 'lit' : ''}" d="M${a.r} ${a.y}H${m}V${b.y}H${b.l}"/>`; })).join('');
  };
  addEventListener('resize', () => { drawn = ''; });
  const research = {
    el: resEl, open() { drawn = ''; research.update(1); (nodes.find(n => n.id === G.research.active) ?? nodes.find(n => G.research.available(n.id)) ?? nodes[0]).b.focus({ preventScroll: true }); },
    key(e) { // arrows walk the grid
      const d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.code]; if (!d) return false; const c = T[document.activeElement?.dataset?.id]; if (!c) { nodes[0].b.focus(); return true; } const n = nodes.find(q => q.t.col === c.col + d[0] && q.t.row === c.row + d[1]); n?.b.focus(); return true; },
    update(dt) {
      if ((acc += dt) < .2) return; acc = 0; const R = G.research, labs = F().byType?.('lab') ?? [], on = labs.filter(l => l.sat > 0).length, stock = F().stock ?? {};
      html(rs, ['sci_red', 'sci_blue'].map(k => `<span>${item(G, k)}<b>${num(stock[k])}</b> ${iname(k).toLowerCase()}</span>`).join(''));
      const act = R.active && T[R.active]; cls(warn, 'bad', !labs.length || !on || !act); text(warn, !labs.length ? 'You have no field lab. Build one (Production) and feed it field data, or nothing here moves.' : !on ? 'Your lab has no power. Put a pole within 5 tiles of it.' : !act ? 'Pick something to study. Labs wait until you do.' : `${labs.length === 1 ? 'One lab is' : `${labs.length} labs are`} studying ${act.name}.`);
      for (const n of nodes) {
        const done = R.done.has(n.id), av = R.available(n.id), is = R.active === n.id, need = (n.t.req ?? []).filter(q => !R.done.has(q)); cls(n.b, 'done', done); cls(n.b, 'open', av && !is); cls(n.b, 'active', is); cls(n.b, 'shut', !done && !av); n.b.setAttribute('aria-disabled', !av);
        html(n.st, done ? glyph('check') + 'Done' : is ? 'Studying' : av ? '' : glyph('lock')); show(n.cost, !done); if (!done) html(n.cost, need.length ? `<span class="need">After ${need.map(q => T[q].name).join(', ')}</span>` + R.need(n.id).map(q => `<span>${item(G, q.item)}${q.n}</span>`).join('') : R.need(n.id).map(q => `<span>${item(G, q.item)}${q.have} / ${q.n}</span>`).join('')); tr(n.fill, `scaleX(${done ? 0 : R.frac(n.id).toFixed(3)})`);
      }
      const sig = [...R.done].join() + resEl.clientWidth; if (sig !== drawn) { drawn = sig; lines(); }
    },
  };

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
  return { recipe, research, fabricate: fab };
}
