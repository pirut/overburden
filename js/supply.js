// Ammo logistics for people: stand near the core or a locker and your reserves fill from factory stock.
export function createSupply(G) {
  let t = 0; const B = G.cfg.AMMO_PER_BOX;
  const near = () => { const p = G.player.pos, c = G.factory.core; if (c && Math.hypot(c.cx - p.x, c.cz - p.z) < 6.5) return true; for (const e of G.factory.byType('locker')) if (Math.hypot(e.cx - p.x, e.cz - p.z) < e.def.radius) return true; return false; };
  const S = {
    near: false,
    // Auth only: take up to n boxes out of stock, return how many were there.
    draw(kind, n) { n = Math.min(n, Math.floor(G.factory.stock[kind] ?? 0)); return n > 0 ? (G.factory.take(kind, n), n) : 0; },
    update(dt) {
      t -= dt; if (t > 0 || G.state.mode !== 'play' || !G.player.alive) return; t = .4; S.near = near(); if (!S.near) return;
      for (const kind in B) {
        if (!G.weapons.owned.some(w => G.cfg.WEAPONS[w].ammo === kind)) continue;
        const want = Math.min(kind === 'rockets' ? 1 : 3, Math.ceil((G.weapons.reserveMax(kind) - (G.weapons.reserve[kind] ?? 0)) / B[kind] - .5)); if (want <= 0) continue;
        if (G.auth) S.give(kind, S.draw(kind, want)); else G.net.request('supply', { kind, n: want });
      }
    },
    give(kind, boxes) { if (boxes > 0) { G.weapons.addAmmo(kind, boxes * B[kind]); G.bus.emit('supply', { kind, n: boxes * B[kind] }); } },
  };
  G.bus.on('pickup', ({ item, n }) => { if (G.auth && G.state.mode === 'play') G.factory.add(item, n); });
  return S;
}
