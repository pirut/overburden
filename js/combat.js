// Everything that flies or explodes. Rays pick the nearest of enemies, buildings and world.
import * as THREE from 'three';
const V = () => new THREE.Vector3();

export function createCombat(G) {
  const live = [], a = V(), b = V(), n = V(), dir = V(), tmp = V(), near = [];
  const C = {
    projectiles: live,
    ray(o, d, max = 200, { ignore = '' } = {}) {
      let best = null; const cut = () => best ? best.dist : max;
      const w = G.world.raycast(o, d, max); if (w) best = { kind: 'world', ...w };
      if (!ignore.includes('building')) { const h = G.factory.raycast(o, d, cut()); if (h && h.dist < cut()) best = { kind: 'building', surface: 'metal', ...h }; }
      if (!ignore.includes('enemy')) { const h = G.enemies.raycast(o, d, cut()); if (h && h.dist < cut()) best = { kind: 'enemy', surface: 'enemy', ...h }; }
      { const h = G.convoys?.list.length ? G.convoys.raycast(o, d, cut()) : null; if (h) best = { kind: 'truck', surface: 'metal', ...h }; }
      { const h = G.vehicles?.raymine(o, d, cut()); if (h) best = { kind: 'vehicle', surface: 'metal', ...h }; }
      if (ignore.includes('world') && best?.kind === 'world') best = null;
      return best;
    },
    // Hitscan. from = where the tracer starts (muzzle), o = where the ray starts (eye).
    bullet({ o, d, dmg, range = 120, falloff, crit = 1.5, pierce = 1, src = 'player', weapon, from, by }) {
      const start = a.copy(o); let left = pierce, hit = null, end = null, gone = 0; const total = dmg * (G.mods?.bulletDmg ?? 1);
      while (left-- > 0) {
        hit = C.ray(start, d, range - gone, src === 'turret' ? { ignore: 'building' } : {});
        if (!hit) break;
        const dist = gone + hit.dist; end = hit.point;
        if (hit.kind !== 'enemy') { G.fx.impact(hit.point, hit.normal, hit.surface ?? 'rock'); if (hit.kind === 'truck' && src !== 'enemy') G.convoys.damage(hit.truck.id, total * G.cfg.COMMAND.truck.bullet); break; }
        let k = 1; if (falloff) k = dist <= falloff[0] ? 1 : dist >= falloff[1] ? falloff[2] : 1 + (falloff[2] - 1) * (dist - falloff[0]) / (falloff[1] - falloff[0]);
        G.fx.impact(hit.point, hit.normal, hit.surface ?? 'enemy');
        G.enemies.damage(hit.enemy, total * k * (hit.weak ? crit : 1), { src, by, weapon, weak: hit.weak, point: hit.point, dir: d });
        if (left > 0) { gone = dist + .6; start.copy(hit.point).addScaledVector(d, .6); }
      }
      if (!hit) end = b.copy(o).addScaledVector(d, range);
      G.fx.tracer(from ?? o, end, src === 'turret' ? 'turret' : weapon === 'longbow' ? 'heavy' : 'player');
      return hit;
    },
    rocket({ pos, vel, dmg, splash, src = 'player', kind = 'rocket', gravity = 0, by }) { live.push({ by, id: ++C.uid, type: 'rocket', pos: pos.clone(), vel: vel.clone(), dmg, splash, src, kind, g: gravity, life: 6 }); return live.at(-1); },
    throwGrenade(pos, vel, fuse = G.cfg.GRENADE.fuse, by) { live.push({ by, id: ++C.uid, type: 'grenade', pos: pos.clone(), vel: vel.clone(), dmg: G.cfg.GRENADE.dmg, splash: G.cfg.GRENADE.radius, src: 'player', kind: 'grenade', g: 16, life: fuse }); return live.at(-1); },
    // Straight bolt, or a lobbed shell solved to land on target.
    enemyShot({ pos, dir: dv, target, speed = 42, dmg, kind = 'bolt', splash = 0, bld = 1 }) {
      const p = { id: ++C.uid, type: 'enemy', kind, bld, pos: pos.clone(), vel: V(), dmg, splash, src: 'enemy', g: 0, life: 5 };
      if ((kind === 'shell' || kind === 'frag') && target) { const g = 14, dx = target.x - pos.x, dz = target.z - pos.z, t = Math.max(1.6, Math.hypot(dx, dz) / 16); p.vel.set(dx / t, (target.y - pos.y) / t + g * t / 2, dz / t); p.g = g; p.life = t + 2; p.target = target.clone(); }
      else p.vel.copy(dv ?? dir.copy(target).sub(pos).normalize()).multiplyScalar(speed);
      live.push(p); return p;
    },
    explode(pos, radius, dmg, { src = 'player', kind = 'rocket', by, bld = 1 } = {}) {
      const me = G.players?.localId ?? 1, mine = src !== 'enemy', power = mine ? dmg * (G.mods?.blast ?? 1) : dmg;
      G.fx.explosion(pos, radius, kind); G.bus.emit('explosion', { pos: pos.clone(), radius, kind }); G.director?.shake(Math.min(1, radius / 7), pos);
      if (mine && G.auth) { G.convoys?.blast(pos, radius + 1, power); near.length = 0; G.enemies.inRadius(pos, radius + 1, near); for (const e of near) { tmp.copy(e.pos); tmp.y += e.height * .5; const k = 1 - Math.min(1, Math.max(0, tmp.distanceTo(pos) - e.radius) / radius); if (k > 0) G.enemies.damage(e, power * (.35 + .65 * k), { src, by: by ?? me, weapon: kind, explosive: true, point: tmp.clone(), dir: tmp.clone().sub(pos).normalize() }); } }
      else if (!mine) for (const ent of [...G.factory.entities.values()]) { const dx = Math.max(Math.abs(ent.cx - pos.x) - ent.w / 2, 0), dz = Math.max(Math.abs(ent.cz - pos.z) - ent.d / 2, 0), q = Math.hypot(dx, dz); if (q < radius) G.factory.damage(ent, power * bld * (1 - q / radius * .6), 'enemy'); }
      if (G.player.alive && kind !== 'orbital' && src !== 'turret' && (!mine || (by ?? me) === me)) { G.player.eye(tmp); tmp.y -= .6; const q = tmp.distanceTo(pos); if (q < radius) G.player.damage((mine ? Math.min(45, power * .25) : power * .6) * (1 - q / radius), pos, 'blast'); }
    },
    // Orbital barrage around a point.
    strike(pos, shells = 14, by) { for (let i = 0; i < shells; i++) { const r = Math.sqrt(G.rng()) * 11, t = G.rng() * 6.283; C.timed.push({ at: G.time.now + 1.4 + i * .16, fn: () => { const p = V().set(pos.x + Math.cos(t) * r, 0, pos.z + Math.sin(t) * r); p.y = G.world.heightAt(p.x, p.z) + .2; G.fx.beam?.(p.clone().setY(120), p, 0xffd9a0, .25); C.explode(p, 7, 420 * (G.mods.hammerDmg ?? 1), { src: 'streak', kind: 'orbital', by }); } }); } },
    uid: 0, timed: [],
    reset() { for (const p of live) G.fx.trail?.(p.id, null); live.length = 0; C.timed.length = 0; },
    update(dt) {
      for (let i = C.timed.length - 1; i >= 0; i--) if (C.timed[i].at <= G.time.now) C.timed.splice(i, 1)[0].fn();
      if (dt <= 0) return;
      for (let i = live.length - 1; i >= 0; i--) {
        const p = live[i]; p.life -= dt; p.vel.y -= p.g * dt; const step = p.vel.length() * dt; dir.copy(p.vel).normalize(); let done = false;
        if (p.type === 'grenade') {
          const h = step > 1e-4 && C.ray(p.pos, dir, step + .08);
          if (h) { p.pos.copy(h.point).addScaledVector(h.normal, .09); p.vel.reflect(h.normal).multiplyScalar(.42); if (p.vel.length() > 1.2) G.bus.emit('grenade:bounce', { pos: p.pos }); else p.vel.multiplyScalar(.5); } else p.pos.addScaledVector(p.vel, dt);
          if (p.life <= 0) { C.explode(p.pos, p.splash, p.dmg, { src: 'player', kind: 'grenade', by: p.by }); done = true; }
        } else {
          const foe = p.src === 'enemy', h = C.ray(p.pos, dir, step, { ignore: foe ? 'enemy' : p.src === 'turret' && p.life > 5.6 ? 'building' : '' }); let hitP = false;
          if (foe && G.player.alive && !p.splash) { G.player.eye(b); b.y -= .45; n.copy(b).sub(p.pos); const t = Math.max(0, Math.min(h ? h.dist : step, n.dot(dir))); tmp.copy(p.pos).addScaledVector(dir, t); const dx = tmp.x - b.x, dz = tmp.z - b.z, dy = tmp.y - b.y; const big = G.player.ride && G.player.seat === 0; if (dx * dx + dz * dz < (big ? 2.4 : .2) && Math.abs(dy) < (big ? 2 : .85)) { G.player.damage(p.dmg, p.pos, 'bolt'); hitP = true; } }
          if (hitP) done = true;
          else if (h) { done = true; if (p.splash) C.explode(h.point, p.splash, p.dmg, { src: p.src, by: p.by, bld: p.bld, kind: p.kind === 'shell' ? 'shell' : p.kind === 'frag' ? 'grenade' : 'rocket' }); else { G.fx.impact(h.point, h.normal, h.surface ?? 'rock'); if (h.kind === 'building') G.factory.damage(h.ent, p.dmg, 'enemy'); } }
          else { p.pos.addScaledVector(p.vel, dt); if (p.life <= 0) { done = true; if (p.splash) C.explode(p.pos, p.splash, p.dmg, { src: p.src, by: p.by, kind: 'rocket' }); } }
        }
        G.fx.trail?.(p.id, done ? null : p.pos, p.kind, p.vel);
        if (done) live.splice(i, 1);
      }
    },
  };
  return C;
}
