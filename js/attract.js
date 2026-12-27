// The base behind the menu: a real factory on this seed's real ore, a gun line on the side with the best ground, a squad
// of raiders trying it from behind old barricades, and four contractors at work. Nothing is faked except luck: damage
// heals, losses are replaced and the coal never runs out.
//   start()  build it (one frame)      stop()  take every trace of it away      update(dt)  keep it going
//   shots    camera moves for the director, worked out for this seed (see attractshots.js), or null for its defaults
import * as THREE from 'three';
import { createPlanner } from './blueprints.js';
import { createShotFinder, sunDir } from './attractshots.js';

const MAX_FOES = 9;

export function createAttract(G) {
  const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), E = G.cfg.ENEMIES, RUSH = E.runner ? 'runner' : 'skitter', RIFLE = E.rifleman ? 'rifleman' : 'shrike', TOUGH = E.runner ? 2.2 : 9; // so a firefight lasts longer than a second
  let on = false, P = null, D = null, shots = null, mine = new Set(), lost = [], cast = [], tFoe = 0, tCare = 0, clock = 0, squad = 0, cut = '', off = [], home = 0;

  // ---- the base ------------------------------------------------------------------------------------------------------------
  function build() {
    const near0 = (p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z), all = [...(G.world.patches ?? [])].sort(near0), by = item => all.find(p => p.item === item && Math.hypot(p.x, p.z) < 44), sun = sunDir(G);
    const front = P.chooseFront(sun); if (front) { D = P.defence(front.r, front.dist, front.half, b => b > 1 && b < 8); D.half = front.half; const u = G.cfg.DIRS[front.r]; home = Math.atan2(-u[0], -u[1]); barricades(); }
    const lines = [['iron_ore', 'furnace', 'iron_plate'], ['copper_ore', 'furnace', 'copper_plate'], ['coal', 'generator', null]].map(([ore, machine, plate]) => {
      const p = by(ore), w = p && P.works(p, 4, machine, 3, { out: !!plate }); for (const e of (plate && w?.bank?.ends) || []) { P.fills.push([e.lane, plate, .7]); if (!P.toCore(e, plate)) P.cap(e.lane); } return w;
    });
    let n = 0; const recipes = ['gear', 'circuit']; for (let k = 1; k < 4 && n < 2; k++) { const face = ((D?.r ?? 3) + [0, 1, 3, 2][k]) & 3; for (const o of [0, -2, 1]) if (P.shop(face, o, 'assembler', recipes[n])) { n++; break; } }
    const S = createShotFinder(G), list = lowShots(S, lines, all); dress(list); P.wireUp(); G.factory.flush?.(); P.dropDark(); list.push(...highShots(S, lines)); P.prime();
    const order = ['work', 'iron', 'walk', 'wide', 'fight']; shots = list.filter(Boolean).sort((p, q) => order.indexOf(p.tag) - order.indexOf(q.tag)); if (!shots.length) shots = null;
    const c = G.factory.core; if (c) { c.show = true; for (const item of ['iron_plate', 'copper_plate', 'gear', 'wire', 'coal', 'rounds']) { c.inv[item] = 4000; c.count += 4000; } } // for the picture, the core takes and gives
    for (const e of P.ents) { mine.add(e); if (e.type === 'turret') { e.ammo = 180; e.yaw = home; } if (e.type === 'generator' && e.inv) { e.inv.coal = 6; e.count = 6; } e.born = -99; }
  }
  const middle = list => { let x = 0, z = 0; for (const e of list) { x += e.cx / list.length; z += e.cz / list.length; } return [x, z]; };
  // Low cameras first: they need ground kept clear for them, a belt to look along and somebody at work.
  function lowShots(S, lines, patches) {
    const core = [.5, 3.4, .5], out = [], away = D ? G.cfg.DIRS[D.r] : [0, 0];
    const one = S.sweep({ centre: core, subject: core, radii: [18, 21, 24], y: 2.2, y2: 2.6, turn: .4, dolly: 3, nx: .42, nx2: .38, ny: .02, light: -.6, bias: (az, R, A, B) => -5 * Math.max(0, (Math.cos(az) * away[0] + Math.sin(az) * away[1])) });
    if (one) {
      for (let i = 0; i <= 8; i++) { const k = i / 8, x = one.A[0] + (one.B[0] - one.A[0]) * k, z = one.A[2] + (one.B[2] - one.A[2]) * k; for (let s = 0; s < 8; s++) P.reserve(x + (core[0] - x) / 20 * s, z + (core[2] - z) / 20 * s, 1.5 + s * .22); }
      const spot = (d, nx, k = .5) => { const A = one.A.map((v, i) => v + (one.B[i] - v) * k), look = S.aim(A, core, .4), t = Math.atan2(look[2] - A[2], look[0] - A[0]) + Math.atan(nx * .68); return [A[0] + Math.cos(t) * d, A[2] + Math.sin(t) * d]; };
      haul(patches, spot(6.5, -.7, .15), spot(8.5, .75, .6)); one.job = spot(10.5, .42); out.push(S.shot('work', 11, one)); crewSpots.work = one.job;
    }
    const bankOf = lines.find(w => w?.bank?.machines.length && w.bank.machines[0].type === 'furnace')?.bank;
    if (bankOf) {
      const [x, z] = middle(bankOf.machines), sub = [x, 1.6, z], walk = S.sweep({ centre: sub, subject: sub, radii: [11, 13, 15.5], y: 1.2, y2: 1.5, turn: .32, dolly: 1, nx: .3, nx2: .34, ny: -.12, light: 1, reach: 14, air: 1.6 });
      if (walk) { const go = (d, nx, k) => { const A = walk.A.map((v, i) => v + (walk.B[i] - v) * k), look = [walk.LA, walk.LB][k > .5 ? 1 : 0], t = Math.atan2(look[2] - A[2], look[0] - A[0]) + Math.atan(nx * .68); return [A[0] + Math.cos(t) * d, A[2] + Math.sin(t) * d]; }; for (let i = 0; i <= 6; i++) { const k = i / 6; P.reserve(walk.A[0] + (walk.B[0] - walk.A[0]) * k, walk.A[2] + (walk.B[2] - walk.A[2]) * k, 2); const q = go(3 + i, .4, k); P.reserve(q[0], q[1], 1.2); } crewSpots.walk = [go(5.2, .42, 0), go(9, .3, .4)]; out.push(S.shot('walk', 9, walk)); }
    }
    return out;
  }
  const crewSpots = { work: null, walk: null };
  function highShots(S, lines) {
    const out = [], core = [.5, 3, .5], iron = lines.find(w => w?.bank), away = D ? G.cfg.DIRS[D.r] : [0, 0];
    if (iron) { const m = middle([...iron.mine.drills, ...iron.bank.machines]), sub = [m[0] * .62 + .2, 1.5, m[1] * .62 + .2], dir = Math.atan2(m[1], m[0]); out.push(S.shot('iron', 11, S.sweep({ centre: sub, subject: sub, radii: [19, 23], y: 8.5, y2: 7, turn: .42, dolly: 3, nx: .38, ny: -.05, light: -.4, reach: 20, bias: az => 4 * Math.cos(az - dir) }))); }
    out.push(S.shot('wide', 12, S.sweep({ centre: core, subject: core, radii: [44, 40, 36], y: 21, y2: 25, turn: .32, dolly: 2, nx: .34, ny: .12, reach: 40, steps: 20, light: -.3, bias: az => 5 * (Math.cos(az) * away[0] + Math.sin(az) * away[1]) })));
    if (D) { // over a contractor's shoulder, through the gap in the wall
      const p = (x, y, n) => [D.f.cell(0, 0)[0] + .5 + away[0] * x + G.cfg.DIRS[(D.r + 1) & 3][0] * n, y, D.f.cell(0, 0)[1] + .5 + away[1] * x + G.cfg.DIRS[(D.r + 1) & 3][1] * n], k = D.dist, A = p(k + 1, 1.95, 2.1), B = p(k + 2.6, 1.7, 2.55); if (S.clear(A, .5) && S.clear(B, .5)) out.push(S.shot('fight', 10, { A, B, LA: p(k + 21.5, 1.4, 2.1), LB: p(k + 21.5, 1.5, 2.9) }));
    }
    return out;
  }
  // A second line of drills whose conveyor crosses in front of the first camera on its way to the core.
  function haul(patches, p, q) {
    for (const patch of [...patches.filter(w => w.item === 'iron_ore').reverse(), ...patches].filter(w => Math.hypot(w.x, w.z) < 46)) {
      const m = P.mine(patch, 3, 2); if (!m) continue; let from = m.end, any = false; const cells = [m.line, m.drills];
      for (const [x, z] of [p, q].map(w => w.map(Math.floor)).sort((v, w) => Math.hypot(v[0] - from.x, v[1] - from.z) - Math.hypot(w[0] - from.x, w[1] - from.z))) { if (!P.free(x, z, false)) continue; const leg = P.route(from, (i, j) => i === x && j === z, x, z, patch.item, 5000); if (leg?.length) { const e = leg.at(-1); from = { x: e.gx, z: e.gz, rot: e.rot }; any = true; } }
      if (!P.toCore(from, patch.item)) { const e = G.factory.at?.(from.x, from.z); if (e) P.cap([e]); } return any && cells;
    }
  }
  // Old cover out in the open for whoever comes at the wall.
  function barricades() { for (const [x, n, w] of [[15, -9, 3], [17, -2, 2], [15, 5, 3], [19, 9, 3], [20, 2, 2]]) for (let i = 0; i < w; i++) D.f.put('wall', D.dist + x, n + i, 0); }
  // Small things a crew leaves around: lamps, crates, a locker by the guns.
  function dress() {
    if (crewSpots.work) { const [x, z] = crewSpots.work.map(Math.floor); for (let i = 0; i < 3; i++) near(x - 1 + i, z, 2, (q, w) => P.put('chest', q, w)); }
    for (let i = 0; i < 4; i++) { const t = i * 1.57 + .6; near(Math.round(Math.cos(t) * 8), Math.round(Math.sin(t) * 8), 4, (q, w) => P.put('lamp', q, w)); } if (D) { const [x, z] = D.f.cell(D.dist - 3, -5); near(x, z, 4, (q, w) => P.put('locker', q, w)); }
  }
  function near(x, z, r, fn) { for (let k = 0; k <= r; k++) for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) if (Math.max(Math.abs(i), Math.abs(j)) === k && !P.ore(x + i, z + j)) { const e = fn(x + i, z + j); if (e) return e; } return null; }

  // ---- the crew ------------------------------------------------------------------------------------------------------------
  const solid = (x, z) => { const e = G.factory.at?.(Math.floor(x), Math.floor(z)); return !!(e && e.def.solid) || e?.type === 'pole' || e?.type === 'lamp' || e?.type === 'inserter' || !!G.world.isBlocked?.(x, z); };
  const clearSpot = (x, z, out) => { for (let k = 0; k < 8; k++) for (let i = 0; i < 12; i++) { const t = i / 12 * 6.283, q = x + Math.cos(t) * k * .7, w = z + Math.sin(t) * k * .7; if (!solid(q, w) && !solid(q + .5, w) && !solid(q - .5, w) && !solid(q, w + .5) && !solid(q, w - .5)) return out.set(q, G.world.heightAt(q, w), w); } return null; };
  function actor(name, color, at, o) {
    const p = { id: -100 - cast.length, name, color, pos: at, vel: V(), yaw: home, pitch: 0, hp: 100, maxHp: 100, alive: true, st: { grounded: true }, weapon: 'kestrel', adsT: 0, shotAt: -9, eye: out => out.copy(p.pos).setY(p.pos.y + (p.st.crouch ? 1.05 : 1.6)), t: G.rng() * 2, burst: 0, rounds: 30, down: 0, ...o };
    cast.push(p); G.avatars?.addActor?.(p); return p;
  }
  const turn = (p, yaw, k, dt) => { let d = (yaw - p.yaw) % 6.2832; if (d > Math.PI) d -= 6.2832; if (d < -Math.PI) d += 6.2832; p.yaw += d * Math.min(1, k * dt); return Math.abs(d); };
  const face = (p, x, z) => Math.atan2(p.pos.x - x, p.pos.z - z);
  // Fires short aimed bursts at whoever is closest, and drops into a crouch to reload.
  function gunner(p, dt) {
    if (p.down > 0) { p.down -= dt; p.st.crouch = true; p.st.ads = false; p.adsT *= 1 - Math.min(1, dt * 8); p.reloading = p.down > .4; if (p.down <= 0) { p.rounds = 24 + G.rng() * 12 | 0; p.st.crouch = p.reloading = false; } return; }
    const foe = G.enemies.nearest?.(p.pos, 46, e => !e.dead); p.t -= dt; p.st.ads = !!foe; p.adsT += ((foe ? 1 : 0) - p.adsT) * Math.min(1, dt * 6);
    if (!foe) { turn(p, home + Math.sin(clock * .3 + p.id) * .5, 2, dt); p.pitch *= 1 - Math.min(1, dt * 3); p.burst = 0; return; }
    p.eye(a); b.copy(foe.pos); b.y += foe.height * .62; const away = turn(p, face(p, b.x, b.z), 7, dt); p.pitch += (Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)) - p.pitch) * Math.min(1, dt * 8);
    if (away > .12 || p.t > 0) return;
    if (p.rounds <= 0) { p.down = 2.1; return; } if (p.burst <= 0) { p.burst = 3 + (G.rng() * 4 | 0); p.t = .4 + G.rng() * .8; return; } p.burst--; p.rounds--; p.t = p.burst ? .085 : .6 + G.rng() * .8;
    const miss = G.rng() < .6; if (miss) { b.x += (G.rng() - .5) * 1.8; b.y += (G.rng() - .4) * 1.2; b.z += (G.rng() - .5) * 1.8; } G.avatars?.fire?.(p, b, p.weapon);
    if (!miss) { c.copy(b).sub(a).normalize(); G.fx.impact?.(b, c.clone().negate(), 'enemy'); G.enemies.damage(foe, 12, { src: 'turret', weapon: p.weapon, point: b, dir: c }); }
  }
  // Stands at a job with the build tool, throwing sparks now and then.
  function builder(p, dt) {
    p.building = true; p.t -= dt; turn(p, face(p, p.job.x, p.job.z) + Math.sin(clock * .7) * .12, 4, dt); p.pitch = -.22 + Math.sin(clock * .9) * .08; p.st.crouch = Math.sin(clock * .21) > .25;
    if (p.t <= 0) { p.t = G.rng() < .75 ? .09 : 1.1 + G.rng() * 1.6; a.copy(p.job); a.y += G.rng() * .5; c.copy(p.pos).setY(p.pos.y + 1.2).sub(a).normalize(); G.fx.sparks?.(a, c, 5); if (G.rng() < .4) G.fx.light?.(a, 0xbfe6ff, 5, 5, .12); }
  }
  // Walks out and back, stopping to look at things.
  function walker(p, dt) {
    if (p.t > 0) { p.t -= dt; p.vel.set(0, 0, 0); turn(p, p.gaze + Math.sin(clock * .8) * .25, 2.5, dt); return; }
    const w = p.path[p.i], dx = w[0] - p.pos.x, dz = w[1] - p.pos.z, l = Math.hypot(dx, dz), v = 1.8 * dt;
    if (l < .25) { p.i = (p.i + 1) % p.path.length; if (w[2]) { p.t = w[2]; p.gaze = p.yaw + (G.rng() - .5) * 1.2; } return; }
    turn(p, Math.atan2(-dx, -dz), 6, dt); p.pos.x += dx / l * Math.min(v, l); p.pos.z += dz / l * Math.min(v, l); p.pos.y = G.world.heightAt(p.pos.x, p.pos.z);
  }
  // Walkable route on the grid, 8-way, so nobody strolls through a furnace.
  function path(from, to) {
    const R = 52, W = R * 2, prev = new Int32Array(W * W).fill(-1), id = (x, z) => (x + R) * W + z + R, s = id(Math.floor(from.x), Math.floor(from.z)), e = id(Math.floor(to.x), Math.floor(to.z)), q = [s]; if (!(prev[e] < 0) || !(prev[s] < 0)) return []; prev[s] = s;
    const ok = (x, z) => x > -R && x < R - 1 && z > -R && z < R - 1 && !solid(x + .5, z + .5);
    for (let h = 0; h < q.length && prev[e] < 0; h++) { const x = (q[h] / W | 0) - R, z = q[h] % W - R; for (const [i, j] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const k = id(x + i, z + j); if (!ok(x + i, z + j) || prev[k] >= 0 || (i && j && (!ok(x + i, z) || !ok(x, z + j)))) continue; prev[k] = q[h]; q.push(k); } }
    if (prev[e] < 0) return []; const out = []; for (let k = e; k !== s; k = prev[k]) out.push([(k / W | 0) - R + .5, k % W - R + .5]); return out.reverse();
  }
  function crew() {
    if (D) for (const [name, color, n] of [['Mara', '#3fa7e0', 4], ['Okafor', '#e8590c', -7]]) { const [x, z] = D.f.cell(D.dist + 5, n), at = clearSpot(x + .5, z + .5, V()); if (at) actor(name, color, at, { act: gunner }); }
    if (crewSpots.work) { const [x, z] = crewSpots.work, crate = near(Math.floor(x), Math.floor(z), 3, (i, j) => { const e = G.factory.at?.(i, j); return e?.type === 'chest' ? e : null; }), at = clearSpot(x, z, V()); if (at) actor('Lin', '#8fcf4f', at, { act: builder, job: crate ? V().set(crate.cx, .5, crate.cz) : at.clone().add(b.set(1, .5, 0)) }); }
    if (crewSpots.walk) { const [p, q] = crewSpots.walk, s = clearSpot(p[0], p[1], V()), e = clearSpot(q[0], q[1], V()); if (s && e) { const there = path(s, e), back = path(e, s); if (there.length > 2 && back.length > 2) { there.at(-1)[2] = 5; back.at(-1)[2] = 2; actor('Sol', '#e0b23f', s.clone(), { act: walker, path: [...there, ...back], start: s, i: 0, gaze: 0, t: .4 }); } } }
  }
  // On a camera cut, put people where the new shot wants them; nobody sees the jump.
  function stage() {
    const tag = shots?.[G.director.shot?.().i]?.tag ?? ''; if (tag === cut) return; cut = tag;
    if (tag === 'walk') for (const p of cast) if (p.act === walker) { p.i = 0; p.t = .4; p.pos.copy(p.start); const q = p.path[Math.min(2, p.path.length - 1)]; p.yaw = p.gaze = Math.atan2(p.pos.x - q[0], p.pos.z - q[1]); }
    if (tag === 'fight' && G.auth) { G.enemies.clear?.(); foe(RIFLE, 17, 5); foe(RIFLE, 21, 9); foe(RUSH, 24, 3); foe(RUSH, 26, 7); tFoe = 1.5; for (const p of cast) if (p.act === gunner) { p.down = 0; p.rounds = 30; p.st.crouch = p.reloading = false; } }
  }

  // ---- the raid that never quite makes it --------------------------------------------------------------------------------------
  function trickle(dt) {
    if (!G.auth || !D) return; const L = G.enemies.list ?? []; if ((tFoe -= dt) > 0 || L.length >= MAX_FOES) return; tFoe = 2 + G.rng() * 2.5;
    const n = 1 + (G.rng() * 3 | 0), side = cut === 'fight' ? 3 + G.rng() * 8 : (G.rng() - .4) * 22; squad++; for (let i = 0; i < n; i++) foe((squad + i) % 3 ? RIFLE : RUSH, 24 + i * 1.7, side + (i % 2 ? 2.5 : -1.5) * i);
  }
  function foe(type, ahead, side) { // as far out as the ground allows
    for (let k = ahead; k > 12; k -= 2) { const [x, z] = D.f.cell(D.dist + Math.round(k), Math.round(side)); if (G.world.isBlocked?.(x + .5, z + .5) || Math.abs(G.world.heightAt(x + .5, z + .5)) > 2.5 || G.factory.at?.(x, z)) continue; const e = G.enemies.spawn(type, x + .5, z + .5, {}); if (e) e.hp = e.maxHp = e.maxHp * TOUGH; return e; }
  }
  function care() { // once a second: heal, reload, refuel, rebuild, and keep the score at nothing
    const F = G.factory; for (const e of mine) { if (e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * .3); if (e.type === 'turret' && e.ammo < 100) e.ammo = 180; else if (e.type === 'generator' && e.inv && (e.inv.coal ?? 0) < 2) { e.count += 4; e.inv.coal = (e.inv.coal ?? 0) + 4; } }
    if (F.core && F.core.hp < F.core.maxHp) F.core.hp = F.core.maxHp;
    for (let i = lost.length - 1; i >= 0; i--) { const q = lost[i]; if (q.at > clock) continue; const e = F.place(q.type, q.gx, q.gz, q.rot, { free: true, silent: true, recipe: q.recipe }); if (e) mine.add(e); lost.splice(i, 1); }
    for (const e of [...(G.enemies.list ?? [])]) if (Math.hypot(e.pos.x, e.pos.z) < 13 && !e.dead) G.enemies.damage(e, 1e5, { src: 'turret', weapon: 'turret' }); // nobody gets near the core on our watch
    if (G.state.score || G.streaks?.score) { G.streaks.reset?.(); Object.assign(G.state, { score: 0, streakScore: 0, kills: 0, rank: 1 }); }
  }

  return {
    get on() { return on; }, get plan() { return P; }, get cast() { return cast; }, get shots() { return on ? shots : null; }, get front() { return D; },
    start() {
      if (on) return; on = true; cut = ''; clock = squad = 0; tFoe = 0; tCare = 1; shots = null; crewSpots.work = crewSpots.walk = null; if (G.player) G.player.alive = false; // nobody home, so raiders go for the base
      off.push(G.bus.on('ent:die', ({ ent }) => { if (mine.delete(ent)) lost.push({ type: ent.type, gx: ent.gx, gz: ent.gz, rot: ent.rot, recipe: ent.recipe, at: clock + 2.5 }); }));
      try { P = createPlanner(G); build(); crew(); } catch (e) { console.error('[attract]', e); if (P) for (const q of P.ents) mine.add(q); }
    },
    stop() {
      if (!on) return; on = false; for (const f of off) f(); off = [];
      const F = G.factory; for (const e of mine) if (F.dropEnt) F.dropEnt(e.id, true); else F.remove?.(e, { refund: false, silent: true }); // dropEnt: never talks to the host
      for (const p of cast) G.avatars?.removeActor?.(p); G.enemies?.clear?.(); G.fx?.reset?.(); mine = new Set(); lost = []; cast = []; P = D = shots = null; if (G.player) G.player.alive = true;
    },
    update(dt) {
      if (!on || G.state.mode !== 'menu' || !P) return; clock += dt; stage(); if (G.player?.alive) G.player.alive = false;
      for (const p of cast) p.act(p, dt); trickle(dt); if ((tCare -= dt) <= 0) { tCare = 1; care(); }
    },
  };
}
