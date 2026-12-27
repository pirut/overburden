// What an assault knocks down stays on a list. One key puts all of it back where it was, as far as stock allows.
//   G.rebuild.n            how many buildings are waiting        G.rebuild.all()   put them back, returns how many
//   G.rebuild.lacks        the item that ran short last time, or ''
export function createRebuild(G) {
  const lost = new Map(), ORDER = { core: 9, pole: 0, pylon: 0, turbine: 2, solar: 2, pump: 2, refinery: 3, hall: 3, belt: 1, splitter: 1, tunnel: 1, generator: 2, drill: 2, furnace: 3, assembler: 3, inserter: 4, turret: 2 }; let lacks = '';
  const R = {
    get n() { return lost.size; }, get lacks() { return lacks; },
    all() {
      if (G.auth === false) { G.net.request('rebuild', {}); return 0; } if (G.state.mode !== 'play') return 0; let n = 0; lacks = '';
      for (const [k, q] of [...lost].sort((a, b) => (ORDER[a[1].type] ?? 5) - (ORDER[b[1].type] ?? 5))) {
        const c = G.factory.canPlace(q.type, q.gx, q.gz, q.rot); if (c.ok && !c.replace) { if (G.factory.place(q.type, q.gx, q.gz, q.rot, { recipe: q.recipe })) { n++; lost.delete(k); } } else if (c.lacks) lacks ||= c.lacks; else if (c.reason !== 'Someone is standing here') lost.delete(k); // something else stands there now
      }
      G.bus.emit('rebuild', { n, left: lost.size, lacks }); return n;
    },
    reset() { lost.clear(); lacks = ''; }, serialize: () => [...lost.values()], load(d) { R.reset(); for (const q of Array.isArray(d) ? d : []) if (G.cfg.BUILDINGS[q.type]) lost.set(q.gx + ',' + q.gz, q); },
    count(v) { lost.clear(); for (let i = 0; i < Math.min(999, v | 0); i++) lost.set(i, null); }, // a joined client only shows the number
    update() { if (G.state.mode === 'play' && !G.ui?.blocking && lost.size && G.input.pressed('KeyH')) R.all(); },
  };
  G.bus.on('ent:die', ({ ent: e }) => { if (!e || G.auth === false || e.type === 'core' || e.type === 'transmitter' || G.state.mode !== 'play') return; lost.set(e.gx + ',' + e.gz, { type: e.type, gx: e.gx, gz: e.gz, rot: e.rot, recipe: e.recipe && e.def.makes ? e.recipe : null }); });
  G.bus.on('place', ({ ent: e }) => { if (e && lost.size && G.auth !== false) lost.delete(e.gx + ',' + e.gz); });
  return R;
}
