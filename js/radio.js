// Radio cover: where a squad radio works. Every tower covers a circle around itself, and towers that stand close enough
// pass the signal on, so a chain of them reaches as far as you care to build. The core carries a small set of its own.
//
//   G.radio.link(a, b)    0..1, how well two spots hear each other; 0 = not at all
//   G.radio.at(pos)       { q, home, n } signal where you stand, whether that network includes the core, towers in it
//   G.radio.plan(x, z)    { ok, text } what a tower here would connect to
//   G.radio.nodes         [{ x, z, r, net, ent }]   net 0 = the one with the core
export function createRadio(G) {
  const C = G.cfg.RADIO; let nodes = [], sig = '', t = 0, sizes = new Map(), was = 0; const dist = Math.hypot;
  function scan() { // both sides of a co-op match hold the same buildings, so both work out the same cover
    const core = G.factory.core, L = G.factory.byType?.('radio') ?? []; let s = core ? `${core.id}` : '-'; for (const e of L) s += `|${e.id}`; if (s === sig) return; sig = s;
    nodes = []; if (core) nodes.push({ x: core.cx, z: core.cz, r: C.core, far: C.reach, net: -1, ent: core }); for (const e of L) nodes.push({ x: e.cx, z: e.cz, r: C.tower, far: C.link, net: -1, ent: e });
    sizes = new Map(); let net = core ? 0 : 1; for (const a of nodes) { if (a.net >= 0) continue; a.net = net; const open = [a]; let n = 0; while (open.length) { const q = open.pop(); if (q.ent.type === 'radio') n++; for (const b of nodes) if (b.net < 0 && dist(b.x - q.x, b.z - q.z) <= Math.min(b.far, q.far)) { b.net = net; open.push(b); } } sizes.set(net++, n); }
  }
  const strength = (n, p) => Math.min(1, Math.max(0, (n.r - dist(p.x - n.x, p.z - n.z)) / (n.r * C.edge)));
  const R = {
    get nodes() { return nodes; }, scan,
    link(a, b) { let best = 0; for (const [net] of sizes) { let qa = 0, qb = 0; for (const n of nodes) if (n.net === net) { qa = Math.max(qa, strength(n, a)); qb = Math.max(qb, strength(n, b)); } best = Math.max(best, Math.min(qa, qb)); } return best; },
    at(p) { let q = 0, net = -1; for (const n of nodes) { const s = strength(n, p); if (s > q || (s === q && s > 0 && n.net === 0)) { q = s; net = n.net; } } return { q, home: net === 0, n: sizes.get(net) ?? 0 }; },
    plan(x, z) {
      let best = null, bd = Infinity, home = false; for (const n of nodes) { const d = dist(n.x - x, n.z - z); if (d <= n.far && n.net === 0) home = true; if (d < bd) { bd = d; best = n; } }
      const m = d => `${Math.round(d / 10) * 10} m`; if (!best) return { ok: false, text: 'On its own' }; if (home) return { ok: true, text: `Links to home, covers ${C.tower} m` };
      if (best.ent.type === 'core') return { ok: false, text: `Too far from the core to link up. Put the first tower within ${C.reach} m of it` }; return { ok: false, text: bd <= C.link ? 'Links to a tower that is cut off from home' : `On its own. The nearest is ${m(bd)} away, and they link up to ${C.link} m` };
    },
    status(e) { scan(); const n = nodes.find(q => q.ent === e); if (!n) return ''; const k = sizes.get(n.net) ?? 1; return n.net === 0 ? `Linked to home, ${k === 1 ? '1 tower' : `${k} towers`} on the net` : k > 1 ? `Cut off from home, with ${k - 1} more` : 'On its own'; },
    reset() { sig = ''; nodes = []; sizes = new Map(); was = 0; },
    update(dt) { if ((t -= dt) > 0) return; t = .4; scan(); const n = nodes.length; if (n < was && G.state.mode === 'play' && G.net?.online) G.bus.emit('radio:lost', {}); was = n; },
  };
  // A tower also lets you see the country round it.
  G.bus.on('place', ({ ent }) => { if (ent?.type === 'radio') G.world.survey?.(C.tower, ent.cx, ent.cz); });
  return R;
}
