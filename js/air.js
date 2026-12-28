// Everything that flies with a pilot in it, and the guns that shoot at it. vehicles.js owns the lists, the seats and the network;
// this file does the flying.
//
//   yours   fly(v, dt, free, I, p)   you are at the stick      settle(v, dt)   nobody is: it comes down by itself
//           hook(v)   pick up or put down a crate              threat          the nearest gun that could hit you, or null
//   theirs  think(e, dt, p)   gun(e, dt)   wreck(e)            allowed(w)      may they send gunships yet?
//   both    pose(o, kind, s, dt)   flak(from, at, time, o)     a shell that bursts where its target ought to be by then
// Heights are world heights. Events: air:flak air:lift air:drop air:down air:warn
import * as THREE from 'three';
import { AIR, buildAir, warmAir } from './airmodels.js';
import { Kit, hullMaterial } from './kit.js';
const { min, max, hypot, abs, cos, sin, atan2, exp } = Math, PI = Math.PI, clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => atan2(sin(a), cos(a)), V = () => new THREE.Vector3();
const CEIL = 78, ON_STATION = 78, SHELL = 230, BURST = 5.2; // metres over the ground, seconds before a gunship has had enough, metres a second, metres

export function createAir(G) {
  const a = V(), b = V(), c = V(), d0 = V(), eu = new THREE.Euler(), falling = [], bursts = []; let threat = null, warm = null, loadGeo = null, loadMat = null, threatT = 0, warned = -99;
  const now = () => G.time.now, rnd = () => G.rng(), auth = () => G.auth !== false, emit = (n, e) => G.bus.emit(n, e), P = () => G.player, C = G.cfg.VEHICLES, heli = () => C.yours.heli;
  const under = (x, z, y = 1e3) => G.world.groundAt?.(x, z, y) ?? 0, land = (x, z) => G.world.heightAt(x, z); // under: whatever you would come down on. land: only the ground
  const roof = (x, z) => { const e = G.factory.at(Math.floor(x), Math.floor(z)); return e && e.def.height > .3 ? e.def.height : 0; };
  // The highest thing in a circle, for a pilot who would like to miss it.
  function peak(x, z, r = 14) { let h = max(land(x, z), under(x, z, 200)) + roof(x, z); for (let i = 0; i < 6; i++) { const t = i * 1.047; h = max(h, land(x + cos(t) * r, z + sin(t) * r), under(x + cos(t) * r * .6, z + sin(t) * r * .6, 200)); } return h; }

  // s: {x, y, z, yaw, tp, tr, ty, gp, spool}. Lean and nose are in the machine's own frame, the gun in the world's.
  function pose(o, kind, s, dt) {
    const D = AIR[kind]; o.group.position.set(s.x, s.y, s.z); o.group.quaternion.setFromEuler(eu.set(s.tr, s.yaw + PI / 2, s.tp, 'YXZ')); o.turret.rotation.y = clamp(wrap(s.ty - s.yaw), -1.9, 1.9); o.gun.rotation.z = clamp(s.gp - s.tp, -1.1, D.up); o.spin(dt, s.spool);
    if (s.spool > .6 && dt > 0 && (o.wash = (o.wash ?? 0) - dt) < 0) { o.wash = .07; const h = s.y - under(s.x, s.z, s.y + 1); if (h < 11) { const t = rnd() * 6.283, r = 3 + rnd() * 4, k = 1 - h / 11; G.fx.dust(b.set(s.x + cos(t) * r, s.y - h + .2, s.z + sin(t) * r), .8 + k * 1.6); } }
    if (o.load !== !!s.load && kind === 'heli') { if (!loadGeo) crate(); o.load = !!s.load; if (o.load) { o.box ??= new THREE.Mesh(loadGeo, loadMat); o.box.castShadow = o.box.receiveShadow = true; G.scene.add(o.box); } else o.box?.removeFromParent(); }
    if (o.load) { const k = dt > 0 ? min(1, dt * 4) : 1; o.sx = (o.sx ?? 0) + (s.tp * 1.6 - (o.sx ?? 0)) * k; o.sz = (o.sz ?? 0) + (s.tr * 1.6 - (o.sz ?? 0)) * k; o.box.position.set(s.x, s.y + D.hook[1], s.z); o.box.quaternion.setFromEuler(eu.set(o.sz, s.yaw + PI / 2, o.sx, 'YXZ')); }
  }
  function crate() { // a crate on four lines
    const k = new Kit(), dk = { c: 0x22262a, r: .7, w: .3 }, wt = { c: 0xe8e2d2, r: .7, w: .5 }, or = { c: 0xe8590c, r: .55, w: .3 }; for (const s of [-1, 1]) for (const t of [-1, 1]) k.tube([[0, 0, 0], [s * .25, -.85, t * .25], [s * .5, -1.7, t * .5]], .016, dk); k.box(1.05, .9, 1.05, { at: [0, -2.15, 0], ...wt }).box(1.07, .16, 1.07, { at: [0, -1.95, 0], ...or }); for (const s of [-1, 1]) k.box(.1, .92, 1.09, { at: [s * .4, -2.15, 0], ...dk }); loadGeo = k.geometry(); loadMat = hullMaterial({ scale: .9 });
  }
  // The helicopter a player is in and off the ground with, if he is.
  const flies = q => { const v = q.ride && typeof q.ride === 'object' ? q.ride : G.vehicles.mine.find(w => w.seats.includes(q.id)); return v?.kind === 'heli' && !v.land && v.hp > 0 ? v : null; };
  const free = o => { o.box?.removeFromParent(); o.load = false; }; // when a body goes back on the shelf

  // ---- yours -------------------------------------------------------------------------------------------------------------------
  const tank = () => heli().fuel * (G.mods.heliFuel ?? 1);
  const start = v => { v.vx = v.vy = v.vz = 0; v.tp = v.tr = 0; v.spool = 0; v.fuel ??= heli().fuel; v.land = true; v.load ??= null; v.y = under(v.x, v.z, v.y + 2); v.bump = 0; v.dying = 0; };
  // Common to a machine with and without a pilot: lift, fuel, the ground, walls and trees. Returns how hard it hit something, 99 for a crash.
  function move(v, dt, wantF, wantR, wantY, wantYaw, on) {
    const K = C.drive.heli, dying = v.dying > 0, dry = v.fuel <= 0, s = sin(v.yaw), k = cos(v.yaw); v.spool = clamp(v.spool + (on && !dry ? dt / 2.6 : -dt / 5), 0, 1); const lift = dying ? .35 : v.spool > .85 ? 1 : 0;
    if (v.spool > .3) v.fuel = max(0, v.fuel - dt * K.burn * (v.land ? .3 : (1 + hypot(v.vx, v.vz) / K.top * .5) * (v.load ? 1.25 : 1)));
    let y = wantY * (wantY > 0 ? K.climb : K.sink); const top = land(v.x, v.z) + CEIL; if (y > 0) y *= clamp((top - v.y) / 8, 0, 1); else if (!dry && !dying) y *= clamp((v.y - max(under(v.x, v.z, v.y + 1.2), land(v.x, v.z))) / 8, .2, 1); /* it comes down softly by itself */ if (v.load) y *= .8; if (dry && !v.land) y = min(y, -4.5); if (dying) y = -8.5; if (!lift && !dying) y = v.land ? 0 : -6;
    if (v.land && y > .2 && lift) { v.land = false; v.vy = .6; }
    if (v.land) { v.vx *= exp(-dt * 6); v.vz *= exp(-dt * 6); v.vy = 0; v.tp *= exp(-dt * 5); v.tr *= exp(-dt * 5); v.y = under(v.x, v.z, v.y + 1); return 0; }
    const heavy = v.load ? .8 : 1, f = wantF * K.top * (G.mods.heliSpeed ?? 1) * heavy * (lift || dying ? 1 : .4), r = wantR * K.side * heavy * (lift ? 1 : .3), ax = -s * f + k * r, az = -k * f - s * r, m = min(1, dt * (dying ? .4 : K.grip)); const ox = v.vx, oz = v.vz; v.vx += (ax - v.vx) * m; v.vz += (az - v.vz) * m; v.vy += (y - v.vy) * min(1, dt * 2.5);
    // the nose follows your eyes, not at once
    const spin = dying ? (v.turnaway ??= rnd() < .5 ? 3.4 : -3.4) : clamp(wrap(wantYaw - v.yaw) * 2.6, -K.turn, K.turn); v.rate = (v.rate ?? 0) + (spin - (v.rate ?? 0)) * min(1, dt * 5); v.yaw = wrap(v.yaw + v.rate * dt);
    const cx = (v.vx - ox) / max(dt, .004), cz = (v.vz - oz) / max(dt, .004), af = -(cx * s + cz * k), ar = cx * k - cz * s, sf = -(v.vx * s + v.vz * k), sr = v.vx * k - v.vz * s; v.tp += (clamp(-af * .034 - sf * .0065, -.42, .36) - v.tp) * min(1, dt * 4); v.tr += (clamp(ar * .036 + sr * .008 - v.rate * sf * .008, -.5, .5) - v.tr) * min(1, dt * 4);
    v.x += v.vx * dt; v.z += v.vz * dt; v.y += v.vy * dt; v.sp = hypot(v.vx, v.vz); return touch(v, dt);
  }
  function touch(v, dt) {
    let hit = 0; const s = sin(v.yaw), k = cos(v.yaw), sp = hypot(v.vx, v.vz); for (const [f, h, r] of [[2.6, .9, 1.5], [-.6, .9, 1.6], [-6.5, 2.2, .8]]) { a.set(v.x - s * f, v.y + h, v.z - k * f); const x = a.x, z = a.z, y = v.y - land(a.x, a.z); if (y > 26) continue; G.world.collide(a, r, 2.4); if (y < 9) G.factory.collide?.(a, r, 2.4); const m = hypot(a.x - x, a.z - z); if (m > .01) { v.x += a.x - x; v.z += a.z - z; const l = m || 1, nx = (a.x - x) / l, nz = (a.z - z) / l, into = v.vx * nx + v.vz * nz; if (into < 0) { hit = max(hit, -into); v.vx -= nx * into * 1.35; v.vz -= nz * into * 1.35; } } }
    const g = max(under(v.x, v.z, v.y + 1.2), land(v.x - s * 3, v.z - k * 3), land(v.x, v.z)); let shock = hit; if (v.load) { const low = max(under(v.x, v.z, v.y), land(v.x, v.z)) + 2.7 - AIR.heli.hook[1]; if (v.y < low && v.vy < 0) v.vy *= exp(-dt * 3); } // the crate touches down first
    if (v.y < g && v.vy > 0) v.y = g; else if (v.y <= g + .04 && v.vy <= 0) { const fall = -v.vy; v.y = g; if (v.dying) return 99; if (fall > 5.5) shock = max(shock, fall * 1.6); v.vy = 0; if (sp > 9) shock = max(shock, sp * .5); v.land = true; G.fx.dust(b.set(v.x, v.y + .2, v.z), 2.4); G.audio?.play?.('veh_ricochet', { pos: b.clone(), vol: .25, pitch: .6 }); }
    return shock;
  }
  function knock(v, shock) { if (shock < 5.5 || now() < (v.bump ?? 0)) return; v.bump = now() + .5; const n = (shock - 4) * 16; v.hp -= n; v.hurtT = now(); G.director?.shake?.(.4 + shock * .02); G.audio?.play?.('impact_metal', { pos: b.set(v.x, v.y + 1, v.z).clone(), vol: 1, pitch: .7 }); G.fx.sparks?.(b.set(v.x, v.y + 1, v.z), d0.set(0, 1, 0), 14); emit('veh:hurt', { kind: v.kind, amount: n, from: null }); }

  const A = {
    AIR, get threat() { return threat; }, falling, pose, free, start, tank, flies,
    // At the stick. Mouse: where the nose goes. W and S: forward and back. A and D: sideways. Space up, C down. True once it has crashed.
    fly(v, dt, live, I, p) {
      const down = k => live && I.down(k), f = live ? (down('KeyW') || down('ArrowUp') ? 1 : 0) - (down('KeyS') || down('ArrowDown') ? .6 : 0) || clamp(-(I.move?.y ?? 0), -.6, 1) : 0, r = live ? (down('KeyD') || down('ArrowRight') ? 1 : 0) - (down('KeyA') || down('ArrowLeft') ? 1 : 0) || (I.move?.x ?? 0) : 0, u = (down('Space') ? 1 : 0) - (down('KeyC') || down('ControlLeft') ? 1 : 0);
      if (v.hp <= 0 && !v.dying) { v.dying = 6; emit('air:down', { mine: true }); } const shock = move(v, dt, f * (down('ShiftLeft') ? 1 : .8), r, u, live ? p.yaw : v.yaw, true); if (v.dying > 0) { smoke(v, true, dt); if (shock === 99 || (v.dying -= dt) <= 0) return true; } else knock(v, shock);
      if (live && I.pressed('KeyF')) A.hook(v); return false;
    },
    settle(v, dt) { if (v.land && v.spool <= 0) { v.y = under(v.x, v.z, v.y + 1); return false; } if (v.hp <= 0 && !v.dying) v.dying = 6; const s = move(v, dt, 0, 0, v.land ? 0 : v.y - under(v.x, v.z, v.y) > 6 ? -.8 : -.3, v.yaw, !v.land); if (v.dying) { smoke(v, true, dt); return s === 99; } return false; },
    // The crate under the belly, with everything in it.
    under(v) { if (v.load) return null; let best = null, bd = 2.6; for (const e of G.factory.byType('chest')) { const d = hypot(e.cx - v.x, e.cz - v.z), h = v.y - (land(e.cx, e.cz) + .9); if (d < bd && h > .2 && h < 7) { bd = d; best = e; } } return best; },
    hook(v) {
      if (!auth()) { G.net.request('hook', { id: v.id }); return; }
      if (!v.load) { const e = A.under(v); if (!e) { emit('build:deny', { reason: 'Hover low over a crate to pick it up' }); return; } v.load = { inv: { ...e.inv }, n: e.count }; e.inv = {}; e.count = 0; G.factory.remove(e, { refund: false, silent: true }); emit('air:lift', { pos: V().set(v.x, v.y, v.z), n: v.load.n }); return; }
      const h = v.y - under(v.x, v.z, v.y); if (h > 6 && !v.land) { emit('build:deny', { reason: 'Lower it to the ground first' }); return; } const gx = Math.floor(v.x), gz = Math.floor(v.z); let e = null; for (let r = 0; r < 4 && !e; r++) for (let i = -r; i <= r && !e; i++) for (let j = -r; j <= r && !e; j++) if (max(abs(i), abs(j)) === r && G.factory.canPlace('chest', gx + i, gz + j, 0, true).ok) e = G.factory.place('chest', gx + i, gz + j, 0, { free: true });
      if (!e) { emit('build:deny', { reason: 'No room for a crate here' }); return; } e.inv = { ...v.load.inv }; e.count = v.load.n; v.load = null; emit('air:drop', { pos: V().set(e.cx, 0, e.cz) });
    },

    // ---- theirs ----------------------------------------------------------------------------------------------------------------
    // Late, and only once you own something that reaches that high.
    allowed: w => w >= G.cfg.ENEMIES.gunship.from && (G.research.done.has('flak') || G.research.done.has('heron')),
    attach(e) { e.air = true; e.flying = true; if (auth()) e.pos.y = peak(e.pos.x, e.pos.z) + 34; e.F = { st: 'in', t: 0, on: 0, ang: atan2(e.pos.z, e.pos.x), side: rnd() < .5 ? 1 : -1, vx: 0, vy: 0, vz: 0, tp: 0, tr: 0, turn: 0, pod: 7 + rnd() * 4, salvo: 0, lay: 0, tgt: null, men: 0 }; },
    think(e, dt, p) { // a gunship: come in, circle something worth shooting, change your mind, go home in the end
      if (dt <= 0) return; const F = e.F, core = G.world.corePos ?? { x: 0, z: 0 }, W = C.guns.gunship; F.t -= dt; F.on += dt; const home = G.enemies.calmed || F.on > ON_STATION; if (home && F.st !== 'out') { F.st = 'out'; F.t = 40; F.salvo = F.lay = 0; const l = hypot(e.pos.x - core.x, e.pos.z - core.z) || 1; F.ox = (e.pos.x - core.x) / l; F.oz = (e.pos.z - core.z) / l; }
      let gx = e.pos.x, gz = e.pos.z, alt = 27, look = null, top = e.def.speed;
      if (F.st === 'out') { gx = e.pos.x + F.ox * 60; gz = e.pos.z + F.oz * 60; alt = 48; top *= 1.35; if (hypot(e.pos.x - core.x, e.pos.z - core.z) > 260 || F.t < 0) { G.enemies.squads.remove(e); return; } }
      else if (F.men > 0 && F.st !== 'drop' && lz(e, core)) F.st = 'drop';
      if (F.st === 'drop') { gx = F.lx; gz = F.lz; const d = hypot(gx - e.pos.x, gz - e.pos.z), g = land(gx, gz); alt = d < 7 ? 2.4 : 22; if (d < 3 && e.pos.y - g < 4.2) { F.wait = (F.wait ?? 0) + dt; if (F.wait > .7) { unload(e, F.men); F.men = 0; F.st = 'run'; F.t = 0; } } else if (F.on > 45) { F.men = 0; F.st = 'run'; } top = d < 24 ? 9 : top; }
      else if (F.st !== 'out') {
        if (F.t <= 0 || !F.tgt || F.tgt.hp <= 0 || F.tgt.alive === false) { choose(e, p, core); F.t = 9 + rnd() * 5; if (rnd() < .4) F.side = -F.side; }
        const T = F.tgt?.pos ?? (F.tgt ? { x: F.tgt.cx, z: F.tgt.cz } : core); F.ang += dt * .17 * F.side; const R = W.stand; gx = T.x + cos(F.ang) * R; gz = T.z + sin(F.ang) * R; look = T; if (F.st === 'in') { alt = 32; if (hypot(gx - e.pos.x, gz - e.pos.z) < 30) F.st = 'run'; }
      }
      steer(e, F, gx, gz, alt, look, top, dt); arms(e, F, W, p, dt); if (e.hp < e.maxHp * .4) { F.sx = F.sx ?? {}; Object.assign(F.sx, { x: e.pos.x, y: e.pos.y, z: e.pos.z, yaw: e.yaw }); smoke(F.sx, false, dt); }
    },
    // The gun in a camp. It leaves people on foot mostly to the others; what it wants is a machine in the air.
    gun(e, dt) {
      const W = C.guns.aagun; let t = null, bd = W.range; for (const q of G.players.list) { if (!q.alive || !flies(q)) continue; const h = q.pos.y - land(q.pos.x, q.pos.z), d = hypot(q.pos.x - e.pos.x, q.pos.z - e.pos.z); if (h > 3.5 && d < bd) { bd = d; t = q; } }
      if (!t && e.sq?.escort?.alert) { const q = e.tp; if (q?.alive && !q.ride && e.sees && e.td < 44) { t = q; bd = e.td; } } const air = t && flies(t); if (air && !e.sq?.escort?.alert && bd < W.range * .9) G.enemies.squads.alarm(e.sq?.escort ?? e.sq, null);
      if (!t) { e.aimY = wrap(e.aimY + sin(now() * .31 + e.id) * dt * .5); e.aimP += (.5 - e.aimP) * min(1, dt); e.left = 0; e.gunT = max(e.gunT, .5); return; }
      const vx = t.vel?.x ?? 0, vy = air ? t.vel?.y ?? 0 : 0, vz = t.vel?.z ?? 0, y = t.pos.y + (air ? 1.8 : 1.1), dist = hypot(bd, y - e.pos.y), tf = dist / (air ? SHELL : 110), ax = t.pos.x + vx * tf, ay = y + vy * tf, az = t.pos.z + vz * tf, ty = atan2(-(ax - e.pos.x), -(az - e.pos.z)), gp = atan2(ay - e.pos.y - 1.5, hypot(ax - e.pos.x, az - e.pos.z)), err = wrap(ty - e.aimY); e.aimY = wrap(e.aimY + clamp(err, -W.turn * dt, W.turn * dt)); e.aimP += clamp(gp - e.aimP, -W.turn * dt, W.turn * dt);
      e.gunT -= dt; if (abs(err) > .09 || abs(gp - e.aimP) > .12) return; if (e.left <= 0) { if (e.gunT > 0) return; e.left = W.burst; } if (e.gunT > 0) return; e.gunT = W.rate; if (--e.left <= 0) e.gunT = W.rest * (.8 + rnd() * .5); e.side = -(e.side || 1); e.firedAt = now(); G.vehicles.mouth(e.o, 'aagun', b, e.side * .17); d0.set(-sin(e.aimY) * cos(e.aimP), sin(e.aimP), -cos(e.aimY) * cos(e.aimP)); e.o.rock = .006;
      if (air) { const s = 1.1 + dist * .024; A.flak(b.clone(), V().set(ax + (rnd() - .5) * 2 * s, ay + (rnd() - .5) * 1.4 * s, az + (rnd() - .5) * 2 * s), tf, { foe: true, dmg: W.dmg * e.shotDmg / 6 }); } else { d0.x += (rnd() - .5) * .05; d0.y += (rnd() - .5) * .03; d0.z += (rnd() - .5) * .05; G.combat.enemyShot({ pos: b, dir: d0, speed: 110, dmg: e.shotDmg, kind: 'bolt' }); G.fx.muzzle(b, d0, 'enemy_lmg'); G.audio?.play?.('mounted_mg', { pos: b.clone() }); emit('enemy:shot', { enemy: e, kind: 'mg', pos: b.clone() }); }
    },
    // It takes a moment to come down, and you do not want to be under it.
    wreck(e, o) { const F = e.F ?? {}; falling.push({ o, kind: e.type, x: e.pos.x, y: e.pos.y, z: e.pos.z, yaw: e.yaw, vx: e.vel.x, vy: 1.5, vz: e.vel.z, tp: F.tp ?? 0, tr: F.tr ?? 0, ty: e.aimY, gp: -.2, spool: .9, turn: rnd() < .5 ? 1 : -1, r: 0, t: 0, key: 'fall' + e.id }); const p = e.pos.clone().setY(e.pos.y + 2.4); G.fx.explosion(p, 5, 'enemy'); G.fx.debris(p, 14, 0x2a2c2c, 9); G.audio?.play?.('veh_explode', { pos: p, vol: .8 }); emit('air:down', { mine: false, pos: p }); },

    flak(from, at, t, o = {}) { const d = { f: [from.x, from.y, from.z], a: [at.x, at.y, at.z], t, foe: !!o.foe, d: Math.round(o.dmg ?? 0) }; draw(d); if (o.foe) emit('air:flak', d); },
    warm() { warm ??= { it: warmAir(), done: false }; if (!warm.done && warm.it.next().done) warm.done = true; return warm.done; },
    reset() { for (const f of falling) f.o.group.removeFromParent(); falling.length = bursts.length = 0; threat = null; warned = -99; },
    update(dt) {
      const p = P(); for (let i = bursts.length - 1; i >= 0; i--) { const q = bursts[i]; if (now() < q.at) continue; bursts.splice(i, 1); pop(q); }
      if (dt > 0) for (let i = falling.length - 1; i >= 0; i--) {
        const f = falling[i]; f.t += dt; f.r = min(4.4, f.r + dt * 2.6); f.yaw = wrap(f.yaw + f.turn * f.r * dt); f.vy = max(-17, f.vy - 6.5 * dt); f.vx *= exp(-dt * .25); f.vz *= exp(-dt * .25); f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.tr += (.35 * f.turn - f.tr) * min(1, dt); f.tp += (-.24 - f.tp) * min(1, dt); f.spool = max(.3, f.spool - dt * .12); pose(f.o, f.kind, f, dt); smoke(f, true, dt); G.audio?.loop?.(f.key, 'heli_fall', { pos: b.set(f.x, f.y, f.z).clone(), vol: 1 });
        const g = max(under(f.x, f.z, f.y + 2), land(f.x, f.z)) + roof(f.x, f.z); if (f.y <= g + .3 || f.t > 14) { falling.splice(i, 1); f.y = land(f.x, f.z); const q = V().set(f.x, g + 1, f.z); G.combat.explode(q, 6.5, 120, { src: 'enemy', kind: 'boss' }); G.fx.debris(q, 26, 0x2a2c2c, 12); G.audio?.play?.('veh_explode', { pos: q }); G.director?.shake?.(.8, q); G.vehicles.leaveWreck(f); }
      }
      if ((threatT -= dt) < 0) { threatT = .25; threat = null; const v = p.ride; if (v?.kind === 'heli' && !v.land) { let bd = 175; for (const e of G.enemies.list) if (e.type === 'aagun' && !e.dead) { const d = hypot(e.pos.x - v.x, e.pos.z - v.z); if (d < bd) { bd = d; threat = { e, d, near: d < C.guns.aagun.range }; } } if (threat && now() - warned > 25) { warned = now(); emit('air:warn', { d: threat.d }); } } }
    },
  };
  // ---- shells that burst ------------------------------------------------------------------------------------------------------------
  // A tracer now, a black puff and maybe some holes later.
  function draw(d) { a.set(...d.f); const at = V().set(...d.a); c.copy(at).sub(a).normalize(); G.fx.tracer?.(a, at, d.foe ? 'enemy' : 'turret'); G.fx.muzzle?.(a, c, d.foe ? 'enemy_lmg' : 'turret'); G.audio?.play?.('flak_shot', { pos: a.clone() }); bursts.push({ at: now() + d.t, p: at, foe: d.foe, dmg: +d.d || 0 }); }
  function pop(q) {
    G.fx.smoke(q.p, 1.5, .5, 0x15161a); G.fx.light?.(q.p, 0xffb070, 5, 14, .08); if (G.camera.position.distanceTo(q.p) < 160) { G.fx.sparks?.(q.p, d0.set(0, 1, 0), 5); G.audio?.play?.('flak_burst', { pos: q.p.clone() }); }
    if (q.foe) { const p = P(), v = p.ride; if (v?.kind === 'heli' && p.seat === 0 && p.alive) { const d = q.p.distanceTo(b.set(v.x, v.y + 1.8, v.z)); if (d < BURST + 1.5) p.damage(q.dmg * (1 - max(0, d - 1.5) / BURST), q.p.clone(), 'flak'); } } // everybody looks after his own machine
    else if (auth()) for (const e of [...G.enemies.list]) if (e.air && !e.dead) { const d = q.p.distanceTo(b.copy(e.pos).setY(e.pos.y + e.height * .5)); if (d < BURST + 1.5) G.enemies.damage(e, q.dmg * (1 - max(0, d - 1.5) / BURST), { src: 'turret', weapon: 'flak', point: q.p.clone(), dir: e.pos.clone().sub(q.p).normalize() }); }
  }
  G.bus.on('air:flak', d => { if (d.net && Array.isArray(d.f) && Array.isArray(d.a)) draw(d); });
  function smoke(s, bad, dt) { if (dt <= 0 || (s.sm = (s.sm ?? 0) - dt) > 0) return; s.sm = bad ? .05 : .16; const y = s.y + 3.2; G.fx.smoke(b.set(s.x + sin(s.yaw) * 1.5, y, s.z + cos(s.yaw) * 1.5), bad ? 1.5 : .9, bad ? 2.6 : 1.8, bad ? 0x101113 : 0x2a2c2e); if (bad && rnd() < .5) G.fx.sparks?.(b, d0.set(0, 1, 0), 3); }

  // ---- how a gunship flies and shoots ----------------------------------------------------------------------------------------------------
  function steer(e, F, gx, gz, alt, look, top, dt) {
    const dx = gx - e.pos.x, dz = gz - e.pos.z, d = hypot(dx, dz) || 1, sp = min(top, d * .55), ox = F.vx, oz = F.vz, m = min(1, dt * .95); F.vx += (dx / d * sp - F.vx) * m; F.vz += (dz / d * sp - F.vz) * m; if ((F.hT = (F.hT ?? 0) - dt) < 0) { F.hT = .3; F.high = alt > 10 ? max(peak(e.pos.x, e.pos.z, 9), peak(e.pos.x + F.vx * 1.8, e.pos.z + F.vz * 1.8)) : land(e.pos.x, e.pos.z); } // looks two seconds ahead
    const vy = clamp((F.high + alt - e.pos.y) * .8, -7, 9); F.vy += (vy - F.vy) * min(1, dt * 1.8); e.pos.x += F.vx * dt; e.pos.y = max(land(e.pos.x, e.pos.z) + .5, e.pos.y + F.vy * dt); e.pos.z += F.vz * dt; e.vel.set(F.vx, F.vy, F.vz); e.sp = hypot(F.vx, F.vz);
    const l = look ? hypot(look.x - e.pos.x, look.z - e.pos.z) : 1e9, want = l < 95 ? atan2(-(look.x - e.pos.x), -(look.z - e.pos.z)) : e.sp > 2 ? atan2(-F.vx, -F.vz) : e.yaw; F.turn += (clamp(wrap(want - e.yaw) * 2, -1.1, 1.1) - F.turn) * min(1, dt * 3); e.yaw = wrap(e.yaw + F.turn * dt);
    const s = sin(e.yaw), k = cos(e.yaw), ax = (F.vx - ox) / max(dt, .004), az = (F.vz - oz) / max(dt, .004), af = -(ax * s + az * k), ar = ax * k - az * s, sf = -(F.vx * s + F.vz * k), sr = F.vx * k - F.vz * s; F.tp += (clamp(-af * .03 - sf * .009, -.34, .3) - F.tp) * min(1, dt * 3); F.tr += (clamp(ar * .035 + sr * .012, -.42, .42) - F.tr) * min(1, dt * 3);
  }
  function choose(e, p, core) { // you, when you are about. Otherwise what shoots at him first, then what matters
    if (p && p.alive && e.td < 150 && rnd() < (e.mind === 'hunt' ? .7 : .42)) { e.F.tgt = p; return; } let best = null, bs = -1; const L = [...G.factory.entities.values()]; for (let i = 0; i < 40 && L.length; i++) { const t = L[rnd() * L.length | 0], c = t.def.cat; if (t.hp <= 0 || c === 'walls') continue; const s = (t.type === 'flak' ? 3 : c === 'defence' ? 2 : c === 'production' || c === 'power' ? 1.5 : t.type === 'core' ? 1.2 : .5) * (.6 + rnd()) * (1 - min(.6, hypot(t.cx - e.pos.x, t.cz - e.pos.z) / 400)); if (s > bs) { bs = s; best = t; } } e.F.tgt = best ?? G.factory.core;
  }
  function lz(e, core) { const F = e.F; if (F.lx !== undefined) return true; const o = { x: 0, z: 0 }; for (let i = 0; i < 10; i++) { const t = F.ang + (rnd() - .5) * 2.4, r = 30 + rnd() * 24, x = core.x + cos(t) * r, z = core.z + sin(t) * r; if (G.enemies.nav.free(x, z, o) && !G.factory.at(Math.floor(o.x), Math.floor(o.z)) && abs(land(o.x + 3, o.z) - land(o.x - 3, o.z)) < 1.2) { F.lx = o.x; F.lz = o.z; return true; } } F.men = 0; return false; }
  function unload(e, n) { const Q = G.enemies.squads, sq = Q.makeSquad('assault', 'raid'), f = { x: 0, z: 0 }, s = sin(e.yaw), k = cos(e.yaw); for (let i = 0; i < n; i++) { const [x, z] = AIR.gunship.exits[i % 5]; if (G.enemies.nav.free(e.pos.x - s * x + k * z, e.pos.z - k * x - s * z, f)) G.enemies.spawn(['rifleman', 'sapper', 'rifleman', 'heavy', 'runner'][i % 5], f.x, f.z, { squad: sq, rise: false, irregular: false }); } }
  function arms(e, F, W, p, dt) {
    const man = p && p.alive && e.td < W.range && e.sees, T = F.tgt, t = F.st === 'out' || F.st === 'drop' ? null : man && (T === p || F.eye) ? p : T && T !== p && T.cx !== undefined && hypot(T.cx - e.pos.x, T.cz - e.pos.z) < W.range ? T : null;
    const y0 = e.pos.y + 1; let ty = e.yaw, gp = -.12; if (t) { const l0 = t === p ? e.td / W.speed : 0, x = t === p ? p.pos.x + p.vel.x * l0 : t.cx, z = t === p ? p.pos.z + p.vel.z * l0 : t.cz, y = t === p ? p.pos.y + 1.1 : land(t.cx, t.cz) + .9; ty = atan2(-(x - e.pos.x), -(z - e.pos.z)); gp = atan2(y - y0, hypot(x - e.pos.x, z - e.pos.z)); }
    const err = wrap(ty - e.aimY); e.aimY = wrap(e.aimY + clamp(err, -W.turn * dt, W.turn * dt)); e.aimP += clamp(gp - e.aimP, -W.turn * dt, W.turn * dt); const ready = t && abs(err) < .08 && abs(wrap(e.aimY - e.yaw)) < 1.8;
    // rockets: a warning, then a string of them
    if (F.lay) { if (now() >= F.lay) { F.lay = 0; F.salvo = W.rockets; F.next = 0; } }
    else if (F.salvo > 0) { if ((F.next -= dt) <= 0) { F.next = .17; F.salvo--; if (t) { F.podSide = -(F.podSide || 1); const D = AIR.gunship.pods[F.podSide > 0 ? 1 : 0]; e.o.group.updateMatrixWorld(true); e.o.body.localToWorld(b.set(D[0] + .3, D[1], D[2])); const x = (t === p ? p.pos.x + p.vel.x * .3 : t.cx) + (rnd() - .5) * 6.5, z = (t === p ? p.pos.z + p.vel.z * .3 : t.cz) + (rnd() - .5) * 6.5; d0.set(x - b.x, (t === p && p.ride ? p.pos.y : land(x, z)) - b.y, z - b.z).normalize(); G.combat.enemyShot({ pos: b, dir: d0, speed: 58, dmg: e.dmg, kind: 'round', splash: 3.4, bld: W.bld }); G.fx.muzzle(b, d0, 'rocket'); G.audio?.play?.('anvil', { pos: b.clone(), vol: .7, pitch: 1.25 }); e.firedAt = now(); emit('enemy:shot', { enemy: e, kind: 'rockets', pos: b.clone() }); } } return; }
    else if (t && F.st === 'run' && (F.pod -= dt) <= 0 && ready) { F.pod = W.podRest * (.85 + rnd() * .4); F.lay = now() + W.lay; emit('enemy:telegraph', { enemy: e, kind: 'rockets', time: W.lay }); return; }
    e.gunT -= dt; if (!ready || F.lay) { e.left = 0; return; } if (e.left <= 0) { if (e.gunT > 0) return; e.left = W.burst; } if (e.gunT > 0) return; e.gunT = W.rate; if (--e.left <= 0) { e.gunT = W.rest * (.8 + rnd() * .5); F.eye = rnd() < .5; } b.set(e.mz[0], e.mz[1], e.mz[2]); const h = e.aimP + (rnd() - .5) * .034, q = e.aimY + (rnd() - .5) * .044, l = cos(h); d0.set(-sin(q) * l, sin(h), -cos(q) * l); G.combat.enemyShot({ pos: b, dir: d0, speed: W.speed, dmg: e.shotDmg, kind: 'bolt' }); G.fx.muzzle(b, d0, 'enemy_lmg'); G.audio?.play?.('mounted_mg', { pos: b.clone(), vol: .9 }); e.firedAt = now(); emit('enemy:shot', { enemy: e, kind: 'mg', pos: b.clone() });
  }
  return A;
}
