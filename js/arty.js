// Artillery, both ways. Yours: howitzers you build, feed with shells and point from the map. Theirs: guns in the bigger camps
// within reach, which shell your site until somebody finds them and makes them stop.
//
//   G.arty.can(x, z)      {n, m, eta, spread, seen, why}  what an order for that spot would do: guns, shells, seconds
//   G.arty.fire(x, z)     every gun that reaches it and has shells puts SALVO of them there. Safe to call when joined
//   G.arty.gun(ent, s, dt)   from turrets.js: turning, loading, firing
//   G.arty.theirs         [{id, x, z, r, found}]  where their guns are, as well as anybody has worked it out: somewhere within r
//   G.arty.gunsAt(camp)   does this camp keep one?      G.arty.place(camp, squad, free)   squads.js: people are here now, so is the gun
//   G.arty.crew(e, dt)    their gun, thinking           G.arty.kick(e, dt)   and jumping when it fires
//   G.arty.hurt(id)       0..1, how much of a camp nobody is near has been shelled away
//   G.arty.catch(ent, s, dt)   from turrets.js: a shell interceptor, which shoots their shells (and mortar rounds) out of the air
//   G.arty.radar          a tracking radar is running: the siren goes when they fire instead of when the shell is nearly here, the
//                         place it lands is drawn from the start, their gun is on the map after one salvo, and the guns above hit better
//
// Shells are the same on every screen: the host says where each one leaves, where it lands and when, and everybody draws it. Only
// the host decides what it did. A battery is a dot with health until someone is close enough to see it; then it is a real gun.
// Events: arty:catch {i | x, y, z}  arty:order {x, z, ids, by}  arty:shell {...}  arty:warn {x, z, eta, n}  arty:heard {x, z, r}  arty:found {x, z}  arty:down {x, z}
import * as THREE from 'three';
import { HOWITZER, CRAM } from './bigmodels.js';
const { min, max, hypot, atan2, sin, cos, abs, sqrt, round, PI } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => atan2(sin(a), cos(a)), r1 = v => round(v * 10) / 10;

