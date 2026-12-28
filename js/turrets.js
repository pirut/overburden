// Autoguns, rocket batteries and arc towers: who to shoot, turning, firing, and the state the view animates.
//
// ent.yaw uses the player convention (0 looks toward -Z), ent.pitch is up. Damage is applied by combat.js and
// enemies.js, which ignore it on clients, so the same code runs everywhere and everyone sees the same fight.
//
// Additions to the contract:
//   view(ent)   {recoil 0..1, side ±1, spin rad, charge 0..1} for factoryview, or null
//   targetOf(ent) the enemy it is aiming at, or null
import * as THREE from 'three';
import { GUN as GUNS_ } from './buildingmodels.js';
import { CANNON, FLAK, HOWITZER, CRAM } from './bigmodels.js';
const GUN = { ...GUNS_, cannon: { ...CANNON, side: 0 }, flak: FLAK, howitzer: { ...HOWITZER, side: 0 }, cram: { ...CRAM, side: 0 } };

const PI = Math.PI, clamp = THREE.MathUtils.clamp, angle = a => { a = (a + PI) % (PI * 2); return a < 0 ? a + PI : a - PI; };
const TALL = 2.3;            // buildings lower than this never block a turret: it fires over them
const THIN = new Set(['pole', 'lamp']);
const THREAT = { runner: 1.1, rifleman: 1, sapper: 1.4, marksman: 1.15, grenadier: 1.35, heavy: .9, dredge: 1.1, technical: 1.5, armcar: .6, apc: .5 };
const ROCKET = { g: 14, speed: 24 }, HOP = 7; // rocket arc, metres between lightning hops

