// Research state. Labs call feed(item) for each data item they finish analysing.
// set(id) works on anything not done yet: what it needs first goes into the queue ahead of it.
const ADDS = new Set(['grenades', 'autoRepair', 'pierce', 'lifesteal', 'secondWind', 'productivity', 'reveal']);
export function createResearch(G) {
  const T = G.cfg.TECH, ORDER = Object.keys(T).sort((a, b) => T[a].tier - T[b].tier || T[b].row - T[a].row);
  const R = {
    active: null, queue: [], progress: {}, done: new Set(),
    available: id => !!T[id] && !R.done.has(id) && (T[id].req ?? []).every(r => R.done.has(r)),
    need: id => Object.entries(T[id].cost).map(([item, n]) => ({ item, n, have: Math.min(n, R.progress[id]?.[item] ?? 0) })),
    frac(id) { if (R.done.has(id)) return 1; let a = 0, b = 0; for (const q of R.need(id)) { a += q.have; b += q.n; } return a / b; },
    // Everything still to be done to finish `id`, in the order to do it.
    path(id, out = []) { if (!T[id] || R.done.has(id) || out.includes(id)) return out; for (const r of T[id].req ?? []) R.path(r, out); out.push(id); return out; },
    // What is left of the road to the transmitter, cheapest tier first.
    get road() { return ORDER.filter(id => T[id].path && !R.done.has(id)); },
    set(id) { const p = R.path(id); if (!p.length) return; R.active = p[0]; R.queue = p.slice(1); R.progress[R.active] ??= {}; },
    wants(item) { return !!R.active && (R.progress[R.active]?.[item] ?? 0) < (T[R.active].cost[item] ?? 0); },
    feed(item) {
      if (!R.wants(item)) return false; const id = R.active; R.progress[id][item] = (R.progress[id][item] ?? 0) + 1;
      if (R.frac(id) >= 1) { R.finish(id); next(); G.bus.emit('research:done', { id }); }
      return true;
    },
    finish(id) {
      if (R.done.has(id)) return; R.done.add(id); G.unlocked.add(id); const t = T[id];
      for (const [k, v] of Object.entries(t.fx ?? {})) G.mods[k] = ADDS.has(k) ? (G.mods[k] ?? 0) + v : (G.mods[k] ?? 1) * v;
      if (t.unlock?.weapon) { G.unlocked.add(t.unlock.weapon); G.weapons.give(t.unlock.weapon); G.bus.emit('unlock', { weapon: t.unlock.weapon }); }
      if (t.unlock?.building) { G.unlocked.add(t.unlock.building); G.bus.emit('unlock', { building: t.unlock.building }); }
      if (t.fx?.playerHp) G.player.maxHp = G.cfg.PLAYER.hp * G.mods.playerHp;
      if (t.fx?.reveal) G.world.survey?.(G.mods.reveal);
    },
    reset() { R.active = null; R.queue = []; R.progress = {}; R.done.clear(); Object.assign(G.mods, G.cfg.MODS0); G.unlocked.clear(); for (const [k, b] of Object.entries(G.cfg.BUILDINGS)) if (!b.tech) G.unlocked.add(k); for (const [k, w] of Object.entries(G.cfg.WEAPONS)) if (w.start) G.unlocked.add(k); },
    serialize: () => ({ active: R.active, queue: [...R.queue], progress: R.progress, done: [...R.done] }),
    load(d) { R.reset(); if (!d) return; R.progress = d.progress ?? {}; for (const id of d.done ?? []) if (T[id]) R.finish(id); R.queue = (d.queue ?? []).filter(id => T[id] && !R.done.has(id)); R.active = T[d.active] && !R.done.has(d.active) ? d.active : null; if (R.active) R.progress[R.active] ??= {}; },
    update() {},
  };
  function next() { R.active = null; const i = R.queue.findIndex(R.available); if (i < 0) { R.queue = []; return; } R.active = R.queue.splice(i, 1)[0]; R.progress[R.active] ??= {}; }
  return R;
}
