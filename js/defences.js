// Barriers that do something: gates that know who is asking, wire that holds on, mines that wait.
//   G.defences.under(x, z)   the razor wire at a point, or null
import * as THREE from 'three';
export function createDefences(G) {
  const near = [], p = new THREE.Vector3(), OPEN = 2.7; let tick = 0;
  const L = t => G.factory.byType?.(t) ?? [];
  const D = {
    under(x, z) { const e = G.factory.at?.(Math.floor(x), Math.floor(z)); return e?.type === 'razor' ? e : null; },
    update(dt) {
      if (dt <= 0) return; for (const g of L('gate')) { let on = false; for (const q of G.players?.list ?? [G.player]) if (q?.alive) { const d = Math.max(Math.abs(q.pos.x - g.cx), Math.abs(q.pos.z - g.cz)); if (d < (g.ajar ? OPEN + .5 : OPEN)) { on = true; break; } } if (!on) for (const t of G.convoys?.list ?? []) if (t.mine && Math.abs(t.x - g.cx) < 7 && Math.abs(t.z - g.cz) < 7) { on = true; break; } if (!on) for (const t of G.convoys?.list ?? []) if (t.mine && Math.abs(t.x - g.cx) < 7 && Math.abs(t.z - g.cz) < 7) { on = true; break; } if (!on) for (const t of G.convoys?.list ?? []) if (t.mine && Math.abs(t.x - g.cx) < 7 && Math.abs(t.z - g.cz) < 7) { on = true; break; } if (!on) for (const t of G.convoys?.list ?? []) if (t.mine && Math.abs(t.x - g.cx) < 7 && Math.abs(t.z - g.cz) < 7) { on = true; break; } if (!on) for (const t of G.convoys?.list ?? []) if (t.mine && Math.abs(t.x - g.cx) < 7 && Math.abs(t.z - g.cz) < 7) { on = true; break; } if (on !== !!g.ajar) { g.ajar = on; if (G.state.mode === 'play') G.audio?.play?.('place', { pos: p.set(g.cx, 1, g.cz).clone(), vol: .5, pitch: on ? 1.5 : 1.25 }); } }
      if ((tick -= dt) > 0 || G.auth === false) return; tick = .1;
      for (const m of [...L('mine')]) {
        const y = G.world.heightAt?.(m.cx, m.cz) ?? 0; near.length = 0; G.enemies.inRadius(p.set(m.cx, y + .6, m.cz), .75, near); if (!near.some(e => !e.dead && e.pos.y < y + 1)) continue; const at = p.set(m.cx, y + .25, m.cz).clone(); G.factory.damage(m, 1e6, 'mine'); G.combat.explode(at, m.def.blast, m.def.dmg, { src: 'turret', kind: 'mine' });
      }
      for (const e of G.enemies.list) if (e.soldier && !e.dead) { const w = D.under(e.pos.x, e.pos.z); if (w) { e.snagT = (e.snagT ?? 0) + .1; if (e.snagT >= .4) { e.snagT = 0; G.enemies.damage(e, w.def.bite * .4, { src: 'turret', weapon: 'razor' }); G.factory.damage(w, 5, 'enemy'); } } }
    },
  };
  // The host sets mines off; everybody else hears about the building and makes the noise themselves.
  G.bus.on('ent:die', ({ ent }) => { if (G.auth !== false || ent?.type !== 'mine') return; const at = new THREE.Vector3(ent.cx, (G.world.heightAt?.(ent.cx, ent.cz) ?? 0) + .25, ent.cz); G.fx.explosion(at, ent.def.blast, 'mine'); G.bus.emit('explosion', { pos: at, radius: ent.def.blast, kind: 'mine' }); });
  return D;
}
