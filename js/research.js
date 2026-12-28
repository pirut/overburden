// Research state. Labs call feed(item) for each data item they finish analysing.
// set(id) works on anything not done yet: what it needs first goes into the queue ahead of it.
const ADDS = new Set(['grenades', 'autoRepair', 'pierce', 'lifesteal', 'secondWind', 'productivity', 'reveal', 'vehMost', 'teslaChain', 'wagons', 'survey', 'oreYield', 'labFree', 'drones', 'heliPods', 'artyAuto']);
export function createResearch(G) {
  const T = G.cfg.TECH, ORDER = Object.keys(T).sort((a, b) => T[a].tier - T[b].tier || T[b].row - T[a].row);
  const dear = id => (T[id].repeat ?? 1) ** (R.times[id] ?? 0), over = id => R.done.has(id) && !T[id].repeat; // a programme is never over, only more expensive
  const R = {
    active: null, queue: [], progress: {}, done: new Set(), times: {}, over,
    cost: id => { const k = dear(id); return Object.fromEntries(Object.entries(T[id].cost).map(([i, n]) => [i, Math.round(n * k)])); },
    recipe: id => { const t = G.cfg.RECIPES[id]?.tech; return !t || R.done.has(t); },
    available: id => !!T[id] && !over(id) && (T[id].req ?? []).every(r => R.done.has(r)),
    need: id => Object.entries(R.cost(id)).map(([item, n]) => ({ item, n, have: Math.min(n, R.progress[id]?.[item] ?? 0) })),
    frac(id) { if (over(id)) return 1; let a = 0, b = 0; for (const q of R.need(id)) { a += q.have; b += q.n; } return a / b; },
    // Everything still to be done to finish `id`, in the order to do it.
    path(id, out = []) { if (!T[id] || over(id) || out.includes(id)) return out; for (const r of T[id].req ?? []) if (!R.done.has(r)) R.path(r, out); out.push(id); return out; },
    // What is left of the road to the transmitter, cheapest tier first.
    get road() { return ORDER.filter(id => T[id].path && !R.done.has(id)); },
    set(id) { const p = R.path(id); if (!p.length) return; R.active = p[0]; R.queue = p.slice(1); R.progress[R.active] ??= {}; },
    wants(item) { return !!R.active && (R.progress[R.active]?.[item] ?? 0) < (R.cost(R.active)[item] ?? 0); },
    feed(item) {
      if (!R.wants(item)) return false; const id = R.active; R.progress[id][item] = (R.progress[id][item] ?? 0) + 1;
      if (R.frac(id) >= 1) { R.finish(id); next(); G.bus.emit('research:done', { id }); }
      return true;
    },
    finish(id) {
      if (over(id)) return; if (T[id].repeat) { R.times[id] = (R.times[id] ?? 0) + 1; R.progress[id] = {}; } R.done.add(id); G.unlocked.add(id); const t = T[id];
      for (const [k, v] of Object.entries(t.fx ?? {})) G.mods[k] = ADDS.has(k) ? (G.mods[k] ?? 0) + v : (G.mods[k] ?? 1) * v;
      if (t.unlock?.weapon) { G.unlocked.add(t.unlock.weapon); G.bus.emit('unlock', { weapon: t.unlock.weapon }); }
      for (const b of [t.unlock?.building ?? []].flat()) { G.unlocked.add(b); G.bus.emit('unlock', { building: b }); }
      if (t.fx?.playerHp) G.player.maxHp = G.cfg.PLAYER.hp * G.mods.playerHp;
      if (t.fx?.reveal) G.world.survey?.(G.mods.reveal); if (t.fx?.survey) G.world.prospect?.(G.mods.survey);
    },
    reset() { R.active = null; R.queue = []; R.progress = {}; R.times = {}; R.done.clear(); Object.assign(G.mods, G.cfg.MODS0); G.unlocked.clear(); for (const [k, b] of Object.entries(G.cfg.BUILDINGS)) if (!b.tech) G.unlocked.add(k); for (const [k, w] of Object.entries(G.cfg.WEAPONS)) if (w.start) G.unlocked.add(k); },
    serialize: () => ({ active: R.active, queue: [...R.queue], progress: R.progress, done: [...R.done], times: { ...R.times } }),
    load(d) { R.reset(); if (!d) return; R.progress = d.progress ?? {}; for (const id of d.done ?? []) if (T[id]) for (let k = T[id].repeat ? Math.max(1, d.times?.[id] | 0) : 1; k > 0; k--) { const p = R.progress[id]; R.finish(id); if (p) R.progress[id] = p; } R.queue = (d.queue ?? []).filter(id => T[id] && !over(id)); R.active = T[d.active] && !over(d.active) ? d.active : null; if (R.active) R.progress[R.active] ??= {}; },
    update() {},
  };
  function next() { R.active = null; const i = R.queue.findIndex(R.available); if (i < 0) { R.queue = []; return; } R.active = R.queue.splice(i, 1)[0]; R.progress[R.active] ??= {}; }
  return R;
}
