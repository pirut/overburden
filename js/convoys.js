// Trucks. command.js drives them along the roads; this gives them a body: what you see, what stops a bullet, what they leave behind.
//   G.convoys.list             [{id, x, z, rot, hp, max, st}]   st: go | halt | taken | burnt
//   G.convoys.put(id, ...)     host: where a truck is now        G.convoys.sync(rows)   clients: what the host says
//   G.convoys.raycast(o, d, max)   G.convoys.damage(id, n)   G.convoys.blast(pos, r, n)
// Events: truck:hit {id}  truck:burnt {id, x, z}
import * as THREE from 'three';
import * as kit from './biomeprops.js';

const HL = 3.3, HW = 1.2, TOP = 3.1, CAP = 40, { min, max, hypot, abs, cos, sin, atan2 } = Math;
export function createConvoys(G) {
  const T = G.cfg.COMMAND.truck, list = [], M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), c = new THREE.Color(), v = new THREE.Vector3(), n = new THREE.Vector3(); let mesh = null, geo = -1, uid = 0, used = 0;
  function build() { if (mesh || !kit.warmProps('camp', 2)) return !!mesh; const E = kit.campKit().filter(o => o.key === 'box_truck'), b = kit.propBatch(E, CAP); mesh = b.mesh; geo = b.near.box_truck; mesh.frustumCulled = false; for (let i = 0; i < CAP; i++) { mesh.addInstance(geo); mesh.setVisibleAt(i, false); mesh.setMatrixAt(i, M.identity()); } mesh.setColorAt(0, c.set(0xffffff)); G.scene.add(mesh); return true; }
  const by = id => list.find(t => t.id === id), ground = (x, z) => G.world.heightAt(x, z);
  const local = (t, x, z) => { const C = cos(t.rot), S = sin(t.rot), dx = x - t.x, dz = z - t.z; return [dx * C - dz * S, dx * S + dz * C]; }; // the cab is at +x
  function burn(t, loud = true) { if (t.st === 'burnt') return; t.st = 'burnt'; t.hp = 0; t.left = 60; const at = v.set(t.x, t.y + 1.2, t.z).clone(); if (loud) { G.fx.explosion(at, 6, 'rocket'); G.bus.emit('explosion', { pos: at, radius: 6, kind: 'rocket' }); G.director?.shake?.(.7, at); } G.bus.emit('truck:burnt', { id: t.id, x: t.x, z: t.z }); }
  const X = {
    list, by,
    make(x, z, rot) { const t = { id: ++uid, x, z, y: ground(x, z), rot, hp: T.hp, max: T.hp, st: 'go', left: 1e9, tx: x, tz: z, tr: rot, dust: 0, pitch: 0 }; list.push(t); return t; },
    put(t, x, z, rot) { t.tx = x; t.tz = z; t.tr = rot; },
    burn: t => burn(t), drop(t) { const i = list.indexOf(t); if (i >= 0) list.splice(i, 1); },
    damage(id, k) { const t = by(id); if (!t || t.mine || t.st === 'burnt') return; if (G.auth === false) { G.net.request('truck', { id, n: k }); return; } t.hp -= k; G.bus.emit('truck:hit', { id }); if (t.hp <= 0) burn(t); },
    blast(at, r, k) { for (const t of [...list]) { const [a, b] = local(t, at.x, at.z), d = hypot(max(0, abs(a) - HL), max(0, abs(b) - HW)); if (d < r && abs(at.y - t.y) < r + 3) X.damage(t.id, k * (1 - d / r * .6)); } },
    raycast(o, d, far) {
      let best = null; for (const t of list) { const C = cos(t.rot), S = sin(t.rot), dx = o.x - t.x, dz = o.z - t.z, O = [dx * C - dz * S, o.y - t.y, dx * S + dz * C], D = [d.x * C - d.z * S, d.y, d.x * S + d.z * C], lo = [-HL, .3, -HW], hi = [HL, TOP, HW]; let t0 = 0, t1 = best ? best.dist : far, ax = -1, sg = 0, ok = true;
        for (let i = 0; i < 3 && ok; i++) { if (abs(D[i]) < 1e-6) { ok = O[i] > lo[i] && O[i] < hi[i]; continue; } let a = (lo[i] - O[i]) / D[i], b = (hi[i] - O[i]) / D[i], g = -1; if (a > b) { [a, b] = [b, a]; g = 1; } if (a > t0) { t0 = a; ax = i; sg = g; } t1 = min(t1, b); ok = t0 <= t1; }
        if (!ok || ax < 0) continue; const N = [0, 0, 0]; N[ax] = sg; best = { dist: t0, truck: t, point: new THREE.Vector3().copy(o).addScaledVector(d, t0), normal: new THREE.Vector3(N[0] * C + N[2] * S, N[1], -N[0] * S + N[2] * C) }; } return best;
    },
    // rows: [id, x, z, rot, hp, st]
    sync(rows) { const seen = new Set(); for (const [id, x, z, rot, hp, st, mine] of rows ?? []) { seen.add(id); let t = by(id); if (!t) { t = X.make(x, z, rot); t.id = id; t.mine = !!mine; } X.put(t, x, z, rot); t.hp = hp; if (st === 'burnt' && t.st !== 'burnt') burn(t); else t.st = st; } for (const t of [...list]) if (!seen.has(t.id)) X.drop(t); },
    pack: () => list.map(t => [t.id, Math.round(t.x * 10) / 10, Math.round(t.z * 10) / 10, Math.round(t.rot * 100) / 100, Math.round(t.hp), t.st, t.mine ? 1 : 0]),
    reset() { list.length = 0; }, warm: () => build(),
    update(dt) {
      if (!list.length && !used) return; if (!build()) return; const P = G.player, client = G.auth === false;
      for (const t of [...list]) {
        if (dt > 0) {
          const ox = t.x, oz = t.z, dx = t.tx - ox, dz = t.tz - oz, D = hypot(dx, dz), k = D > 30 ? 1 : D > .02 ? min(1, (4.6 + D * .9) * dt / D) : 0; t.x += dx * k; t.z += dz * k; let a = t.tr - t.rot; a = atan2(sin(a), cos(a)); t.rot += a * min(1, dt * 2.6); t.y = ground(t.x, t.z); const C = cos(t.rot), S = sin(t.rot), front = ground(t.x + C * 2.3, t.z - S * 2.3), back = ground(t.x - C * 2, t.z + S * 2); t.y = (front + back) / 2; t.pitch += (atan2(front - back, 4.3) - t.pitch) * min(1, dt * 6); const go = hypot(t.x - ox, t.z - oz) / dt;
          if (go > 1 && (t.dust -= dt) <= 0) { t.dust = .16; G.fx.dust(v.set(t.x - C * 3.2, t.y + .15, t.z + S * 3.2), 1.6); } if (t.st === 'burnt' && (t.dust -= dt) <= 0) { t.dust = .22; G.fx.smoke(v.set(t.x + C * (Math.random() * 3 - 1), t.y + 1.6, t.z - S * (Math.random() * 3 - 1)), 1.9, 3.4, 0x17181a); }
          if (P?.alive) { const [lx, lz] = local(t, P.pos.x, P.pos.z), ex = HL + .42 - abs(lx), ez = HW + .42 - abs(lz); if (ex > 0 && ez > 0 && P.pos.y < t.y + TOP - .2) { let mx = 0, mz = 0; if (ex < ez) mx = ex * Math.sign(lx || 1); else mz = ez * Math.sign(lz || 1); P.pos.x += mx * C + mz * S; P.pos.z += -mx * S + mz * C; if (go > 3 && ex < ez && !t.mine && G.time.now > (t.bump ?? 0)) { t.bump = G.time.now + 1; P.damage?.(30, v.set(t.x, t.y + 1, t.z), 'enemy'); } } }
          if ((t.left -= dt) <= 0 && !client && hypot(P.pos.x - t.x, P.pos.z - t.z) > 60) X.drop(t);
        }
      }
      let i = 0; for (const t of list) { if (i >= CAP) break; mesh.setVisibleAt(i, true); mesh.setMatrixAt(i, M.compose(p.set(t.x, t.y - (t.st === 'burnt' ? .12 : 0), t.z), q.setFromEuler(e.set(0, t.rot, t.pitch + (t.st === 'burnt' ? .03 : 0), 'YXZ')), s)); mesh.setColorAt(i, c.set(t.st === 'burnt' ? 0x1b1917 : t.mine ? 0xffb45e : 0xffffff)); i++; } for (let j = i; j < used; j++) mesh.setVisibleAt(j, false); used = i; mesh.visible = i > 0;
    },
  };
  return X;
}
