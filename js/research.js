// Research state. Labs call feed(item) for each data item they finish analysing.
export function createResearch(G) {
  const T = G.cfg.TECH;
  const R = {
    active: null, progress: {}, done: new Set(),
    available: id => !R.done.has(id) && (T[id].req ?? []).every(r => R.done.has(r)),
    need: id => Object.entries(T[id].cost).map(([item, n]) => ({ item, n, have: Math.min(n, R.progress[id]?.[item] ?? 0) })),
    frac(id) { if (R.done.has(id)) return 1; let a = 0, b = 0; for (const q of R.need(id)) { a += q.have; b += q.n; } return a / b; },
    set(id) { if (R.available(id)) { R.active = id; R.progress[id] ??= {}; } },
    wants(item) { return !!R.active && (R.progress[R.active]?.[item] ?? 0) < (T[R.active].cost[item] ?? 0); },
    feed(item) {
      if (!R.wants(item)) return false; const id = R.active; R.progress[id][item] = (R.progress[id][item] ?? 0) + 1;
      if (R.frac(id) >= 1) { R.finish(id); R.active = null; G.bus.emit('research:done', { id }); }
      return true;
    },
    finish(id) {
      R.done.add(id); G.unlocked.add(id); const t = T[id];
      for (const [k, v] of Object.entries(t.fx ?? {})) G.mods[k] = ['grenades', 'autoRepair'].includes(k) ? (G.mods[k] ?? 0) + v : (G.mods[k] ?? 1) * v;
      if (t.unlock?.weapon) { G.unlocked.add(t.unlock.weapon); G.weapons.give(t.unlock.weapon); G.bus.emit('unlock', { weapon: t.unlock.weapon }); }
      if (t.unlock?.building) { G.unlocked.add(t.unlock.building); G.bus.emit('unlock', { building: t.unlock.building }); }
      if (t.fx?.playerHp) G.player.maxHp = G.cfg.PLAYER.hp * G.mods.playerHp;
    },
    reset() { R.active = null; R.progress = {}; R.done.clear(); Object.assign(G.mods, G.cfg.MODS0); G.unlocked.clear(); for (const [k, b] of Object.entries(G.cfg.BUILDINGS)) if (!b.tech) G.unlocked.add(k); for (const [k, w] of Object.entries(G.cfg.WEAPONS)) if (w.start) G.unlocked.add(k); },
    serialize: () => ({ active: R.active, progress: R.progress, done: [...R.done] }),
    load(d) { R.reset(); R.progress = d.progress ?? {}; for (const id of d.done ?? []) if (T[id]) R.finish(id); R.active = d.active; },
    update() {},
  };
  return R;
}
