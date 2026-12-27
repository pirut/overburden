// What an assault knocks down stays on a list. One key puts all of it back where it was, as far as what you carry allows.
//   G.rebuild.n            how many buildings are waiting        G.rebuild.all()   put them back, returns how many
export function createRebuild(G) {
  const lost = new Map(); let lacks = '';
  const R = {
    get n() { return lost.size; }, get lacks() { return lacks; },
    // What you have on you goes up at once. The rest becomes a plan: it is made if you carry the parts, and goes up when you are near.
    all() {
      if (G.auth === false) { G.net.request('rebuild', {}); return 0; } if (G.state.mode !== 'play') return 0; const L = []; for (const [k, q] of lost) { const c = G.factory.canPlace(q.type, q.gx, q.gz, q.rot, true); if (c.ok && !c.replace || c.reason === 'Someone is standing here') L.push({ type: q.type, gx: q.gx, gz: q.gz, rot: q.rot, recipe: q.recipe, rule: q.rule }); lost.delete(k); } // something else may stand there now
      const r = G.plans.submit(L); lacks = r.wait > r.made ? 'x' : ''; G.bus.emit('rebuild', { n: r.n, left: r.wait, made: r.made }); return r.n;
    },
    // Drones: whatever stood in a place that passes the test becomes a plan, without anybody asking.
    hand(ok) { for (const [k, q] of lost) if (q && ok(q.gx, q.gz)) { lost.delete(k); const c = G.factory.canPlace(q.type, q.gx, q.gz, q.rot, true); if (c.ok && !c.replace || c.reason === 'Someone is standing here') G.plans.queue(q); } },
    reset() { lost.clear(); lacks = ''; }, serialize: () => [...lost.values()], load(d) { R.reset(); for (const q of Array.isArray(d) ? d : []) if (G.cfg.BUILDINGS[q.type]) lost.set(q.gx + ',' + q.gz, q); },
    count(v) { lost.clear(); for (let i = 0; i < Math.min(999, v | 0); i++) lost.set(i, null); }, // a joined client only shows the number
    update() { if (G.state.mode === 'play' && !G.ui?.blocking && lost.size && G.input.pressed('KeyH')) R.all(); },
  };
  G.bus.on('ent:die', ({ ent: e }) => { if (!e || G.auth === false || e.type === 'core' || e.type === 'transmitter' || G.state.mode !== 'play' || G.towns?.owns?.(e.id)) return; lost.set(e.gx + ',' + e.gz, { type: e.type, gx: e.gx, gz: e.gz, rot: e.rot, recipe: e.recipe && e.def.makes ? e.recipe : null, rule: G.factory.ruleOf(e) }); });
  G.bus.on('place', ({ ent: e }) => { if (e && lost.size && G.auth !== false) lost.delete(e.gx + ',' + e.gz); });
  return R;
}
