// Power: poles join into networks, everything inside a pole's square belongs to its network,
// and each network gives every consumer the same share of what it needs (sat 0..1).
const IDLE = .05, SMOOTH = .12; // share of full draw while idle; demand filter per tick
const TOP = 4.65, HIGH = 11.1, MAST = 1.9, MAST_Y = 5.2; // wire heights on poles and on the core's four masts

export function createPower(S) {
  const { G, grid } = S, POLE = G.cfg.BUILDINGS.pole.link, LINK = G.cfg.BUILDINGS.pylon.link, CORE = -G.cfg.BUILDINGS.core.power;
  const P = { supply: 0, demand: 0, sat: 1, nets: [] }, wires = []; let lowAt = -99, isLow = false, lastCap = 0;
  const radius = e => e.def.supply | 0, mid = (e, a) => a === 'x' ? e.gx + (e.w >> 1) : e.gz + (e.d >> 1);
  // Pole to pole is centre to centre; to the core it is the distance to its walls.
  const gap = (a, b) => { const x = Math.max(0, Math.abs(a.cx - b.cx) - (a.type === 'core' ? a.w / 2 : 0) - (b.type === 'core' ? b.w / 2 : 0)), z = Math.max(0, Math.abs(a.cz - b.cz) - (a.type === 'core' ? a.d / 2 : 0) - (b.type === 'core' ? b.d / 2 : 0)); return Math.hypot(x, z); };
  const span = (a, b) => (a.type === 'pylon' && b.type === 'pylon' ? LINK : POLE) + (a.type === 'pylon' || b.type === 'pylon' ? 1 : 0); // a pylon only throws far to another pylon
  const tie = (e, to) => e.type === 'core' ? [e.cx + Math.sign(to.cx - e.cx || 1) * MAST, MAST_Y, e.cz + Math.sign(to.cz - e.cz || 1) * MAST] : [e.cx, e.type === 'pylon' ? to.type === 'pylon' ? HIGH : 7.6 : TOP, e.cz];

  function relink() {
    const poles = [S.F.core, ...S.F.byType('pole'), ...S.F.byType('pylon')].filter(Boolean), up = poles.map((_, i) => i), find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, links = [];
    // Sweep along x so each pole is only measured against the few that can be in reach.
    const by = poles.map((_, i) => i).sort((a, b) => poles[a].cx - poles[b].cx || a - b);
    for (let a = 0; a < by.length; a++) for (let b = a + 1; b < by.length; b++) { const p = poles[by[a]], q = poles[by[b]]; const dx = q.cx - p.cx; if (dx > LINK + 3 || dx > POLE + 4 && p.type !== 'pylon') break; const far = span(p, q); if (Math.abs(q.cz - p.cz) > far + 3) continue; const l = gap(p, q); if (l <= far + 1e-6) links.push([l, Math.min(by[a], by[b]), Math.max(by[a], by[b])]); }
    links.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]); wires.length = 0;
    for (const [, i, j] of links) { const a = find(i), b = find(j); if (a !== b) { up[Math.max(a, b)] = Math.min(a, b); wires.push({ a: tie(poles[i], poles[j]), b: tie(poles[j], poles[i]), from: poles[i].id, to: poles[j].id }); } }
    for (const e of S.F.entities.values()) { e.net = null; e.netD = 99; }
    P.nets.length = 0; const byRoot = new Map();
    poles.forEach((p, i) => { const r = find(i); let n = byRoot.get(r); if (!n) { byRoot.set(r, n = { id: P.nets.length, poles: [], users: [], gens: [], banks: [], supply: 0, demand: 0, sat: 1, cap: 0, dem: -1 }); P.nets.push(n); } n.poles.push(p); p.net = n; p.netD = 0; });
    for (const p of poles) { const r = radius(p), x = mid(p, 'x'), z = mid(p, 'z'); for (let a = x - r; a <= x + r; a++) for (let b = z - r; b <= z + r; b++) { const e = grid.at(a, b); if (!e || e.netD === 0) continue; const q = Math.max(Math.abs(a - x), Math.abs(b - z)); if (q < e.netD) { e.net = p.net; e.netD = q; } } }
    for (const e of S.F.entities.values()) {
      if (e.type === 'core' || !e.def.power) { e.sat = 1; continue; }
      if (!e.net) { e.sat = 0; e.active = false; e.load = 0; } else { (e.def.power > 0 ? e.net.users : e.net.gens).push(e); if (e.type === 'station') e.net.banks.push(e); }
    }
    for (const n of P.nets) n.dem = S.savedDem?.[n.id] ?? raw(n); S.savedDem = null;
    G.bus.emit('power:changed');
  }
  const draw = e => (G.mods.draw ?? 1) * e.def.power * (e.type === 'lamp' || e.type === 'radio' ? 1 : e.type === 'tesla' ? (e.targetId != null ? 1 : .15) : e.want ? 1 : IDLE);
  const raw = n => { let q = 0; for (let i = 0; i < n.users.length; i++) q += draw(n.users[i]); return q; };

  const mul = g => (g.type === 'turbine' ? G.mods.turbinePower : G.mods.genPower) ?? 1;
  function step() {
    let cap = 0, dem = 0, got = 0;
    for (let i = 0; i < P.nets.length; i++) {
      const n = P.nets[i], base = n.poles[0].type === 'core' ? CORE : 0; let gen = 0;
      for (let j = 0; j < n.gens.length; j++) { const g = n.gens[j]; g.sat = 1; if (g.def.free) gen -= g.def.power; else if (g.fuel > 0 || g.inv[g.def.fuel ?? 'coal'] > 0) gen -= g.def.power * mul(g); }
      n.dem += (raw(n) - n.dem) * SMOOTH; 
      // Railway batteries: a sending station takes only what nobody else wants, a receiving one gives when the rest is not enough.
      let give = 0, soak = 0; for (let j = 0; j < n.banks.length; j++) { const e = n.banks[j], room = G.rails?.bank?.(e) ?? 0; e.feed = 0; if (e.to == null && e.charge > 0) { const q = Math.min(n.dem - base - gen - give, 6000, e.charge / S.STEP); if (q > 0) { give += q; e.feed = q; if (S.auth()) e.charge = Math.max(0, e.charge - q * S.STEP); } } else if (room > (e.charge ?? 0)) { const q = Math.min(base + gen - n.dem - soak, 6000, (room - (e.charge ?? 0)) / S.STEP); if (q > 0) { soak += q; e.feed = -q; if (S.auth()) e.charge = (e.charge ?? 0) + q * S.STEP; } } }
      n.cap = n.supply = base + gen + give; n.demand = n.dem; n.sat = n.dem > .01 ? Math.min(1, n.cap / n.dem) : n.cap > 0 ? 1 : 0;
      const sat = n.sat, on = sat > .1; for (let j = 0; j < n.users.length; j++) { const e = n.users[j]; e.sat = sat; if (e.type === 'lamp' || e.type === 'tesla' || e.type === 'radio') e.active = on; }
      // The core's own output is free, so coal burns only for what it can't cover.
      const load = gen > 0 ? Math.max(0, Math.min(1, (n.dem + soak - base) / gen)) : 0;
      for (let j = 0; j < n.gens.length; j++) {
        const g = n.gens[j], oil = g.def.fuel ?? 'coal', l = g.def.free || g.fuel > 0 || g.inv[oil] > 0 ? load : 0; if (g.load !== l) g.load = l; g.active = l > 0;
        if (g.load > 0 && !g.def.free) { g.fuel -= g.def.burn * (G.mods.burn ?? 1) * g.load * S.STEP; if (g.fuel <= 0 && g.inv[oil] > 0) { g.inv[oil]--; g.count--; g.fuel += 1; S.note(oil, 0, 1); } if (g.fuel < 0) g.fuel = 0; }
        if (g.progress !== g.fuel) g.progress = g.fuel;
      }
      cap += n.cap; dem += n.dem; got += n.dem * n.sat;
    }
    P.supply = cap; P.demand = dem; P.sat = dem > .01 ? got / dem : 1;
    if (cap !== lastCap) { lastCap = cap; G.bus.emit('power:changed'); }
    if (P.sat < .9) { if (!isLow && S.tick - lowAt > 150) { isLow = true; lowAt = S.tick; if (S.auth()) G.bus.emit('power:low', { sat: P.sat }); } } else if (P.sat > .97) isLow = false;
  }
  // Which network would power a w×d footprint at this spot (or null).
  function covers(gx, gz, w = 1, d = 1) { for (const n of P.nets) for (const p of n.poles) { const r = radius(p), x = mid(p, 'x'), z = mid(p, 'z'); if (gx <= x + r && gx + w - 1 >= x - r && gz <= z + r && gz + d - 1 >= z - r) return n; } return null; }
  // Poles a new pole here would wire up to: the nearest one of each network in range.
  function poleLinks(gx, gz, type = 'pole') { const w = G.cfg.BUILDINGS[type].size[0] / 2, me = { type, cx: gx + w, cz: gz + w }, out = []; for (const n of P.nets) { let best = null, bd = 1e9; for (const p of n.poles) { const q = gap(me, p); if (q <= span(me, p) + 1e-6 && q < bd) { bd = q; best = p; } } if (best) out.push(best); } return out; }
  return { P, wires, relink, step, covers, poleLinks };
}
