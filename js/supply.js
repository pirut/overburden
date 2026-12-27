// Ammunition for people. Boxes in your backpack go into your guns by themselves; a locker does the same for whoever stands near it.
export function createSupply(G) {
  let t = 0; const B = G.cfg.AMMO_PER_BOX;
  const beside = p => { for (const e of G.factory.byType('locker')) if (Math.hypot(e.cx - p.x, e.cz - p.z) < e.def.radius) return e; return null; };
  const S = {
    near: false, // beside the core or a locker: where guns made by others are handed out
    // Host: up to n boxes for a player, out of his backpack first and then out of a locker beside him.
    draw(kind, n, pos) { let got = G.packs.who.take(kind, n); const e = got < n && pos ? beside(pos) : null; if (e) { const q = Math.min(n - got, Math.floor(e.inv[kind] ?? 0)); if (q > 0) { e.inv[kind] -= q; e.count -= q; got += q; } } return got; },
    update(dt) {
      t -= dt; if (t > 0 || G.state.mode !== 'play' || !G.player.alive) return; t = .4; const p = G.player.pos, c = G.factory.core, box = beside(p); S.near = !!box || !!c && Math.hypot(c.cx - p.x, c.cz - p.z) < 6.5;
      for (const kind in B) {
        if (!G.weapons.owned.some(w => G.cfg.WEAPONS[w].ammo === kind) || !(G.packs.me.count(kind) > 0 || box?.inv[kind] > 0)) continue;
        const want = Math.min(kind === 'rockets' ? 1 : 3, Math.floor((G.weapons.reserveMax(kind) - (G.weapons.reserve[kind] ?? 0)) / B[kind])); if (want <= 0) continue;
        if (G.auth) S.give(kind, S.draw(kind, want, p)); else G.net.request('supply', { kind, n: want });
      }
    },
    give(kind, boxes) { if (boxes > 0) { G.weapons.addAmmo(kind, boxes * B[kind]); G.bus.emit('supply', { kind, n: boxes * B[kind] }); } },
  };
  return S;
}