export function createTurrets(G) {
  const S = new Map(), V = () => new THREE.Vector3(), o = V(), d = V(), p = V(), q = V(), aim = V(), near = [], chain = [], hitSet = new Set(); let tick = 0;
  const alive = e => e && !e.dead && e.hp > 0 && e.pos;
  const of = ent => { let s = S.get(ent.id); if (!s || s.ent !== ent) S.set(ent.id, s = { ent, recoil: 0, side: 1, spin: 0, spinV: 0, charge: .2, cool: 0, think: G.rng() * .25, seen: false, target: null, idle: G.rng() * 20, home: Math.atan2(-G.cfg.DIRS[ent.rot][0], -G.cfg.DIRS[ent.rot][1]), rot: ent.rot, dry: false, lost: 0, seenAt: 0 }); if (s.rot !== ent.rot) { s.rot = ent.rot; s.home = Math.atan2(-G.cfg.DIRS[ent.rot][0], -G.cfg.DIRS[ent.rot][1]); } return s; };
  const pivot = (ent, out) => out.set(ent.cx, GUN[ent.type].y, ent.cz);
  const facing = (yaw, pitch, out) => out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

  function muzzle(ent, out = V(), side = of(ent).side) {
    const g = GUN[ent.type]; if (!g) return out.set(ent.cx, 1.5, ent.cz); pivot(ent, out); if (ent.type === 'tesla') return out; facing(ent.yaw, ent.pitch, q);
    if (ent.type === 'mortar') { const n = of(ent).tube ?? 0, z = (n % 3 - 1) * .32, y = (n > 2 ? -1 : 1) * .19; out.addScaledVector(q, g.len); out.x += Math.cos(ent.yaw) * z; out.z -= Math.sin(ent.yaw) * z; out.y += y; return out; }
    out.addScaledVector(q, g.len + .05); const k = g.side * side; out.x += Math.cos(ent.yaw) * k; out.z -= Math.sin(ent.yaw) * k; return out;
  }
  const middle = (e, out) => out.set(e.pos.x, e.pos.y + e.height * .55, e.pos.z);

  // Clear path from a to b? Terrain by ray, tall machines by walking the grid.
  function clear(ent, a, b) {
    d.copy(b).sub(a); const len = d.length(); if (len < 1e-3) return true; d.multiplyScalar(1 / len);
    const n = Math.ceil(len / .7); for (let i = 2; i < n; i++) { const t = i / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, h = G.factory.at(Math.floor(x), Math.floor(z)); if (h && h !== ent && h.def.height >= TALL && !THIN.has(h.type) && a.y + (b.y - a.y) * t < h.def.height - .15) return false; }
    const w = G.world.raycast(a, d, len - .4); return !w || w.dist > len - .6;
  }
  const flat = (ent, e) => Math.hypot(e.pos.x - ent.cx, e.pos.z - ent.cz);

  // ---- choosing ----------------------------------------------------------------------------------------------
  function pickGun(ent, s) { // near and dangerous first, stick with the current one unless something is clearly better
    let best = null, bs = -1; const R = ent.def.range * (G.mods.turretRange ?? 1); pivot(ent, o); near.length = 0;
    for (const e of G.enemies.list) { if (!alive(e)) continue; const r = flat(ent, e); if (r > R + e.radius || e.type === 'tank' || e.air && Math.hypot(r, e.pos.y - o.y) > R + 6) continue; /* rounds bounce off a tank */ const aimOff = Math.abs(angle(Math.atan2(-(e.pos.x - ent.cx), -(e.pos.z - ent.cz)) - ent.yaw)); near.push({ e, k: (THREAT[e.type] ?? 1) * (e.elite ? 1.2 : 1) * (1.15 - r / R) * (1 - aimOff * .06) * (e === s.target ? 1.3 : 1) * (e.hp < e.maxHp * .35 ? 1.12 : 1) }); }
    near.sort((a, b) => b.k - a.k); for (let i = 0; i < Math.min(near.length, 7); i++) if (near[i].k > bs && clear(ent, o, middle(near[i].e, p))) { best = near[i].e; break; } near.length = 0; return best;
  }
  function pickMortar(ent, s) { // the enemy whose neighbourhood holds the most machine
    let best = null, bs = 0; const { range, minRange, splash } = ent.def;
    for (const e of G.enemies.list) { if (!alive(e) || e.flying) continue; const r = flat(ent, e); if (r > range || r < minRange) continue; let k = 0; for (const f of G.enemies.list) { if (!alive(f) || f.flying) continue; const x = f.pos.x - e.pos.x, z = f.pos.z - e.pos.z, l = splash + f.radius; if (x * x + z * z < l * l) k += Math.min(f.hp, ent.def.dmg * 2.2) / ent.def.dmg + .35; } if (e === s.target) k *= 1.25; for (const t of S.values()) if (t !== s && t.target === e && t.ent.type === 'mortar') k *= .72; if (k > bs) { bs = k; best = e; } }
    return best;
  }
  function pickTesla(ent) { let best = null, bd = ent.def.range * (G.mods.turretRange ?? 1); pivot(ent, o); for (const e of G.enemies.list) { if (!alive(e) || e.air) continue; const r = Math.max(0, flat(ent, e) - e.radius); if (r < bd && clear(ent, o, middle(e, p))) { bd = r; best = e; } } return best; }

  // ---- firing ------------------------------------------------------------------------------------------------
  function empty(ent, s) { if (!s.dry) { s.dry = true; G.bus.emit('turret:empty', { ent }); } }
  function shootGun(ent, s, first) {
    ent.ammo--; s.side = -s.side; s.recoil = 1; s.spinV = 13; muzzle(ent, p, s.side); facing(ent.yaw, ent.pitch, d); if (first) { d.x += (G.rng() - .5) * .022; d.y += (G.rng() - .5) * .016; d.z += (G.rng() - .5) * .022; d.normalize(); }
    const def = ent.def; G.combat.bullet({ o: p, d, dmg: def.dmg, range: def.range * (G.mods.turretRange ?? 1) + 12, falloff: [def.range * .7, def.range * (G.mods.turretRange ?? 1) + 10, .7], crit: 1.4, src: 'turret', weapon: 'turret', from: p });
    const c = G.camera.position, r2 = (c.x - ent.cx) ** 2 + (c.z - ent.cz) ** 2; if (r2 < 8100) G.fx.muzzle?.(p, d, 'turret'); if (r2 < 1600 && G.fx.shell) { q.set(ent.cx, GUN.turret.y + .1, ent.cz); aim.set(Math.cos(ent.yaw) * 2.4, 2 + G.rng(), -Math.sin(ent.yaw) * 2.4); G.fx.shell(q, aim, 'rounds'); }
    G.bus.emit('turret:shot', { ent, type: ent.type, pos: p, dir: d });
  }
  // Lob solution to a moving target: fills vel, returns flight time.
  function lob(ent, e, vel) { muzzle(ent, p); const r = flat(ent, e), t = clamp(r / ROCKET.speed, 1.15, 2.4), lead = e.vel && !e.boss ? .85 : 0; const x = e.pos.x + (e.vel?.x ?? 0) * t * lead, z = e.pos.z + (e.vel?.z ?? 0) * t * lead, y = e.pos.y + .3; vel.set((x - p.x) / t, (y - p.y) / t + ROCKET.g * t / 2, (z - p.z) / t); return t; }
  function shootMortar(ent, s) {
    ent.ammo--; s.tube = ((s.tube ?? -1) + 1) % 6; s.recoil = 1; lob(ent, s.target, aim); muzzle(ent, p); d.copy(aim).normalize(); G.combat.rocket({ pos: p, vel: aim, dmg: ent.def.dmg, splash: ent.def.splash, src: 'turret', kind: 'rocket', gravity: ROCKET.g });
    G.fx.muzzle?.(p, d, 'rocket'); q.copy(p).addScaledVector(d, -1.7); G.fx.smoke?.(q, 1.1, 1.6, 0x8b8f92); G.bus.emit('turret:shot', { ent, type: ent.type, pos: p, dir: d });
  }
  function shootTesla(ent, s) {
    chain.length = 0; hitSet.clear(); let from = pivot(ent, o), e = s.target, dmg = ent.def.dmg * (G.mods.tesla ?? 1); const pts = [from.clone()];
    for (let n = 0; n < ent.def.chain + (G.mods.teslaChain | 0) && e; n++) {
      hitSet.add(e); const m = middle(e, V()); pts.push(m); chain.push([e, dmg, m]); dmg *= .82; let best = null, bd = HOP; near.length = 0; for (const f of G.enemies.inRadius(e.pos, HOP, near) ?? near) if (alive(f) && !hitSet.has(f)) { const l = f.pos.distanceTo(e.pos); if (l < bd) { bd = l; best = f; } } near.length = 0; e = best;
    }
    G.fx.arc?.(pts); G.fx.light?.(pts[0], 0x9fdcff, 9, 16, .16); d.copy(pts[1]).sub(pts[0]).normalize(); s.charge = 1; s.recoil = 1;
    for (const [f, n, m] of chain) { G.fx.impact?.(m, q.set(0, 1, 0), 'enemy'); G.enemies.damage(f, n, { src: 'turret', weapon: 'tesla', point: m, dir: d }); }
    G.bus.emit('turret:shot', { ent, type: ent.type, pos: pts[0], dir: d });
  }

  // ---- turning -----------------------------------------------------------------------------------------------
  function steer(ent, yaw, pitch, rate, dt) { const a = angle(yaw - ent.yaw), m = rate * dt, ease = Math.min(m, Math.abs(a) * Math.min(1, dt * 14)); ent.yaw = angle(ent.yaw + Math.sign(a) * ease); ent.pitch += clamp(pitch - ent.pitch, -rate * dt, rate * dt) * Math.min(1, dt * 60 * .5); return Math.abs(angle(yaw - ent.yaw)) + Math.abs(pitch - ent.pitch) * .7; }
  function scan(ent, s, dt) { // sweep around where it was built to look, with pauses
    s.idle += dt; const t = s.idle * .33 + ent.id, w = Math.sin(t) + Math.sin(t * .43 + 2) * .6, home = s.lost > 0 ? s.seenAt : s.home; s.lost -= dt; steer(ent, home + clamp(w, -.9, .9) * .85, ent.type === 'mortar' ? .55 : .02, ent.def.turn * .22, dt);
  }
  function pickCannon(ent, s) { // something with an engine, or failing that the biggest man in sight
    let best = null, bs = 0; const R = ent.def.range * (G.mods.turretRange ?? 1); pivot(ent, o); near.length = 0; for (const e of G.enemies.list) { if (!alive(e)) continue; const r = flat(ent, e); if (r > R + e.radius || e.air) continue; near.push({ e, k: (e.type === 'tank' ? 9 : e.type === 'apc' ? 7 : e.type === 'armcar' ? 6 : e.def.boss ? 8 : e.type === 'technical' ? 4 : e.type === 'heavy' ? 1.2 : .7) * (1.2 - r / R) * (e === s.target ? 1.3 : 1) }); }
    near.sort((a, b) => b.k - a.k); for (let i = 0; i < Math.min(near.length, 6); i++) if (clear(ent, o, middle(near[i].e, p))) { best = near[i].e; break; } near.length = 0; return best;
  }
  function shootCannon(ent, s) { ent.ammo--; s.recoil = 1; muzzle(ent, p); facing(ent.yaw, ent.pitch, d); G.combat.rocket({ pos: p.clone(), vel: d.clone().multiplyScalar(130), dmg: ent.def.dmg, splash: ent.def.splash, src: 'turret', kind: 'cannon' }); G.fx.muzzle?.(p, d, 'cannon'); G.audio?.play?.('tank_cannon', { pos: p.clone(), vol: .8, pitch: 1.25 }); G.bus.emit('turret:shot', { ent, type: 'cannon', pos: p, dir: d }); }
  function cannon(ent, s, dt) {
    s.cool -= dt; if (!(ent.ammo > 0)) { empty(ent, s); s.target = null; ent.targetId = null; steer(ent, ent.yaw, -.2, .6, dt); return; } s.dry = false;
    think(ent, s, dt); const e = s.target; if (!alive(e)) { s.target = null; ent.targetId = null; scan(ent, s, dt); return; }
    pivot(ent, o); middle(e, aim); const t = o.distanceTo(aim) / 130; if (e.vel) aim.addScaledVector(e.vel, t); d.copy(aim).sub(o); const off = steer(ent, Math.atan2(-d.x, -d.z), clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -.3, .6), ent.def.turn, dt); if (off < .03 && s.cool <= 0) { shootCannon(ent, s); s.cool = 1 / (ent.def.rof * (G.mods.turretRof ?? 1)); }
  }
  // Anti-air: nothing on the ground interests it. Its shells go off where the target ought to be by then.
  function pickAir(ent, s) { let best = null, bd = ent.def.range * (G.mods.turretRange ?? 1); pivot(ent, o); for (const e of G.enemies.list) { if (!alive(e) || !e.air) continue; const r = Math.hypot(flat(ent, e), e.pos.y - o.y) * (e === s.target ? .8 : 1); if (r < bd && clear(ent, o, middle(e, p))) { bd = r; best = e; } } return best; }
  function flak(ent, s, dt) {
    s.cool -= dt; if (!(ent.ammo > 0)) { empty(ent, s); s.target = null; ent.targetId = null; steer(ent, ent.yaw, -.1, .6, dt); return; } s.dry = false;
    think(ent, s, dt); const e = s.target; if (!alive(e)) { s.target = null; ent.targetId = null; s.idle += dt; steer(ent, s.home + Math.sin(s.idle * .3 + ent.id) * 1.2, .55 + Math.sin(s.idle * .21) * .2, ent.def.turn * .25, dt); return; }
    pivot(ent, o); middle(e, aim); const dist = o.distanceTo(aim), t = dist / 230; if (e.vel) aim.addScaledVector(e.vel, t); d.copy(aim).sub(o); const off = steer(ent, Math.atan2(-d.x, -d.z), clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -.05, 1.4), ent.def.turn, dt); if (off > .08 || s.cool > 0) return;
    s.cool = 1 / (ent.def.rof * (G.mods.turretRof ?? 1)); ent.ammo--; s.side = -s.side; s.recoil = 1; muzzle(ent, p, s.side); const k = 1 + dist * .018; aim.x += (G.rng() - .5) * k * 2; aim.y += (G.rng() - .5) * k * 1.4; aim.z += (G.rng() - .5) * k * 2; G.air.flak(p, aim, t, { dmg: ent.def.dmg * (G.mods.bulletDmg ?? 1) }); facing(ent.yaw, ent.pitch, d); G.bus.emit('turret:shot', { ent, type: 'flak', pos: p, dir: d });
  }
  function think(ent, s, dt) {
    s.think -= dt; if (s.think > 0 && (!s.target || alive(s.target))) return; s.think = .18 + G.rng() * .1; const was = s.target;
    s.target = ent.type === 'turret' ? pickGun(ent, s) : ent.type === 'mortar' ? pickMortar(ent, s) : ent.type === 'cannon' ? pickCannon(ent, s) : ent.type === 'flak' ? pickAir(ent, s) : pickTesla(ent); ent.targetId = s.target?.id ?? null; if (was && !s.target) { s.lost = 3.5; s.seenAt = ent.yaw; }
  }
  function gun(ent, s, dt) {
    if (!(ent.ammo > 0)) { empty(ent, s); s.target = null; ent.targetId = null; s.spinV *= Math.exp(-dt * 3); s.idle += dt; steer(ent, ent.yaw, -.32, 1.1, dt); return; } s.dry = false;
    think(ent, s, dt); const e = s.target; if (!alive(e)) { s.target = null; ent.targetId = null; scan(ent, s, dt); return; }
    pivot(ent, o); middle(e, aim); const dist = o.distanceTo(aim), t = Math.min(.12, dist / 260); if (e.vel) aim.addScaledVector(e.vel, t); d.copy(aim).sub(o); const yaw = Math.atan2(-d.x, -d.z), pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)), off = steer(ent, yaw, clamp(pitch, -.6, 1.2), ent.def.turn, dt);
    const ok = Math.max(.05, Math.min(.35, e.radius / Math.max(1, dist))); s.cool -= dt; if (off > ok) { s.cool = Math.max(s.cool, 0); return; }
    const gap = 1 / (ent.def.rof * (G.mods.turretRof ?? 1)); let n = 0; while (s.cool <= 0 && ent.ammo > 0 && n++ < 3) { shootGun(ent, s, true); s.cool += gap; }
  }
  function mortar(ent, s, dt) {
    s.cool -= dt; if (!(ent.ammo > 0)) { empty(ent, s); s.target = null; ent.targetId = null; steer(ent, ent.yaw, .2, .6, dt); return; } s.dry = false;
    think(ent, s, dt); const e = s.target; if (!alive(e)) { s.target = null; ent.targetId = null; scan(ent, s, dt); return; }
    lob(ent, e, aim); const off = steer(ent, Math.atan2(-aim.x, -aim.z), Math.atan2(aim.y, Math.hypot(aim.x, aim.z)), ent.def.turn, dt); if (off < .07 && s.cool <= 0) { shootMortar(ent, s); s.cool = 1 / (ent.def.rof * (G.mods.turretRof ?? 1)); }
  }
  function tesla(ent, s, dt) {
    const sat = ent.sat ?? 1; if (sat < .1) { s.target = null; ent.targetId = null; s.charge += -s.charge * Math.min(1, dt * 3); return; } think(ent, s, dt); s.cool -= dt * sat; const e = s.target, want = alive(e) ? .55 + .45 * (1 - clamp(s.cool * ent.def.rof, 0, 1)) : .22; s.charge += (want - s.charge) * Math.min(1, dt * 6);
    if (alive(e) && s.cool <= 0 && flat(ent, e) < ent.def.range * (G.mods.turretRange ?? 1) + e.radius) { shootTesla(ent, s); s.cool = 1 / ent.def.rof; }
  }
  const RUN = { turret: gun, mortar, cannon, tesla, flak, howitzer: (e, s, dt) => G.arty.gun(e, s, dt), cram: (e, s, dt) => G.arty.catch(e, s, dt) }, TYPES = Object.keys(RUN);

  G.bus.on('remove', ({ ent, turned }) => { if (!turned) S.delete(ent?.id); });
  return {
    muzzle, view: ent => S.get(ent.id) ?? null, targetOf: ent => S.get(ent.id)?.target ?? null,
    reset() { S.clear(); },
    update(dt) {
      if (dt <= 0) return; tick++;
      for (const ty of TYPES) for (const ent of G.factory.byType(ty)) { const s = of(ent); s.recoil = Math.max(0, s.recoil - dt * (ty === 'turret' ? 13 : ty === 'mortar' ? 1.1 : ty === 'cannon' ? 2.2 : ty === 'flak' ? 11 : ty === 'howitzer' ? 1.3 : 6)); s.spinV *= Math.exp(-dt * 2.4); s.spin = (s.spin + s.spinV * dt) % (PI * 2); if (ent.hp > 0) RUN[ty](ent, s, dt); }
      if (tick % 300 === 0) for (const id of S.keys()) if (!G.factory.entities.has(id)) S.delete(id);
    },
  };
}