export function createArty(G) {
  const A = G.cfg.ARTY, S = G.state, V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), rnd = () => G.rng(), emit = (n, d) => G.bus.emit(n, d), auth = () => G.auth !== false, core = () => G.world.corePos ?? { x: 0, z: 0 };
  let jobs = new Map(), sky = [], queue = [], bats = new Map(), harm = new Map(), shadow = null, slow = 0, uid = 0, marks = [], radarOn = false, radarT = 0;
  const howitzers = () => G.factory.byType('howitzer') ?? [], range = () => howDef().range * (G.mods.artyRange ?? 1), howDef = () => G.cfg.BUILDINGS.howitzer, ground = (x, z) => G.world.groundAt?.(x, z) ?? G.world.heightAt(x, z);
  const time = d => clamp(d / 62, 3.2, 8.5); // seconds in the air
  const radar = () => { if (G.time.now > radarT || radarT > G.time.now + 2) { radarT = G.time.now + .5; radarOn = (G.factory.byType('cbradar') ?? []).some(e => e.hp > 0 && (e.sat ?? 1) > .4); } return radarOn; };

  // ---- yours -----------------------------------------------------------------------------------------------------------------------
  // Shells land close together when somebody can see where they fall: a player near by, a radio tower, a recon sweep.
  const seen = (x, z) => G.players.list.some(p => p.alive && hypot(p.pos.x - x, p.pos.z - z) < A.eyes) || (G.enemies.revealing ?? 0) > 0 || !!G.radio?.nodes?.some(n => hypot(n.x - x, n.z - z) < 90);
  const reach = (e, x, z) => { const d = hypot(e.cx - x, e.cz - z); return d < range() && d > howDef().minRange; };
  function can(x, z) {
    const all = howitzers(), near = all.filter(e => reach(e, x, z)), L = near.filter(e => e.ammo > 0), eye = seen(x, z), spread = (eye ? A.spread[0] : A.spread[1]) * (G.mods.artySpread ?? 1);
    const why = !all.length ? 'You have no howitzer' : !near.length ? all.every(e => hypot(e.cx - x, e.cz - z) <= howDef().minRange) ? 'Too close for a howitzer' : 'Out of range' : !L.length ? 'Your howitzers have no shells' : '';
    return { n: L.length, m: L.reduce((s, e) => s + min(A.salvo, e.ammo), 0), eta: L.length ? min(...L.map(e => time(hypot(e.cx - x, e.cz - z)))) + 1 : 0, spread, seen: eye, why };
  }
  function fire(x, z, by = G.players.localId ?? 1) {
    const q = can(x, z); if (q.why) { if (by === (G.players.localId ?? 1)) emit('build:deny', { reason: q.why }); return false; } if (!auth()) { G.net.request('arty', { x: r1(x), z: r1(z) }); return true; }
    emit('arty:order', { x: r1(x), z: r1(z), by, ids: howitzers().filter(e => reach(e, x, z) && e.ammo > 0).map(e => e.id) }); return true;
  }
  G.bus.on('arty:order', ({ x, z, by, ids }) => { for (const id of ids) jobs.set(id, { x, z, by, left: A.salvo }); marks = marks.filter(m => hypot(m.x - x, m.z - z) > 4); marks.push({ x, z, t: G.time.now, by }); if (marks.length > 6) marks.shift(); });
  const lay = d => clamp(1.02 - d / range() * .34, .6, 1.05); // the further, the flatter

  function gun(ent, s, dt) {
    s.cool -= dt; const j = jobs.get(ent.id), rate = ent.def.turn * dt; if (!j || ent.ammo <= 0) { if (j) jobs.delete(ent.id); ent.pitch += clamp(.32 - ent.pitch, -rate * .5, rate * .5); ent.targetId = null; return; }
    const dx = j.x - ent.cx, dz = j.z - ent.cz, d = hypot(dx, dz), off = wrap(atan2(-dx, -dz) - ent.yaw), up = lay(d) - ent.pitch; ent.yaw = wrap(ent.yaw + clamp(off, -rate, rate)); ent.pitch += clamp(up, -rate * .7, rate * .7); if (abs(off) > .02 || abs(up) > .03 || s.cool > 0 || !auth()) return;
    s.cool = 1 / (ent.def.rof * (G.mods.artyRof ?? 1)); const k = (seen(j.x, j.z) ? A.spread[0] : A.spread[1]) * (G.mods.artySpread ?? 1), t = rnd() * 6.283, r = sqrt(rnd()) * k, T = time(d), l = HOWITZER.len, h = cos(ent.pitch) * l;
    launch({ x0: ent.cx - sin(ent.yaw) * h, y0: HOWITZER.y + sin(ent.pitch) * l, z0: ent.cz - cos(ent.yaw) * h, x: j.x + cos(t) * r, z: j.z + sin(t) * r, T, mine: 1, by: j.by, ent: ent.id }); if (--j.left <= 0) jobs.delete(ent.id);
  }

  // ---- shells ----------------------------------------------------------------------------------------------------------------------
  function launch(o) { const e = { i: ++uid }; for (const k in o) e[k] = typeof o[k] === 'number' ? round(o[k] * 100) / 100 : o[k]; const { ent, ...rest } = e; if (ent) rest.g = ent; emit('arty:shell', rest); }
  G.bus.on('arty:shell', o => {
    const y = ground(o.x, o.z), d = hypot(o.x - o.x0, o.z - o.z0), s = { ...o, id: 'arty' + o.i, y, t: 0, h: min(230, d * .42 + 12), p: V().set(o.x0, o.y0, o.z0), v: V(), whistled: false }; sky.push(s); if (!o.mine && radar()) mark(s, o.T); const dist = hypot(G.camera.position.x - o.x0, G.camera.position.z - o.z0), dir = a.set(o.x - o.x0, d * 1.1, o.z - o.z0).normalize();
    if (o.mine) { const j = !auth() && jobs.get(o.g); if (j && --j.left <= 0) jobs.delete(o.g); const e = G.factory.entities.get(o.g), v = e && G.turrets.view(e); if (e) { e.ammo = max(0, e.ammo - 1); if (v) v.recoil = 1; } } else { const e = o.e && G.enemies.byId?.(o.e); if (e) e.kick = 1; }
    if (dist < 320) { G.fx.muzzle?.(s.p, dir, 'cannon'); for (let i = 0; i < 4; i++) G.fx.smoke?.(b.copy(s.p).addScaledVector(dir, i * 1.1), 1.7, 2.6, 0x9a958c); if (o.mine) G.fx.dust?.(b.set(o.x0, ground(o.x0, o.z0) + .2, o.z0), 3); G.director?.shake?.(clamp(1 - dist / 40, 0, .5), s.p); }
    if (dist < 420) G.audio?.play?.('howitzer', { pos: s.p }); else { const cam = G.camera.position, l = dist || 1; G.audio?.play?.('arty_far', { pos: b.set(cam.x + (o.x0 - cam.x) / l * 70, cam.y, cam.z + (o.z0 - cam.z) / l * 70) }); }
  });
  const mark = (s, left) => { s.ring = true; if (hypot(G.camera.position.x - s.x, G.camera.position.z - s.z) < 190) G.fx.incoming?.(c.set(s.x, s.y, s.z), s.mine ? A.splash * .8 : A.theirs.splash, left, s.mine ? 0 : 1); };
  function fly(dt) {
    const cam = G.camera.position, me = G.player; for (let i = sky.length - 1; i >= 0; i--) {
      const s = sky[i]; s.t += dt; const k = min(1, s.t / s.T), q = 1 - k, y0 = s.p.y; b.copy(s.p); s.p.set(s.x0 + (s.x - s.x0) * k, s.y0 * q + s.y * k + 4 * s.h * k * q, s.z0 + (s.z - s.z0) * k); if (dt > 0) s.v.copy(s.p).sub(b).divideScalar(dt);
      const left = s.T - s.t, show = (s.t < 1.6 || left < 1.5) && cam.distanceTo(s.p) < 420; G.fx.trail?.(s.id, show && k < 1 ? s.p : null, 'shell', s.v);
      if (!s.whistled && left < 1.75) { s.whistled = true; if (hypot(cam.x - s.x, cam.z - s.z) < 170) G.audio?.play?.('arty_in', { pos: c.set(s.x, s.y + 8, s.z) }); if (!s.ring) mark(s, left); }
      if (k < 1) continue; G.fx.trail?.(s.id, null); sky.splice(i, 1); land(s, me);
    }
  }
  function land(s, me) {
    const R = s.mine ? A.splash : A.theirs.splash, p = c.set(s.x, s.y + .4, s.z).clone(); G.combat.explode(p, R, s.mine ? howDef().dmg : A.theirs.dmg, { src: s.mine ? 'turret' : 'enemy', kind: 'arty', by: s.by, bld: 1 });
    if (s.mine && me.alive) { const d = hypot(me.pos.x - s.x, me.pos.z - s.z); if (d < R) me.damage(95 * (1 - d / R * .8), p, 'blast'); } if (!s.mine || !auth()) return; // your own shells do not know you
    for (const q of bats.values()) if (!q.e && q.hp > 0) { const d = hypot(q.x - s.x, q.z - s.z); if (d < 19) { q.hp -= 420 * (1 - d / 24); if (q.hp <= 0) down(q); } }
    for (const q of G.world.campsNear?.(s.x, s.z, 50, []) ?? []) { const Q = G.enemies.squads, d = hypot(q.x - s.x, q.z - s.z); if (q.cleared || Q.cleared.has(q.id) || d > (q.r ?? 12) + 9) continue; const live = Q.camps.get(q.id); if (live) Q.alarm(live); else harm.set(q.id, { k: min(A.most, (harm.get(q.id)?.k ?? 0) + A.each), at: S.time }); }
    G.command.blast?.(s.x, s.z, R);
  }

  // ---- shooting them down ------------------------------------------------------------------------------------------------------------
  // One gun looks after one shell at a time: swing round, half a second of fire, and more often than not that is the end of it.
  const over = (e, x, z, r) => hypot(e.cx - x, e.cz - z) < r, claimed = (q, s) => q.gun && q.gun !== s && G.time.now < q.gunT;
  function threat(ent, s) {
    const D = ent.def; let best = null, bt = 1e9; for (const q of sky) if (!q.mine && !claimed(q, s) && !(q.tried?.has(ent.id))) { const left = q.T - q.t; if (left < D.window && left > .25 && over(ent, q.x, q.z, D.range) && left < bt) { bt = left; best = q; } }
    if (!best) for (const q of G.combat.projectiles) if (q.type === 'enemy' && q.kind === 'shell' && q.target && !claimed(q, s) && !(q.tried?.has(ent.id)) && over(ent, q.target.x, q.target.z, D.range * .75) && q.life - 2 < D.window && q.life - 2 > .2 && q.life < bt) { bt = q.life; best = q; } return best;
  }
  const gone = q => q.p ? !sky.includes(q) : !G.combat.projectiles.includes(q), at = q => q.p ?? q.pos, speed = q => q.v ?? q.vel;
  function catcher(ent, s, dt) {
    s.heat = max(0, (s.heat ?? 0) - dt * .5); const on = (ent.sat ?? 1) > .3 && ent.ammo > 0; if (s.shell && (gone(s.shell) || !on)) { s.shell = null; s.burn = 0; } if (on && !s.shell) { s.shell = threat(ent, s); s.burn = 0; s.need = .42 + rnd() * .22; }
    const q = s.shell, rate = ent.def.turn * dt; ent.targetId = q ? -1 : null; if (!q) { s.idle += dt; const y = s.home + sin(s.idle * .35 + ent.id) * 1.1; ent.yaw = wrap(ent.yaw + clamp(wrap(y - ent.yaw), -dt * .5, dt * .5)); ent.pitch += clamp((on ? .7 : .05) - ent.pitch, -dt, dt); s.spinV *= exp(-dt * 3); return; }
    q.gun = s; q.gunT = G.time.now + .4; a.set(ent.cx, CRAM.y, ent.cz); b.copy(at(q)); const far = b.distanceTo(a); b.addScaledVector(speed(q), min(.16, far / 900)); c.copy(b).sub(a); const ty = atan2(-c.x, -c.z), tp = atan2(c.y, hypot(c.x, c.z)), off = wrap(ty - ent.yaw); ent.yaw = wrap(ent.yaw + clamp(off, -rate, rate)); ent.pitch += clamp(tp - ent.pitch, -rate, rate);
    if (abs(off) > .09 || abs(tp - ent.pitch) > .09 || far > ent.def.reachUp) return; s.burn += dt; s.heat = 1; s.spinV = 60; s.recoil = 1; s.eat = (s.eat ?? 0) + ent.def.rof * dt; const n = s.eat | 0; s.eat -= n; ent.ammo = max(0, ent.ammo - n);
    const l = CRAM.len, h = cos(ent.pitch) * l; a.set(ent.cx - sin(ent.yaw) * h, CRAM.y + sin(ent.pitch) * l, ent.cz - cos(ent.yaw) * h); const cam = G.camera.position.distanceTo(a); G.audio?.loop?.('cram' + ent.id, 'cram_loop', { pos: V().copy(a), vol: 1 });
    if (cam < 420) { s.beads = min(3, (s.beads ?? 0) + dt * 60); for (; s.beads >= 1; s.beads--) { const w = .012 + far * .00006; c.copy(b).sub(a); const m = c.length(); c.normalize(); c.x += (rnd() - .5) * w * 2; c.y += (rnd() - .5) * w * 2; c.z += (rnd() - .5) * w * 2; c.multiplyScalar(m + 18 + rnd() * 50).add(a); G.fx.stream?.(a, c); } s.flash = (s.flash ?? 0) - dt; if (s.flash < 0) { s.flash = .05; G.fx.muzzle?.(a, c.copy(b).sub(a).normalize(), 'turret'); } }
    if (s.burn < s.need || !auth()) return; (q.tried ??= new Set()).add(ent.id); s.shell = null; s.burn = 0; if (rnd() < (radar() ? ent.def.hit[1] : ent.def.hit[0])) { const p = at(q); emit('arty:catch', { i: q.p ? q.i : 0, x: r1(p.x), y: r1(p.y), z: r1(p.z), g: ent.id }); }
  }
  const exp = Math.exp;
  G.bus.on('arty:catch', ({ i, x, y, z }) => { // gone in a puff, high up
    if (i) { const k = sky.findIndex(q => q.i === i); if (k >= 0) { G.fx.trail?.(sky[k].id, null); sky.splice(k, 1); } } else { const L = G.combat.projectiles; let k = -1, bd = 12; L.forEach((q, n) => { if (q.type === 'enemy' && q.kind === 'shell') { const d = hypot(q.pos.x - x, q.pos.y - y, q.pos.z - z); if (d < bd) { bd = d; k = n; } } }); if (k >= 0) { G.fx.trail?.(L[k].id, null); L.splice(k, 1); } }
    b.set(x, y, z); if (G.camera.position.distanceTo(b) < 420) { G.fx.explosion(b, 3.2, 'grenade'); G.audio?.play?.('flak_burst', { pos: V().copy(b), vol: 1.3 }); }
  });

  // ---- theirs ----------------------------------------------------------------------------------------------------------------------
  // Not before you own the means to answer: once you have howitzers, or late enough that you could have had them long ago.
  const allowed = () => (S.wave | 0) >= A.theirs.from && G.research.done.has('howitzer') || (S.wave | 0) >= A.theirs.late;
  const gunsAt = q => { if (q.town) return 0; const l = round(q.level ?? 1), h = [...String(q.id)].reduce((n, k) => (n * 33 + k.charCodeAt(0)) >>> 0, 11) % 100; return l >= 4 || l >= 3 && h < 65 ? 1 : 0; };
  function survey() { // which camps have a gun just now: the nearest few that would keep one and can reach you
    const K = core(), T = A.theirs, Q = G.enemies.squads; for (const [id, q] of bats) { const camp = G.world.posts(q.x, q.z, 6).find(p => p.id === id); if (!camp?.camp || Q.cleared.has(id)) { if (q.hp > 0 && q.n) emit('arty:down', { x: q.x, z: q.z, how: 'camp' }); bats.delete(id); } else if (q.hp <= 0 && S.time > q.back) { bats.delete(id); } }
    if (!allowed() || G.finale?.on || G.palace?.active || [...bats.values()].filter(q => q.hp > 0).length >= T.most) return;
    const L = G.world.posts(K.x, K.z, T.range).filter(q => q.camp && !Q.cleared.has(q.id) && !bats.has(q.id) && gunsAt(q) && hypot(q.x - K.x, q.z - K.z) > 120).sort((p, q) => hypot(p.x - K.x, p.z - K.z) - hypot(q.x - K.x, q.z - K.z)); const q = L[0]; if (!q || Q.camps.has(q.id)) return;
    bats.set(q.id, { id: q.id, x: q.x, z: q.z, hp: T.hp, n: 0, next: S.time + T.first[0] + rnd() * T.first[1], back: 0, r: 0, ex: 0, ez: 0, tgt: null, e: null });
  }
  function choose(q) { // something worth a shell, as a rule at home. They walk the next ones closer to it
    const K = core(), W = G.cfg.ARTY.theirs.wants; let best = null, bs = 0; for (const t in W) for (const e of G.factory.byType(t) ?? []) { const d = hypot(e.cx - q.x, e.cz - q.z); if (d > A.theirs.range + 90 || d < 60) continue; const s = W[t] * (hypot(e.cx - K.x, e.cz - K.z) < 120 ? 1 : .5) * (.25 + rnd()); if (s > bs) { bs = s; best = e; } } return best;
  }
  function mission(q) {
    const T = A.theirs; if (!q.tgt || q.shot >= T.spread.length || !G.factory.entities.has(q.tgt)) { q.tgt = choose(q)?.id ?? null; q.shot = 0; } const e = G.factory.entities.get(q.tgt); if (!e) { q.next = S.time + 40; return; }
    const n = T.shells + ((S.wave | 0) >= 24 ? 1 : 0), k = T.spread[q.shot++], x0 = q.e ? q.e.mz[0] || q.x : q.x, z0 = q.e ? q.e.mz[2] || q.z : q.z, y0 = q.e ? q.e.mz[1] || 3 : ground(q.x, q.z) + 2.5, d = hypot(e.cx - x0, e.cz - z0), fly = max(5, time(d)); q.ax = e.cx; q.az = e.cz;
    for (let i = 0; i < n; i++) { const t = rnd() * 6.283, r = sqrt(rnd()) * k; queue.push({ at: G.time.now + 1.6 + i * T.gap, o: { x0, y0, z0, x: e.cx + cos(t) * r, z: e.cz + sin(t) * r, T: fly, mine: 0, e: q.e?.id ?? 0 }, q }); }
    q.next = S.time + (T.every[0] + rnd() * T.every[1]) * (G.waves.hard?.gap ?? 1); { const w = { x: r1(e.cx), z: r1(e.cz), n, type: e.type }; if (radar()) emit('arty:warn', { ...w, eta: round(fly + 1.6) }); else queue.push({ at: G.time.now + fly - 1, warn: { ...w, eta: 3 }, q }); } hear(q);
  }
  // Every salvo tells you a little more about where it came from. A listening post does it in half the time.
  function hear(q) { q.n++; const L = A.theirs.sure, i = min(L.length - 1, q.n - 1 + (G.research.done.has('listening') ? 1 : 0)), r = L[i]; if (q.known) return; if (r > 0 && !radar()) { const t = rnd() * 6.283, m = rnd() * r * .75; q.ex = q.x + cos(t) * m; q.ez = q.z + sin(t) * m; q.r = r; emit('arty:heard', { x: r1(q.ex), z: r1(q.ez), r, first: q.n === 1 }); } else find(q); }
  function find(q) { if (q.known) return; q.known = true; q.r = 0; q.ex = q.x; q.ez = q.z; emit('arty:found', { x: r1(q.x), z: r1(q.z) }); }
  G.bus.on('arty:found', ({ x, z }) => G.world.survey?.(60, x, z));
  function down(q) { q.hp = 0; q.back = S.time + A.theirs.back; q.e = null; emit('arty:down', { x: r1(q.x), z: r1(q.z), how: 'gun' }); }
  function place(q, sq, free) { // the garrison is here, so is the gun, turned the way it shoots
    const B = bats.get(q.id); if (!B || B.hp <= 0) return null; const K = core(), y = atan2(-(K.x - q.x), -(K.z - q.z)), o = { x: 0, z: 0 }; for (let i = 0; i < 18; i++) { const t = i * 2.4, r = (q.r ?? 12) * (.3 + i * .05); if (!free(q.x + cos(t) * r, q.z + sin(t) * r, o)) continue; const e = G.enemies.spawn('fieldgun', o.x, o.z, { rise: false, squad: sq(), yaw: y, irregular: false }); if (!e) return null; e.hp = e.maxHp * B.hp / A.theirs.hp; B.e = e; e.bat = B; e.aimP = .5; find(B); return e; } return null;
  }
  G.bus.on('enemy:kill', ({ enemy: e }) => { if (auth() && e?.type === 'fieldgun' && e.bat) down(e.bat); });
  function crew(e, dt) { e.vel.set(0, 0, 0); e.sp = 0; const q = e.bat; if (q && q.e !== e && q.hp > 0) q.e = e; if (q) q.hp = max(1, A.theirs.hp * e.hp / e.maxHp); const K = core(), y = atan2(-((q?.ax ?? K.x) - e.pos.x), -((q?.az ?? K.z) - e.pos.z)); e.yaw = wrap(e.yaw + clamp(wrap(y - e.yaw), -dt * .18, dt * .18)); e.aimY = e.yaw; e.aimP += clamp(.62 - e.aimP, -dt * .3, dt * .3); }
  function kick(e, dt) { if (e.kick > 0) e.kick = max(0, e.kick - dt * (e.kick > .8 ? 2.4 : 1.1)); const g = e.o?.gun; if (g) g.position.x = e.o.data.gun.at[0] - (e.kick ?? 0) * .55; }

  function answer() { // with a fire direction centre the howitzers look after a battery that has been found by themselves
    if (!(G.mods.artyAuto > 0) || jobs.size) return; for (const q of bats.values()) if (q.known && q.hp > 0 && S.time > (q.answered ?? 0) && !can(q.x, q.z).why) { q.answered = S.time + 25; fire(q.x, q.z); return; }
  }

  const M = {
    can, fire, gun, catch: catcher, get radar() { return radar(); }, gunsAt, place, crew, kick, land, get flying() { return sky; }, get marks() { return marks.filter(m => G.time.now - m.t < 30); }, get jobs() { return jobs; }, get batteries() { return bats; }, get range() { return range(); }, get any() { return howitzers().length > 0; }, mission: id => mission(bats.get(id)), survey,
    get theirs() { return shadow ?? [...bats.values()].filter(q => (q.n || q.known) && q.hp > 0).map(q => ({ id: q.id, x: q.ex, z: q.ez, r: q.r, found: !!q.known })); },
    hurt: id => { const h = harm.get(id); return h ? h.k * clamp(1 - (S.time - h.at) / A.heal, 0, 1) : 0; },
    pack: () => { const L = M.theirs; return L.length ? L.map(q => [q.id, round(q.x), round(q.z), q.r, q.found ? 1 : 0]) : 0; }, sync(d) { shadow = Array.isArray(d) ? d.map(q => ({ id: q[0], x: +q[1] || 0, z: +q[2] || 0, r: +q[3] || 0, found: !!q[4] })) : []; },
    serialize: () => ({ b: [...bats.values()].map(q => ({ id: q.id, x: r1(q.x), z: r1(q.z), hp: round(q.hp), n: q.n, next: round(q.next - S.time), back: round(q.back - S.time), r: q.r, ex: r1(q.ex), ez: r1(q.ez), known: q.known ? 1 : 0 })), h: [...harm].map(([id, h]) => [id, h.k, round(S.time - h.at)]) }),
    load(d) { bats = new Map((d?.b ?? []).map(q => [q.id, { ...q, known: !!q.known, next: S.time + q.next, back: S.time + q.back, tgt: null, e: null }])); harm = new Map((d?.h ?? []).map(q => [q[0], { k: q[1], at: S.time - q[2] }])); },
    reset() { for (const s of sky) G.fx.trail?.(s.id, null); jobs = new Map(); sky = []; queue = []; bats = new Map(); harm = new Map(); shadow = null; slow = radarT = 0; marks = []; },
    update(dt) {
      if (dt <= 0) return; fly(dt); if (!auth()) return; shadow = null; for (let i = queue.length - 1; i >= 0; i--) if (G.time.now >= queue[i].at) { const s = queue.splice(i, 1)[0]; if (s.warn) emit('arty:warn', s.warn); else if (s.q.hp > 0) { if (s.q.e) { s.o.x0 = s.q.e.mz[0]; s.o.y0 = s.q.e.mz[1]; s.o.z0 = s.q.e.mz[2]; s.o.e = s.q.e.id; } launch(s.o); } }
      if (S.mode !== 'play' || (slow -= dt) > 0) return; slow = 1; survey(); answer(); for (const q of bats.values()) { if (q.hp <= 0) continue; if (q.e?.dead || q.e && !G.enemies.byId?.(q.e.id)) q.e = null; if (!q.known && G.players.list.some(p => p.alive && hypot(p.pos.x - q.x, p.pos.z - q.z) < 75)) find(q); if (S.time > q.next && allowed() && !G.finale?.on) mission(q); }
    },
  };
  return M;
}
