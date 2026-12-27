// Which guns you have. You land with a knife, and on the kinder settings a pistol. Everything else is unlocked by research and
// then made by hand, out of parts in your backpack. One made is enough for the whole squad: whoever made it has it at once,
// the others pick theirs up at the core or at a locker, and everybody keeps it for the rest of the run.
//
//   ladder             every gun that can be made, cheapest road first        state(id)   'have' 'ready' 'making' 'queued' 'open' 'locked'
//   order(id)          → '' or why not                                        frac(id)    0..1 while it is being made
//   lacks(id)          [[item, how many short]]                               waiting     made, but not in your hands yet
//   grant(id)          made, for nothing (tests)                              serialize() / load(d, owned)   apply(d, fresh) on a client
// Events: gun:order {id}, gun:built {id}, gun:take {id}.
export function createArms(G) {
  const W = G.cfg.WEAPONS, T = G.cfg.TECH, tier = id => T[W[id].tech]?.tier ?? 0; let jobs = [], wait = 0; const mine = new Set();
  const A = {
    built: new Set(), ladder: Object.keys(W).filter(id => W[id].parts).sort((a, b) => tier(a) - tier(b) || W[a].make - W[b].make),
    has: id => A.built.has(id),
    unlocked: id => !W[id].tech || G.research.done.has(W[id].tech),
    lacks: id => Object.entries(W[id].parts ?? {}).map(([k, n]) => [k, n - G.packs.me.count(k)]).filter(q => q[1] > 0),
    frac: id => jobs[0]?.id === id ? Math.min(1, jobs[0].t) : 0, get busy() { return jobs[0]?.id ?? null; },
    get waiting() { return [...A.built].filter(id => !G.weapons.owned.includes(id)); },
    state(id) { if (A.built.has(id)) return G.weapons.owned.includes(id) ? 'have' : 'ready'; const j = jobs.findIndex(q => q.id === id); return j === 0 ? 'making' : j > 0 ? 'queued' : A.unlocked(id) ? 'open' : 'locked'; },
    order(id) {
      if (!W[id]?.parts) return 'That cannot be made'; const s = A.state(id); if (s === 'locked') return `Research ${T[W[id].tech].name} first`; if (s !== 'open') return 'You already have one'; if (!G.packs.who.has(W[id].parts)) return 'You are not carrying enough parts';
      if (G.packs.actor === G.players.localId) mine.add(id); if (!G.auth) { G.net.request('gun', { id }); return ''; } G.packs.who.spend(W[id].parts); jobs.push({ id, t: 0 }); G.bus.emit('gun:order', { id }); return '';
    },
    grant(id) { if (W[id]) { A.built.add(id); G.weapons.give(id); } },
    reset() { jobs = []; mine.clear(); A.built = new Set([...Object.keys(W).filter(id => W[id].start), ...(G.cfg.DIFFS[G.state.diff]?.arms ?? [])]); G.weapons.hold(A.built); },
    serialize: () => ({ b: [...A.built], j: jobs.map(q => [q.id, Math.round(q.t * 1000) / 1000]) }),
    // A run from before guns had to be made keeps the ones it had, and the research that belongs to them.
    load(d, owned = []) {
      if (d) take(d); else { jobs = []; for (const id of owned) { A.built.add(id); for (const q of G.research.path(W[id]?.tech ?? '')) G.research.finish(q); } } G.weapons.hold(owned.filter(id => A.built.has(id)));
    },
    apply(d, fresh) { if (!d) return; const had = A.built; take(d); if (fresh) G.weapons.hold(A.built); else for (const id of A.built) if (!had.has(id)) G.bus.emit('gun:built', { id, net: true }); },
    update(dt) {
      const j = jobs[0]; if (j) { j.t += dt / W[j.id].make; if (j.t >= 1) { if (G.auth) { jobs.shift(); A.built.add(j.id); G.bus.emit('gun:built', { id: j.id }); } else j.t = 1; } }
      if ((wait -= dt) > 0 || G.state.mode !== 'play' || !G.player.alive || G.player.ride || G.ui.blocking) return; const id = A.waiting.find(q => G.supply.near || mine.has(q)); if (!id) return; mine.delete(id);
      wait = 1.4; G.weapons.give(id); G.weapons.equip(id); G.bus.emit('gun:take', { id });
    },
  };
  function take(d) { A.built = new Set((d.b ?? []).filter(id => W[id])); for (const id in W) if (W[id].start) A.built.add(id); jobs = (d.j ?? []).filter(q => W[q[0]]?.parts && !A.built.has(q[0])).map(q => ({ id: q[0], t: +q[1] || 0 })); }
  return A;
}
