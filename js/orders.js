// The export business: six orders that take the country apart, one crate at a time, and how hard he fights by then.
//
//   G.orders.n          orders delivered           G.orders.cur      the open one (config.js, ORDERS), or null once all are out
//   G.orders.got        {item: shipped so far}     G.orders.wants(item)   still short of it?      G.orders.put(item, n)   host
//   G.orders.frac       0..1 of the open order     G.orders.floor    as low as his grip can go for now
//   G.orders.threat     how hard he fights, on the scale of assault numbers. It rises with every order and a little with every
//                       assault since the last one, so a slow builder is not punished and a big factory is not left alone
//   G.orders.eta()      seconds until the open order is full at the current rate, or Infinity
//   state()/apply()     co-op: the host decides          serialize()/load()
// Events: order:put {item} (at most four a second)   order:done {n, id, name}   order:open {n, id}
export function createOrders(G) {
  const { ORDERS, HEAT, ITEMS } = G.cfg, S = G.state; let n = 0, got = {}, since = 0, tick = 0, dirty = '';
  const cur = () => ORDERS[n] ?? null, sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  const O = {
    get n() { return n; }, get cur() { return cur(); }, get got() { return got; }, get left() { return ORDERS.length - n; }, get done() { return n >= ORDERS.length; },
    wants: id => { const q = cur()?.need[id]; return q !== undefined && (got[id] ?? 0) < q; },
    get frac() { const o = cur(); if (!o) return 1; let a = 0; for (const k in o.need) a += Math.min(1, (got[k] ?? 0) / o.need[k]); return a / Object.keys(o.need).length; },
    get floor() { return cur()?.floor ?? G.cfg.FINALE.floor; },
    get threat() { return O.threatAt(S.wave | 0); },
    threatAt(w) { if ((G.story?.regime?.n ?? 1) > 1) return HEAT.last + Math.min(HEAT.most, since * HEAT.each); if (n === 0) return Math.min(w, HEAT.early + Math.max(0, w - HEAT.early) * .08); return Math.max(Math.min(w, HEAT.early), (cur()?.heat ?? HEAT.last) + Math.min(HEAT.most, since * HEAT.each)); },
    missing() { const o = cur(); if (!o) return ''; const k = Object.keys(o.need).filter(k => (got[k] ?? 0) < o.need[k]); return k.map(i => `${ITEMS[i].name.toLowerCase()}s`).join(' and '); },
    eta() { const o = cur(); if (!o) return 0; let worst = 0; for (const k in o.need) { const left = o.need[k] - (got[k] ?? 0); if (left <= 0) continue; const r = (G.factory.rates?.[k]?.used ?? 0) / 60; if (!(r > 0)) return Infinity; worst = Math.max(worst, left / r); } return worst; },
    put(id, k = 1) {
      if (G.auth === false || !O.wants(id)) return false; got[id] = (got[id] ?? 0) + k; dirty = id;
      const o = cur(); for (const i in o.need) if ((got[i] ?? 0) < o.need[i]) return true;
      n++; got = {}; since = 0; G.streaks?.add?.(2000 + n * 1000, `${o.name} shipped`, 'medal'); G.bus.emit('order:done', { n, id: o.id, name: o.name }); G.story?.shake?.(4); if (cur()) G.bus.emit('order:open', { n, id: cur().id }); G.save?.write?.(); return true;
    },
    state: () => ({ n, got: { ...got }, since }),
    apply(d) { if (!d) return; n = Math.max(0, Math.min(ORDERS.length, d.n | 0)); got = {}; for (const k in d.got ?? {}) if (ITEMS[k]) got[k] = Math.max(0, +d.got[k] || 0); since = Math.max(0, d.since | 0); },
    serialize: () => O.state(), load(d) { O.reset(); O.apply(d); },
    reset() { n = 0; got = {}; since = 0; dirty = ''; tick = 0; },
    // A new government: the export licences are cancelled and the orders come in again, bigger.
    again() { O.reset(); },
    update(dt) { if ((tick -= dt) <= 0) { tick = .25; if (dirty) { G.bus.emit('order:put', { item: dirty }); dirty = ''; } } },
  };
  G.bus.on('wave:clear', () => { since++; });
  return O;
}
