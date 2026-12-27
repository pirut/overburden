// What people carry, and what they make by hand. There is no common stock: a thing is in somebody's backpack, in a crate, in a
// machine, on a belt or on a train. The host keeps every backpack; a joined player sees a copy of his own.
//
//   G.packs.me             your backpack      G.packs.of(id)   a player's      G.packs.who   whoever is acting right now
//   G.packs.as(id, fn)     do something on behalf of a player: everything the factory takes or gives goes through his backpack
//   G.packs.award(map, pos)   loot for whoever is nearest       G.packs.nearest(pos)
//   G.packs.craft(pack, recipe, n)   queue it, with whatever has to be made first → how many were queued      .can(pack, recipe)
// A backpack: items {id: n}, queue [{recipe, left, t, on}], count(id) has(cost) lack(cost) add(id, n) take(id, n) spend(cost) room(id) used
// Events: pack:got {item, n} into your own backpack      pack:take {item, n, by} out of a crate or a machine
export function createPacks(G) {
  const { ITEMS, RECIPES, PACK, START_STOCK, stackOf } = G.cfg, packs = new Map(), away = new Map(), SLOTS = PACK.slots; let actor = 0, sync = 0;
  const RIN = {}, ROUT = {}; for (const [k, r] of Object.entries(RECIPES)) { RIN[k] = Object.entries(r.in); ROUT[k] = Object.entries(r.out); }
  const localId = () => G.players?.localId ?? 1, clean = o => { const q = {}; for (const k in o ?? {}) { const n = Math.floor(+o[k]); if (ITEMS[k] && n > 0) q[k] = n; } return q; };
  class Pack {
    constructor(id) { this.id = id; this.items = {}; this.queue = []; this.dirty = true; this.dug = -9; }
    count(id) { return Math.floor(this.items[id] ?? 0); }
    has(cost) { for (const k in cost) if (!(this.items[k] >= cost[k])) return false; return true; }
    lack(cost) { for (const k in cost) if (!(this.items[k] >= cost[k])) return k; return null; }
    get used() { let n = 0; for (const k in this.items) if (this.items[k] > 0) n += Math.ceil(this.items[k] / stackOf(k)); return n; }
    // How many more of this fit. What is made, given back or won always gets in, so a backpack can be overfull; then it takes nothing else.
    room(id) { const s = stackOf(id), have = this.items[id] ?? 0, part = have > 0 ? Math.ceil(have / s) * s - have : 0; return Math.max(0, SLOTS - this.used) * s + (this.used > SLOTS ? 0 : part); }
    add(id, n = 1) { if (!ITEMS[id] || !(n > 0) || G.auth === false) return; this.items[id] = (this.items[id] ?? 0) + n; this.dirty = true; if (this.id === localId() && G.state.mode === 'play') G.bus.emit('pack:got', { item: id, n }); }
    take(id, n = 1) { if (G.auth === false) return 0; n = Math.max(0, Math.min(n, this.count(id))); if (n) { this.items[id] -= n; if (!(this.items[id] > 0)) delete this.items[id]; this.dirty = true; } return n; }
    spend(cost) { if (G.auth === false || !this.has(cost)) return false; for (const k in cost) this.take(k, cost[k]); return true; }
  }
  const of = id => { let p = packs.get(id); if (!p) packs.set(id, p = new Pack(id)); return p; };
  const byHand = id => RECIPES[id]?.at === 'assembler' && !id.startsWith('x_') && G.research.recipe(id);

  // ---- making things -----------------------------------------------------------------------------------------------------------
  // What the backpack will hold once everything in the queue is done. New orders are weighed against that.
  function later(p) { const sim = { ...p.items }; for (const q of p.queue) { const n = q.left; for (const [k, a] of RIN[q.recipe]) sim[k] = (sim[k] ?? 0) - a * (n - (q.on ? 1 : 0)); for (const [k, a] of ROUT[q.recipe]) sim[k] = (sim[k] ?? 0) + a * n; } return sim; }
  function make(id, sim, steps, depth) { // one of these, and first whatever is missing for it
    for (const [k, n] of RIN[id]) { let guard = 0; while ((sim[k] ?? 0) < n) { if (depth > 5 || guard++ > 200 || !byHand(k) || !make(k, sim, steps, depth + 1)) return false; } sim[k] -= n; }
    for (const [k, n] of ROUT[id]) sim[k] = (sim[k] ?? 0) + n; steps[id] = (steps[id] ?? 0) + 1; return true;
  }
  function plan(p, id, n) { let sim = later(p), done = 0, steps = {}; while (done < n) { const s = { ...sim }, t = { ...steps }; if (!make(id, s, t, 0)) break; sim = s; steps = t; done++; } return { done, steps, sim }; }
  function craft(p, id, n = 1) {
    if (!RECIPES[id] || !byHand(id) || !(n >= 1) || G.auth === false) return 0; const { done, steps } = plan(p, id, Math.min(500, Math.floor(n))); if (!done) return 0;
    for (const k in steps) { const last = p.queue.at(-1); if (last?.recipe === k) last.left += steps[k]; else p.queue.push({ recipe: k, left: steps[k], t: 0, on: false }); } p.dirty = true; return done;
  }
  const ready = (p, id) => { for (const [k, n] of RIN[id]) if (!(p.items[k] >= n)) return false; return true; };
  function work(p, dt) {
    const Q = p.queue; if (!Q.length) return; let e = Q.find(q => q.on); if (!e) { e = Q.find(q => ready(p, q.recipe)); if (!e) return; if (G.auth === false) return; for (const [k, n] of RIN[e.recipe]) { p.take(k, n); G.factory.note?.(k, 0, n); } e.on = true; e.t = 0; p.dirty = true; }
    let left = dt; while (left > 0 && e) {
      const T = RECIPES[e.recipe].time, need = (1 - e.t) * T; if (need > left) { e.t += left / T; return; } if (G.auth === false) { e.t = 1; return; } left -= need;
      for (const [k, n] of ROUT[e.recipe]) { p.add(k, n); G.factory.note?.(k, n, 0); G.bus.emit('craft', { item: k, hand: true, by: p.id }); } e.t = 0; e.on = false; p.dirty = true; if (--e.left <= 0) Q.splice(Q.indexOf(e), 1);
      e = Q.find(q => ready(p, q.recipe)); if (e) { for (const [k, n] of RIN[e.recipe]) { p.take(k, n); G.factory.note?.(k, 0, n); } e.on = true; e.t = 0; }
    }
  }
  const row = p => ({ i: { ...p.items }, q: p.queue.map(q => [q.recipe, q.left, Math.round(q.t * 1000) / 1000, q.on ? 1 : 0]) });
  function fill(p, d) { p.items = clean(d?.i); p.queue = (Array.isArray(d?.q) ? d.q : []).filter(q => Array.isArray(q) && RIN[q[0]] && q[1] > 0).map(([recipe, left, t, on]) => ({ recipe, left: left | 0, t: +t || 0, on: !!on })); p.dirty = true; return p; }

  const P = {
    SLOTS, of, get me() { return of(localId()); }, get who() { return of(actor || localId()); }, get actor() { return actor || localId(); }, byHand, craft, row,
    as(id, fn) { const was = actor; actor = id; try { return fn(); } finally { actor = was; } },
    can: (p, id, n = 1) => byHand(id) ? plan(p, id, n).done : 0,
    cancel(p, i) { const q = p.queue[i]; if (!q || G.auth === false) return false; if (q.on) for (const [k, n] of RIN[q.recipe]) p.add(k, n); p.queue.splice(i, 1); p.dirty = true; return true; },
    nearest(pos) { let best = null, bd = 1e12; for (const q of G.players.list) if (q.alive !== false) { const d = pos ? (q.pos.x - pos.x) ** 2 + (q.pos.z - pos.z) ** 2 : 0; if (d < bd) { bd = d; best = q; } } return of(best?.id ?? localId()); },
    award(map, pos) { if (G.auth === false) return null; const p = P.nearest(pos); for (const k in map) p.add(k, map[k]); return p; },
    // Something could not be done for whoever asked for it
    deny(reason) { if (!actor || actor === localId()) G.bus.emit('build:deny', { reason }); else G.net?.tellDeny?.(actor, reason); },
    // Co-op, host: a player comes in with what he had last time, or with what everybody lands with. And he leaves it with us when he goes.
    arrive(id, name) { const p = of(id); fill(p, away.get(name) ?? { i: START_STOCK }); away.delete(name); return row(p); },
    leave(id, name) { const p = packs.get(id); if (p && id !== localId()) { if (name) away.set(name, row(p)); packs.delete(id); } },
    hear(d) { const p = P.me, was = p.items; fill(p, d); for (const k in p.items) { const n = p.items[k] - (was[k] ?? 0); if (n > 0 && G.state.mode === 'play') G.bus.emit('pack:got', { item: k, n, net: true }); } },
    reset() { packs.clear(); away.clear(); actor = 0; if (G.auth !== false) P.me.items = { ...START_STOCK }; },
    serialize() { const o = {}; for (const [n, d] of away) o[n] = d; for (const q of G.players.list) if (!q.local && packs.has(q.id)) o[q.name] = row(of(q.id)); return { me: row(P.me), away: o }; },
    load(d) { packs.clear(); away.clear(); if (!d) return false; fill(P.me, d.me); for (const n in d.away ?? {}) away.set(String(n).slice(0, 16), row(fill(new Pack(0), d.away[n]))); return true; },
    update(dt) {
      if (G.state.mode !== 'play' || dt <= 0) return; if (G.auth === false) { work(P.me, dt); return; } for (const p of packs.values()) work(p, dt);
      if ((sync -= dt) > 0) return; sync = .1; for (const p of packs.values()) if (p.dirty) { p.dirty = false; if (p.id !== localId()) G.net?.tellPack?.(p.id, row(p)); }
    },
  };
  G.bus.on('pickup', ({ item, n, pos }) => { if (G.auth && G.state.mode === 'play') P.nearest(pos).add(item, n); });
  return P;
}
