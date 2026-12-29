// Hostiles: spawning, moving, taking damage, dying, and being replicated. squads.js decides what they do,
// soldierrig.js poses them, enemymodels.js draws them, nav.js knows the ground.
//
// On the authoritative machine every soldier runs his role's brain over shared steering. On a joined client the
// same bodies are puppets fed by applyPack(). Both go through the same pose code, and every warning (scope glint,
// mortar rings, sweep marks) is drawn from replicated state, so what a client sees coming is what the host decided.
import * as THREE from 'three';
import { createNav } from './nav.js';
import { createModels, TYPES, VOLUMES, ACTS as A, BOSS as B, DREDGE, mat4 } from './enemymodels.js';
import { createRig } from './soldierrig.js';
import { createSquads, drill, FRAG_SPLASH } from './squads.js';
import { createPeople } from './peoplerender.js';
import { createUpstairs } from './upstairs.js';

const V = () => new THREE.Vector3(), clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), PI = Math.PI;
const PACK = 10, LAG = .12, CHARGE = 7; // numbers per body in a network pack, seconds clients render behind, type index of a charge
const MASS = { runner: 1, rifleman: 1, sapper: 1.2, marksman: 1, grenadier: 1.1, heavy: 1.8, dredge: 400, gunship: 90, aagun: 900, fieldgun: 900, technical: 40, armcar: 80, apc: 120, tank: 300 };

export function createEnemies(G) {
  const C = G.cfg, list = [], ids = new Map(), nav = createNav(G), M = createModels(G); let who = null; M.ground = nav.height; // who: the man whose feet the rig is asking about. He may be upstairs
  const rig0 = createRig(G, { height: (x, z) => who?.up ? G.world.groundAt(x, z, who.pos.y + .2) : nav.height(x, z) }), rig = Object.create(rig0, Object.fromEntries(['pose', 'plant', 'ragdoll', 'limp', 'newRig'].filter(k => rig0[k]).map(k => [k, { value: (e, ...a) => { who = e; const r = rig0[k](e, ...a); who = null; return r; } }])));
  const people = createPeople(G);
  // Nobody takes the field before his body is here: until then spawn() declines, waves wait and camps stay empty. A failed
  // download is tried again for as long as it takes. (Without a page there is nothing to draw and nothing to wait for.)
  let ready = typeof document === 'undefined';
  const loaded = ready ? Promise.resolve(true) : (async () => {
    for (let n = 0; !ready; n++) try { const m = await import('./people.js'); await m.loadPeople(G, people.register); if (!people.all.length) throw new Error('no looks'); await upload((await m.open?.())?.uniforms); ready = true; } catch (e) { if (n === 0) console.warn('[people] not here yet, trying again:', String(e?.message ?? e)); await new Promise(r => setTimeout(r, Math.min(15, 1 << n) * 1000)); }
    for (const e of list) if (e.soldier && !e.outfit) { people.dress(e); rig.newRig(e, M.kinds[e.type]); rig.pose(e, 0); } return true; // a joined client may have met some already
  })();
  async function upload(u) { if (G.renderer?.initTexture) for (const k in u ?? {}) if (u[k]?.value?.isTexture) { G.renderer.initTexture(u[k].value); await new Promise(r => setTimeout(r)); } } // big textures travel now, one at a time, not when the first man appears
  const corpses = [], dying = [], v1 = V(), v2 = V(), v3 = V(), out = { x: 0, z: 0, ent: null, ok: false, vault: false }, frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere(), near = [];
  let uid = 0, revealT = 0, revealK = 0, rushing = false, clock = 0, ms = 0;
  const now = () => G.time.now, rnd = () => G.rng(), auth = () => G.auth !== false, hunting = () => G.state.mode === 'play' || G.state.mode === 'paused';
  const emit = (n, d) => G.bus.emit(n, d), fx = (k, ...a) => G.fx?.[k]?.(...a), shake = (a, p) => G.director?.shake?.(a, p);
  const bite = (ent, n) => G.factory.damage(ent, ent.type === 'core' ? n * .5 : n, 'enemy'); // the core is braced: hand work on it goes at half speed
  const state = (e, st, len) => { e.st = st; e.sT = 0; e.sD = Math.max(.01, len); e.stK = 0; e.done = false; }, over = e => e.sT >= e.sD;
  const Q = createSquads({ G, C, nav, list, now, rnd, emit, fx, state, over, shake, bite, rig, spawn: (...a) => spawn(...a), remove: e => { e.dead = true; drop(e); }, ready: () => ready, perch: (...a) => U.perch(...a) }), U = createUpstairs({ G, nav, list, now, rnd, state, over, Q, rig, A, spawn: (...a) => spawn(...a) });
  nav.walkers = (f, add) => { const w = G.state.phase === 'assault' || G.state.timer < 25; if (f.key === 'core' || f.key === 'site' || f.key === 'any') { if (w) for (const g of G.world.gates ?? []) add(g.x, g.z); for (const e of list) if (!e.post && !e.mount && !e.vehicle) add(e.pos.x, e.pos.z); } else for (const e of list) if (!e.mount && e.tp?.id === f.pid) add(e.pos.x, e.pos.z); };

  // ---- birth and death ------------------------------------------------------------------------
  function make(type, id, elite, hpMul = 1) {
    const def = C.ENEMIES[type], w = Math.max(0, G.orders?.threat ?? G.state.wave | 0), grade = C.DIFFS[G.state.diff] ?? C.DIFFS.regular, vehicle = !!def.vehicle, hp = def.hp * (vehicle ? 1 + (C.WAVES.hp(w) - 1) * .5 : C.WAVES.hp(w)) * grade.hp * (elite ? 1.6 : 1) * hpMul, soldier = !vehicle && !def.boss;
    return {
      id, type, ti: TYPES.indexOf(type), def, soldier, vehicle, pos: V(), vel: V(), yaw: 0, hp, maxHp: hp, radius: def.radius, height: def.height, flying: false, dead: false, elite: !!elite, look: (id * .6180339887) % 1, irregular: false,
      dmg: def.dmg * C.WAVES.dmg(w) * grade.dmg * (elite ? 1.15 : 1), shotDmg: (def.shot ?? 5) * C.WAVES.dmg(w) * grade.dmg, born: now(), seed: rnd(), speed: def.speed * (.94 + rnd() * .12), body: soldier ? def.radius - .04 : vehicle ? def.radius * .8 : 2.4,
      // mind
      sq: null, mount: null, post: null, mind: def.targets === 'player' ? 'hunt' : 'raid', tp: null, te: null, td: 1e9, sees: false, seesT: false, seeAt: 1e9, lostAt: -99, clear: false, contact: 0, lx: 0, lz: 0, thinkT: rnd() * .2, pickT: 0, notice: 0, alertT: 0,
      job: 'go', jobT: 0, cv: null, cvT: 0, lookT: 0, fired: 0, fired0: 0, flank: 0, side: rnd() < .5 ? 1 : -1, sideT: rnd(), kneel: false, mag: def.mag ?? 0, cd: .4 + rnd() * .6, cd2: 2 + rnd() * 3, cd3: 4 + rnd() * 6, fs: 0, ft: 0, fl: 1, shots: 0, shotT: 0, expo: 0, supp: 0, hurtAt: -9, anger: 0, stg: 0, stgCd: 0, scope: 0, tube: false, chg: null, hitEnt: null, fxT: 0,
      tx: 0, ty: 1, tz: 0, nx: 0, nz: 0, navT: 0, gok: false, gx: 0, gz: 0, be: null, route: null, ri: 0, rx: 1e9, rz: 1e9, rT: 0, wx: 0, wz: 0, px: 0, pz: 0, stuck: 0, nudge: 0, nudgeS: 1, touch: null, free: false,
      // body, read by the rig
      crouch: 0, lean: 0, sprint: false, calm: 0, aim: 0, aimY: 0, aimP: 0, open: 0, st: 0, sT: 0, sD: 1, stK: 0, done: false, rec: 0, flash: 0, rise: 0, groundY: 0, vis: true, late: 0, skip: id % 3, rag: null, ragP: null,
      // Dredge only
      phaseN: 0, rage: 0, slew: 0, boom: -.1, spin: 0, roll: 0, turnV: 0, lastYaw: 0, sag: 0, sta: null, vented: false, hitP: null,
    };
  }
  // One soldier into this frame's draw lists: a skinned body and what he carries. lod 0 | 1 | 2.
  const held = new Float32Array(48), NONE = new Float32Array(48); let cold = Object.values(M.kinds).filter(k => k.type.startsWith('gun.'));
  function draw(e, lod, fade = 0) {
    if (!e.outfit) return; people.put(e, lod, e.flash, Math.max(0, fade - 1)); held.set(e.P.subarray(256, 304)); for (let i = 0; i < 3; i++) { held[i * 16 + 12] = 0; held[i * 16 + 13] = 1; held[i * 16 + 15] = fade; } M.put(M.kinds['gun.' + e.type], held, lod > 0);
  }
  function join(e) {
    if (e.soldier) { people.dress(e); rig.newRig(e, M.kinds[e.type]); rig.pose(e, 0); } else if (e.vehicle) G.vehicles.attach(e); else { e.k = M.kinds.dredge; e.P = new Float32Array(e.k.stride); e.mz = new Float32Array(3); e.sta = new Float32Array(9); e.lastYaw = e.yaw; M.poseDredge(e, 0); }
    list.push(e); ids.set(e.id, e); emit('enemy:spawn', { enemy: e }); return e;
  }
  function spawn(type, x, z, { elite = false, hpMul = 1, rise = true, yaw, id, squad, mind, mount, irregular } = {}) {
    if (!C.ENEMIES[type] || (!auth() && id === undefined) || !ready || list.length >= 90) return null;
    const e = make(type, id ?? ++uid, elite, hpMul), w = G.world.corePos ?? v1.set(0, 0, 0); e.pos.set(x, nav.height(x, z), z); e.yaw = e.aimY = yaw ?? Math.atan2(-(w.x - x), -(w.z - z)); if (mount) e.mount = mount;
    e.sq = squad ?? Q.makeSquad('solo', e.mind); e.sq.members.push(e); e.irregular = irregular ?? (squad?.kind === 'crew' ? false : rnd() >= (hunting() ? C.WAVES.trained?.(G.orders?.threat ?? G.state.wave | 0) ?? 0 : .4)); if (mind) e.mind = mind; else if (squad?.mind && squad.mind !== 'guard' && e.def.targets === 'player') e.mind = squad.mind; if (!hunting()) e.mind = 'raid'; if (rushing && !squad?.home && !squad?.apart) e.mind = 'core';
    join(e); if (e.def.boss) { if (rise) { state(e, B.RISE, 3); shake(.7, e.pos); } for (let i = 0; i < 3; i++) { const g = spawn('rifleman', x, z, { rise: false, squad: e.crew ??= Q.makeSquad('crew', 'hunt'), mount: { host: e, i } }); if (g) { g.mag = 40; g.def = { ...g.def, burst: 9, burstGap: 1.8 }; } } }
    return e;
  }
  function drop(e) { if (e.vehicle && e.o) G.vehicles.detach(e); const i = list.indexOf(e); if (i >= 0) list.splice(i, 1); ids.delete(e.id); }
  function die(e, o) {
    if (e.dead) return; e.dead = true; e.hp = 0; e.killedBy = o.by; if (e.vehicle) G.vehicles.wreck(e); drop(e); const pos = e.pos.clone(); pos.y += e.height * .5;
    if (e.soldier) {
      let d = o.dir; if (!d) { const p = G.players?.byId?.(o.by); d = p ? v1.copy(e.pos).sub(p.pos).setY(0).normalize() : v1.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)); }
      const k = o.explosive ? 6.5 : o.weapon === 'melee' ? 4 : o.weapon === 'brute' || o.weapon === 'longbow' ? 4.6 : o.weak ? 1.6 : 2.3, up = o.explosive ? 3.6 : .3; if (!e.rag || e.st === A.GETUP) rig.limp(e, d.x * k + (rnd() - .5) * .8, up + Math.max(0, d.y) * k, d.z * k + (rnd() - .5) * .8, (rnd() - .5) * 3);
      if (corpses.length >= 22) corpses.shift(); corpses.push({ e, t: 0 }); if (!o.explosive) fx('dust', v2.copy(e.pos), .4);
    } else if (!e.vehicle) { e.end = { t: 0, len: 4, next: 0 }; e.st = B.STAGGER; e.stK = .4; e.vel.multiplyScalar(.1); dying.push(e); if (auth()) for (const g of e.crew?.members.slice() ?? []) if (!g.dead) die(g, { src: o.src, by: o.by, explosive: true, weapon: o.weapon, dir: v3.set(rnd() - .5, 1, rnd() - .5).clone() }); }
    emit('enemy:kill', { enemy: e, src: o.src ?? 'player', weapon: o.weapon, weak: !!o.weak, pos: o.pos ?? pos, by: o.by, explosive: !!o.explosive });
    if (auth() && e.def.scrap) emit('pickup', { item: 'scrap', n: e.def.scrap * (e.elite ? 2 : 1), pos }); if (auth() && (e.def.boss || e.def.intel || e.elite && rnd() < C.INTEL.veteran) && o.weapon !== 'timeout') emit('pickup', { item: 'intel', n: Math.round((e.def.boss ? C.INTEL.boss : e.def.intel ?? 1) * (G.mods.intel ?? 1)), pos }); if (auth() && rnd() < .4) { const m = e.sq?.members.find(q => q !== e && !q.dead); if (m) Q.bark(m, 'down'); }
  }
  const lodAt = d2 => d2 < 420 ? 0 : d2 < 2000 ? 1 : 2; // 20 m, 45 m
  function fallen(dt) {
    for (let i = corpses.length - 1; i >= 0; i--) { const c = corpses[i], e = c.e; c.t += dt; if (c.t > 9.2) { corpses.splice(i, 1); continue; } if (dt > 0) rig.ragdoll(e, dt); e.flash *= Math.exp(-dt * 12); const f = c.t > 8 ? 1 + (c.t - 8) / 1.2 : 0; for (let k = 0; k < e.k.n; k++) { e.P[k * 16 + 12] = e.flash; e.P[k * 16 + 15] = f; } const p = e.rag.p, dx = p[0] - G.camera.position.x, dz = p[2] - G.camera.position.z; draw(e, lodAt(dx * dx + dz * dz), f); }
    for (let i = dying.length - 1; i >= 0; i--) { // the Dredge goes down slowly and loudly
      const e = dying[i], d = e.end; d.t += dt; e.sag = Math.min(1, d.t / d.len); e.open = 1; if (e.wreck) { if (d.t > 26) { dying.splice(i, 1); continue; } for (let k = 0; k < e.k.n; k++) { const o = k * 16; e.P[o + 12] = 0; e.P[o + 13] = Math.max(0, .5 - (d.t - d.len) * .3) * (Math.sin(d.t * 40) > 0 ? 1 : .3); e.P[o + 15] = d.t > 24 ? 1 + (d.t - 24) / 2 : .9; } M.put(e.k, e.P); if ((d.next -= dt) < 0) { d.next = .35; const s = (rnd() * 8 | 0) * 16; v1.set(e.P[s + 3], e.P[s + 7], e.P[s + 11]); fx('smoke', v1, 2.6, 3, 0x18191b); } continue; }
      e.flash = Math.max(e.flash, rnd() < dt * 6 ? .2 : 0); e.flash *= Math.exp(-dt * 14); e.vel.multiplyScalar(Math.exp(-dt * 4)); M.poseDredge(e, dt); M.put(e.k, e.P); if ((d.next -= dt) < 0) { d.next = .22; const s = (rnd() * e.k.n | 0) * 16, p = V().set(e.P[s + 3], e.P[s + 7], e.P[s + 11]); fx('explosion', p, 2 + rnd() * 2, 'building'); shake(.35, p); emit('explosion', { pos: p, radius: 3, kind: 'building' }); }
      if (d.t >= d.len) { e.wreck = true; const p = e.pos.clone().setY(e.pos.y + 3); fx('explosion', p, 9, 'boss'); fx('debris', p, 40, 0x24282d, 11); shake(1, p); emit('explosion', { pos: p, radius: 12, kind: 'boss' }); }
    }
  }

  // ---- taking damage ----------------------------------------------------------------------------
  const soak = (e, o) => { let a = e.def.armor ?? 0; if (!a || o.weak) return 1; if (o.explosive) a *= .5; return 1 - a; };
  function react(e, dealt, o) { // flinch toward the way the round was going
    e.flash = Math.min(.5, .16 + dealt / e.maxHp * .4); const a = e.a, d = o.dir; if (!a || !d) return; const k = clamp(dealt / 55, .25, 1.6) / Math.sqrt(MASS[e.type]), s = Math.sin(e.yaw), c = Math.cos(e.yaw), f = -(d.x * s + d.z * c), r = d.x * c - d.z * s; a.vP += -f * k * 5.5 * (o.weak ? 1.5 : 1); a.vR += -r * k * 5.5; a.vY += (rnd() - .5) * k * 7; if (o.weapon === 'melee' || o.weapon === 'brute') { e.vel.x += d.x * 2.4; e.vel.z += d.z * 2.4; }
  }
  function damage(e, amount, o = {}) {
    if (!e || e.dead || !(amount > 0)) return 0; const src = o.src ?? 'player', by = o.by ?? (src === 'player' ? G.players?.localId ?? 1 : undefined); if (!auth() && src !== 'player') return 0;
    if (e.isCharge) { emit('enemy:hit', { enemy: e, amount, weak: false, src, point: o.point, killed: true, by, weapon: o.weapon }); if (auth()) Q.defuse(e, by); else G.net?.hit?.(e.id, amount, o); return amount; }
    if (e.vehicle && o.explosive && o.dir) o = { ...o, weak: -(o.dir.x * Math.sin(e.yaw) + o.dir.z * Math.cos(e.yaw)) > .5 }; const k = e.vehicle ? G.vehicles.soak(e.type, o) : soak(e, o), dealt = amount * k, armored = k < .6; if (dealt <= 0) { if (o.point) { fx('sparks', o.point, o.dir ? v1.copy(o.dir).negate() : v1.set(0, 1, 0), 5); G.audio?.play?.('veh_ricochet', { pos: o.point, vol: .7 }); } if (auth()) { e.hurtAt = now(); emit('enemy:hit', { enemy: e, amount: 0, weak: false, src, point: o.point, killed: false, by, weapon: o.weapon, armored: true }); } return 0; } react(e, dealt, o); if (e.soldier) { if (o.point) fx('dust', o.point, .16); } else if (armored && o.point && rnd() < .6) fx('sparks', o.point, o.dir ? v1.copy(o.dir).negate() : v1.set(0, 1, 0), 4);
    if (!auth()) { const killed = e.hp > 0 && e.hp - dealt <= 0; e.hp = Math.max(e.maxHp * .001, e.hp - dealt); emit('enemy:hit', { enemy: e, amount: dealt, weak: !!o.weak, src, point: o.point, killed, by, weapon: o.weapon, armored, explosive: o.explosive }); G.net?.hit?.(e.id, amount, o); return dealt; }
    e.hp -= dealt; const quiet = now() - e.hurtAt; e.hurtAt = now(); const killed = e.hp <= 0; if (e.sq?.home && !(o.quiet && killed && !Q.missed(e))) Q.alarm(e.sq, killed ? null : e);
    if (src === 'player') { e.anger += dealt; const p = G.players.byId?.(by); if (p?.alive && !killed) { e.contact = now(); e.lx = p.pos.x; e.lz = p.pos.z; if (!e.sees) e.lostAt = now(); if (e.tp !== p && e.mind !== 'core') { e.tp = p; e.td = e.pos.distanceTo(p.pos); } } }
    emit('enemy:hit', { enemy: e, amount: dealt, weak: !!o.weak, src, point: o.point, killed, by, weapon: o.weapon, armored, explosive: o.explosive });
    if (killed) { die(e, { ...o, src, by }); return dealt; }
    if (e.vehicle) return dealt; if (!e.soldier) { if (o.weak) e.stg += dealt / e.maxHp; if (e.stg > .055 && e.stgCd < now() && e.st !== B.STAGGER && e.st !== B.RISE) { e.stg = 0; e.stgCd = now() + 18; state(e, B.STAGGER, 3.4); emit('enemy:stagger', { enemy: e, time: 3.4 }); } const ph = e.hp < e.maxHp * .33 ? 2 : e.hp < e.maxHp * .66 ? 1 : 0; if (ph > e.phaseN) { e.phaseN = e.rage = ph; e.cd2 = 1; e.cd3 = 3.5; tell(e, 'rage', 1); } return dealt; }
    if (e.mount || e.st === A.DOWN || e.st === A.GETUP) return dealt;
    if (o.explosive && dealt > e.maxHp * .28 && e.type !== 'heavy') { const d = o.dir ?? v1.set(0, 1, 0); rig.limp(e, d.x * 4.6, 2.8, d.z * 4.6, (rnd() - .5) * 2); e.vel.set(0, 0, 0); e.fs = 0; e.tube = false; e.job = 'open'; e.cv = null; state(e, A.DOWN, 1.35 + rnd() * .5); }
    else if ((dealt > e.maxHp * .42 || (o.explosive && dealt > 30)) && e.stgCd < now()) { e.stgCd = now() + 2.4; e.fs = 0; if (e.tube) e.tube = false; if (o.dir) { e.vel.x += o.dir.x * 1.6; e.vel.z += o.dir.z * 1.6; } state(e, A.STAGGER, .55); emit('enemy:stagger', { enemy: e, time: .55 }); }
    else if (quiet > 1.2 && e.fs === 1 && rnd() < .5) e.fs = 0; // a hit spoils the shot he was lining up
    e.supp = Math.min(1, e.supp + .3); return dealt;
  }
  const tell = (e, kind, time, pos) => emit('enemy:telegraph', { enemy: e, kind, time, pos });
  // Rounds cracking past keep heads down; gunfire wakes camps.
  const listen = (x, y, z, dx, dy, dz, far = 60) => { if (!auth()) return; for (const e of list) { if (!e.soldier) continue; const ex = e.pos.x - x, ey = e.pos.y + 1.2 - y, ez = e.pos.z - z, t = ex * dx + ey * dy + ez * dz; if (e.sq?.home && !e.sq.alert && ex * ex + ez * ez < far * far) { if (far > 32) Q.alarm(e.sq, null); else Q.wonder(e, x, z, .5); } if (t < 1 || t > 90) continue; const q = ex * ex + ey * ey + ez * ez - t * t; if (q < 1.9) e.supp = Math.min(1, e.supp + (q < .5 ? .2 : .11)); } };
  const heard = (pos, dir, loud = 60, p = G.player) => { if (p && loud >= 32) p.loudAt = now(); if (pos && dir) listen(pos.x, pos.y, pos.z, dir.x, dir.y, dir.z, loud); }; G.bus.on('shot', ({ pos, dir, loud }) => heard(pos, dir, loud));
  G.bus.on('explosion', ({ pos, radius }) => { if (!auth() || !pos) return; for (const e of list) if (e.soldier) { const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z); if (d < radius * 1.8) e.supp = Math.min(1, e.supp + .5); if (e.sq?.home && d < 80) Q.alarm(e.sq, null); } });

  // ---- the Dredge ----------------------------------------------------------------------------------
  function hurtPlayer(p, amount, e, kind) { if (p.alive) p.damage(amount, e.pos.clone(), kind); }
  function smash(x, z, r, amount) { near.length = 0; for (const t of nav.worthy) if (t.hp > 0 && nav.distTo(t, x, z) < r) near.push(t); for (const t of near) bite(t, amount); return near.length; }
  const turn = (e, yaw, dt, r) => { e.yaw = wrap(e.yaw + clamp(wrap(yaw - e.yaw), -r * dt, r * dt)); };
  function dredge(e, dt, p) {
    const w = G.world.corePos ?? v1.set(0, 0, 0), dc = Math.hypot(w.x - e.pos.x, w.z - e.pos.z), sp = e.speed * (1 + e.rage * .22), nearP = p && e.td < 11; const vents = e.st === B.VENTS || e.st === B.FIRE || (e.st === B.REST && e.vented) || e.st === B.STAGGER; Q.ease(e, 'open', vents ? 1 : 0, dt, vents ? 4 : 2.2); Q.steer(e, 0, 0);
    if ((e.crushT = (e.crushT ?? 0) - dt) < 0) { e.crushT = .4; const c = Math.cos(e.yaw), s = Math.sin(e.yaw); for (const [x, z] of DREDGE.pods) { const X = e.pos.x + c * x + s * z, Z = e.pos.z - s * x + c * z; if (hypot2(e.vel) > .1) { smash(X, Z, 1.3, e.dmg * .6); if (e.vis) { v3.set(X, nav.height(X, Z) + .1, Z); fx('dust', v3, 1.4); } } for (const q of G.players.list) if (q.alive && Math.abs(q.pos.x - X) < 1.5 && Math.abs(q.pos.z - Z) < 1.5 && q.pos.y < e.pos.y + 1.6) hurtPlayer(q, e.dmg * .25, e, 'crush'); } }
    if (e.st === B.RISE) { e.wz = 0; if (over(e)) state(e, B.MOVE, 1); follow(e, 'core', sp * .5); return drive(e, dt, sp * .6); }
    if (e.st === B.STAGGER) { if (over(e)) state(e, B.MOVE, 1); if (rnd() < dt * 12) { v1.set(e.pos.x + (rnd() - .5) * 3, e.pos.y + 3 + rnd() * 3, e.pos.z + (rnd() - .5) * 3); fx('sparks', v1, v2.set(0, 1, 0), 6); } return; }
    if (e.st === B.WIND) { if (e.stK < .3 && p) { e.side = wrap(Q.yawTo(e, p.pos.x, p.pos.z) - e.yaw) > 0 ? 1 : -1; e.aimY = e.yaw; } if (over(e)) state(e, B.ACT, .95); return; }
    if (e.st === B.ACT) { const k = clamp((e.stK - .15) / .6, 0, 1), a = e.yaw + e.side * (-1.05 + 2.1 * k), hx = e.pos.x - Math.sin(a) * 6.8, hz = e.pos.z - Math.cos(a) * 6.8; if (k > 0 && k < 1) { if ((e.fxT -= dt) < 0) { e.fxT = .06; v1.set(hx, e.pos.y + .3, hz); fx('dust', v1, 1.8); fx('sparks', v1, v2.set(0, 1, 0), 6); if (!smash(hx, hz, 2.4, e.dmg * .25)) fx('debris', v1, 3, 0x2b2e33, 5); } for (const q of G.players.list) if (q.alive && e.hitP !== q && Math.hypot(q.pos.x - hx, q.pos.z - hz) < 2.7 && q.pos.y < e.pos.y + 3) { e.hitP = q; hurtPlayer(q, e.dmg * .5, e, 'wheel'); } } if (over(e)) { e.hitP = null; state(e, B.REST, .9); e.vented = false; e.cd = e.def.rate * 1.6; } return; }
    if (e.st === B.VENTS) { if (over(e)) { state(e, B.FIRE, 9); e.shots = 5 + e.phaseN * 3; e.shotT = 0; } return; }
    if (e.st === B.FIRE) { if ((e.shotT -= dt) <= 0) { const q = p && e.shots % 2 ? p : null, t = q ? null : Q.pickBuilding(e, 60) ?? G.factory.core, a = rnd() * 6.283, r = Math.sqrt(rnd()) * (q ? 3.2 : 4.5), i = e.shots % 3 - 1, x = (q ? q.pos.x + q.vel.x * 1.3 : t ? t.cx : w.x) + Math.cos(a) * r, z = (q ? q.pos.z + q.vel.z * 1.3 : t ? t.cz : w.z) + Math.sin(a) * r; v1.set(e.mz[0] + i * .7 * Math.cos(e.aimY), e.mz[1], e.mz[2] - i * .7 * Math.sin(e.aimY)); v2.set(x, nav.height(x, z) + .1, z); G.combat.enemyShot({ pos: v1, target: v2, dmg: e.dmg * .5, kind: 'shell', splash: e.def.splash }); fx('muzzle', v1, v3.set(-Math.sin(e.aimY) * .5, .86, -Math.cos(e.aimY) * .5), 'enemy_mortar'); emit('enemy:shot', { enemy: e, kind: 'shell', pos: v1.clone() }); e.shotT = .24; if (--e.shots <= 0) { state(e, B.REST, 1.7); e.vented = true; e.cd2 = 13 - e.phaseN * 2.5; } } return; }
    if (e.st === B.HATCH) { if (!e.done && e.stK > .5) { e.done = true; const n = Math.min(3 + e.phaseN, Math.max(0, C.WAVES.maxAlive - list.length)), sq = Q.makeSquad('assault', 'hunt'), s = Math.sin(e.yaw), c = Math.cos(e.yaw); for (let i = 0; i < n; i++) spawn(i ? 'runner' : 'rifleman', e.pos.x + s * 4 + c * (i - n / 2) * 1.1, e.pos.z + c * 4 - s * (i - n / 2) * 1.1, { squad: sq, rise: false }); } if (over(e)) { state(e, B.MOVE, 1); e.cd3 = 26 - e.phaseN * 4; } return; }
    if (e.st === B.REST) { if (over(e)) { state(e, B.MOVE, 1); e.vented = false; } return; }
    if (e.cd2 <= 0 && dc < 85) { e.cd2 = 9; state(e, B.VENTS, 2.2); tell(e, 'vents', 2.2); return; }
    if (e.cd3 <= 0 && e.phaseN > 0) { e.cd3 = 9; state(e, B.HATCH, 1.6); tell(e, 'hatch', .8); return; }
    if (nearP && e.cd <= 0 && Math.abs(wrap(Q.yawTo(e, p.pos.x, p.pos.z) - e.yaw)) < 1.25) { state(e, B.WIND, 1.25); tell(e, 'sweep', 1.25); return; }
    const hx = e.pos.x - Math.sin(e.aimY) * 6, hz = e.pos.z - Math.cos(e.aimY) * 6; let dig = null, bd = 9.5; for (const t of nav.worthy) { if (t.hp <= 0) continue; const q = nav.distTo(t, e.pos.x, e.pos.z); if (q < bd && Math.abs(wrap(Q.yawTo(e, t.cx, t.cz) - e.yaw)) < 1.2) { bd = q; dig = t; } }
    if (dig) { if (nav.distTo(dig, hx, hz) > 2 && bd > 4.5) Q.steer(e, -Math.sin(e.yaw) * sp * .5, -Math.cos(e.yaw) * sp * .5); e.aimY = wrap(e.aimY + clamp(wrap(Q.yawTo(e, dig.cx, dig.cz) - e.aimY), -dt, dt)); Q.ease(e, 'aim', 1, dt, 2); if (e.aim > .8 && (e.shotT -= dt) <= 0) { e.shotT = e.def.rate / 3; smash(e.pos.x - Math.sin(e.aimY) * 5.9, e.pos.z - Math.cos(e.aimY) * 5.9, 2.5, e.dmg / 3); v1.set(e.P[51], Math.max(e.pos.y + .5, e.P[55] - 1.7), e.P[59]); fx('sparks', v1, v2.set(0, 1, 0), 16); fx('dust', v1, 2); shake(.15, v1); } }
    else { Q.ease(e, 'aim', 0, dt, 1.5); follow(e, 'core', sp); if (now() < e.ghost) { const l = dc || 1; e.gx = w.x; e.gz = w.z; e.wx = (w.x - e.pos.x) / l * sp; e.wz = (w.z - e.pos.z) / l * sp; } drive(e, dt, sp); e.aimY = wrap(e.aimY + clamp(wrap((nearP ? Q.yawTo(e, p.pos.x, p.pos.z) : e.yaw) - e.aimY), -dt * .8, dt * .8)); }
  }
  const hypot2 = v => Math.hypot(v.x, v.z), follow = Q.follow, drive = (e, dt, sp) => { turn(e, Math.atan2(-(e.gx - e.pos.x), -(e.gz - e.pos.z)), dt, .42); const l = Math.max(0, Math.cos(wrap(Math.atan2(-e.wx, -e.wz) - e.yaw))); Q.steer(e, -Math.sin(e.yaw) * sp * l, -Math.cos(e.yaw) * sp * l); };

  // ---- per-frame thinking and motion ---------------------------------------------------------------------
  let truce = false;
  function think(e, dt) {
    if (truce && e.vehicle && !e.air) { e.sp = 0; e.vel.set(0, 0, 0); return; } if (truce && e.st !== A.DOWN) { e.wx = e.wz = 0; e.fs = 0; e.scope = 0; e.sprint = false; e.calm = 1; e.lean = 0; e.crouch = Math.max(0, e.crouch - dt * 2); e.aim = Math.max(0, e.aim - dt * 3); e.sees = false; if (e.soldier) { e.sT += dt; e.stK = Math.min(1, e.sT / e.sD); if (e.st !== A.MOVE && over(e)) state(e, A.MOVE, 1); } walk(e, dt); return; } // it is over: guns down, stand still
    e.sT += dt; e.stK = Math.min(1, e.sT / e.sD); e.cd -= dt; e.cd2 -= dt; e.cd3 -= dt; e.anger *= Math.exp(-dt * .12); e.stg *= Math.exp(-dt * .35); e.supp = Math.max(0, e.supp - dt * .55); e.wx = e.wz = 0; e.free = false; if (e.fs === 0) e.scope = 0;
    if ((e.pickT -= dt) < 0) { // who and what am I after?
      e.pickT = .5 + rnd() * .3; let best = null, bs = 1e9; if (hunting()) for (const p of G.players.list) { if (!p.alive) continue; const s = Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z) * (p === e.tp ? .72 : 1); if (s < bs) { bs = s; best = p; } } if (best !== e.tp) { e.seeAt = 1e9; e.sees = false; e.expo = 0; } e.tp = best;
      if (e.soldier && !e.post && !e.mount) { e.te = Q.pickBuilding(e, e.type === 'grenadier' ? 95 : 32) ?? (e.type === 'grenadier' || !best ? G.factory.core ?? null : null); if (e.mind === 'core' && G.factory.core && e.type !== 'grenadier') e.te = (G.finale?.on && G.finale.ent) || G.factory.core; }
    }
    let p = e.tp; if (p && p.alive && hunting()) e.td = Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z); else { p = e.tp = null; e.td = 1e9; e.sees = false; }
    if ((e.thinkT -= dt) < 0) {
      const step = .14 + rnd() * .08; e.thinkT = step; if (p) { const h = e.pos.y + (e.soldier ? 1.55 : e.vehicle ? e.height : 5), s = e.td < Q.sight(e, p) && nav.sees(e.pos.x, h - e.crouch * .35, e.pos.z, p.pos.x, Q.chestY(p), p.pos.z); if (s && !e.sees && now() - e.lostAt > 4) { e.seeAt = now(); e.expo = Math.min(e.expo, .1); } if (!s && e.sees) e.lostAt = now(); e.sees = s; if (s) { e.lx = p.pos.x; e.lz = p.pos.z; e.contact = now(); } }
      e.expo = clamp(e.expo + (e.sees ? step / 2.4 * drill(e).settle : -step / 4), 0, 1); if (e.te && e.soldier) e.seesT = nav.sees(e.pos.x, e.pos.y + 1.5, e.pos.z, e.te.cx, Q.entY(e.te), e.te.cz, e.te.id);
    }
    if (e.vehicle) { e.free = true; G.vehicles.think(e, dt, p); } else if (!e.soldier) dredge(e, dt, p); else if (e.mount) Q.gunner(e, dt, p);
    else if (e.st === A.DOWN) { rig.ragdoll(e, dt); e.free = true; if (over(e)) { const r = e.rag.p; e.pos.set((r[0] + r[3]) / 2, 0, (r[2] + r[5]) / 2); if (e.up) { e.pos.y = Math.min(r[1], r[4]) + .1; e.pos.y = U.floor(e, e.pos.x, e.pos.z); } else { nav.slide(e.pos, e.body); e.pos.y = nav.height(e.pos.x, e.pos.z); } e.ragP = e.P.slice(); e.vel.set(0, 0, 0); rig.plant(e); state(e, A.GETUP, 1.05); e.crouch = 1; } }
    else if (e.st === A.GETUP) { Q.steer(e, 0, 0); e.crouch = Math.max(0, 1 - e.stK * 1.2); e.aim = 0; if (over(e)) { e.rag = e.ragP = null; state(e, A.MOVE, 1); } }
    else if (e.st === A.STAGGER) { Q.steer(e, 0, 0); e.aim = 0; if (over(e)) state(e, A.MOVE, 1); }
    else if (e.st === A.VAULT) { const k = e.stK, q = k * k * (3 - 2 * k), v = e.vlt; e.free = true; e.groundY = nav.height(e.pos.x, e.pos.z); e.pos.x = v[0] + (v[2] - v[0]) * q; e.pos.z = v[1] + (v[3] - v[1]) * q; e.pos.y = e.groundY + Math.sin(Math.min(1, k * 1.08) * PI) * v[4]; e.vel.set((v[2] - v[0]) / e.sD, 0, (v[3] - v[1]) / e.sD); if (over(e)) { e.pos.y = e.groundY; rig.plant(e); state(e, A.MOVE, 1); e.navT = 0; e.rT = 0; } }
    else if (e.st === A.SLIDE) { const k = 1 - e.stK * .55, s = Math.hypot(e.vel.x, e.vel.z) || 1; e.wx = e.vel.x / s * e.speed * 1.35 * k; e.wz = e.vel.z / s * e.speed * 1.35 * k; if (e.vis && rnd() < dt * 20) fx('dust', v1.copy(e.pos), .4); if (over(e)) state(e, A.MOVE, 1); }
    else if (U.take(e, dt, p)) ;
    else if (e.sq?.home && !e.sq.free) Q.guard(e, dt, p);
    else { let q = p; if (q && !(e.mind === 'hunt' || (e.sees && e.td < 34))) q = e.sees && e.td < 60 ? q : null; if (e.mind === 'core' && !(e.sees && e.td < 22)) q = null; Q.ROLES[e.type](e, dt, q, e.sq); }
    if (!e.free) e.up ? U.walk(e, dt) : walk(e, dt);
  }
  function walk(e, dt) {
    if (dt <= 0) return; let wx = e.wx, wz = e.wz; if (e.soldier && e.st !== A.VAULT) { const w = G.defences?.under?.(e.pos.x, e.pos.z); if (w) { wx *= w.def.slow; wz *= w.def.slow; e.sprint = false; } } const want = wx * wx + wz * wz, k = Math.min(1, dt * (e.soldier ? want ? 9 : 12 : 1.4)); if (e.nudge > 0) { e.nudge -= dt; const a = wx, b = wz, s = e.nudgeS * .9; wx = a * .4 - b * s; wz = b * .4 + a * s; }
    e.vel.x += (wx - e.vel.x) * k; e.vel.z += (wz - e.vel.z) * k; const ox = e.pos.x, oz = e.pos.z; e.pos.x += (e.vel.x + e.px) * dt; e.pos.z += (e.vel.z + e.pz) * dt; if (e.def.boss) { // his route was drawn for a man on foot. Where the machine does not fit it climbs over
      if (want <= .3) e.checkT = 0; else if (!(now() < e.checkT)) { if (e.checkT > 0 && Math.hypot(e.pos.x - e.atX, e.pos.z - e.atZ) < .9) e.ghost = now() + 5; e.checkT = now() + 2.5; e.atX = e.pos.x; e.atZ = e.pos.z; }
      if (e.ghost && now() > e.ghost - .3) { v1.copy(e.pos); nav.slide(v1, e.body, true); if (Math.hypot(v1.x - e.pos.x, v1.z - e.pos.z) > .25) e.ghost = now() + 1; else if (now() > e.ghost) e.ghost = 0; }
    }
    e.touch = now() < e.ghost ? null : nav.slide(e.pos, e.body, e.def.boss); const g = nav.height(e.pos.x, e.pos.z); e.pos.y += (g - e.pos.y) * Math.min(1, dt * 14); if (Math.abs(g - e.pos.y) > 1.6) e.pos.y = g;
    if (!e.soldier) return;
    // low cover ahead: over it
    if (e.st === A.MOVE && want > 2 && (e.touch === true || e.touch?.def?.vault)) { const l = Math.sqrt(want), dx = e.wx / l, dz = e.wz / l, X = e.pos.x + dx * .8, Z = e.pos.z + dz * .8; if (e.touch.def ? true : nav.low(X, Z)) for (let q = 1.5; q < 3; q += .4) { const tx = e.pos.x + dx * q, tz = e.pos.z + dz * q; if (nav.blocked(tx, tz) || nav.entAt(tx, tz)) continue; e.vlt = [e.pos.x, e.pos.z, tx, tz, clamp(e.touch.def ? e.touch.def.height : (G.world.groundAt?.(X, Z) ?? 1) - g, .5, 1.1) * .85]; e.yaw = Math.atan2(-dx, -dz); e.fs = 0; state(e, A.VAULT, .5 + q * .11); break; } }
    // Not getting anywhere? Sidestep, then deal with whatever is in the way, then hop to clear ground.
    if (want > .3 && e.st === A.MOVE) { const m = Math.hypot(e.pos.x - ox, e.pos.z - oz) / dt; if (m < Math.sqrt(want) * .22) e.stuck += dt; else e.stuck = Math.max(0, e.stuck - dt * 2); if (e.stuck > .7 && e.nudge <= 0) { e.nudge = .5 + rnd() * .4; e.nudgeS = rnd() < .5 ? 1 : -1; e.navT = e.rT = 0; if (e.touch?.def && e.stuck > 1.6 && e.touch.hp > 0) e.be = e.touch; } if (e.stuck > 6) { e.stuck = 0; if (nav.free(e.gx || e.pos.x, e.gz || e.pos.z, out)) { e.pos.set(out.x, nav.height(out.x, out.z), out.z); rig.plant(e); } } }
  }
  function crowd() { // bodies push each other apart, and off the players
    for (const e of list) e.px = e.pz = 0;
    for (let i = 0; i < list.length; i++) { const a = list[i], ma = MASS[a.type]; if (a.mount || a.air) continue; for (let j = i + 1; j < list.length; j++) { const b = list[j]; if (b.mount || b.air) continue; const dx = a.pos.x - b.pos.x, r = a.body + b.body + .25; if (dx > r || dx < -r || (a.up || b.up) && Math.abs(a.pos.y - b.pos.y) > 1.6) continue; const dz = a.pos.z - b.pos.z; if (dz > r || dz < -r) continue; const d2 = dx * dx + dz * dz; if (d2 >= r * r) continue; const mb = MASS[b.type], d = Math.sqrt(d2) || .01, f = (r - d) / r * 6, ka = f * mb / (ma + mb) / d, kb = f * ma / (ma + mb) / d, x = dx || .01; a.px += x * ka; a.pz += dz * ka; b.px -= x * kb; b.pz -= dz * kb; } }
    if (hunting()) for (const p of G.players.list) if (p.alive) for (const e of list) { if (e.mount || e.air) continue; const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, r = e.body + .5, d2 = dx * dx + dz * dz; if (d2 < r * r && p.pos.y < e.pos.y + e.height && p.pos.y > e.pos.y - 1.8) { const d = Math.sqrt(d2) || .01, f = (r - d) * 14 / d; e.px += dx * f; e.pz += dz * f; } }
  }

  // ---- warnings and props, drawn from replicated state -----------------------------------------------------
  function extras(e) {
    if (e.type === 'marksman' && e.scope > .02) { const cp = Math.cos(e.aimP), dx = -Math.sin(e.aimY) * cp, dy = Math.sin(e.aimP), dz = -Math.cos(e.aimY) * cp, k = e.scope; v1.set(e.mz[0] - dx * .5, e.mz[1] + .08, e.mz[2] - dz * .5); G.fx?.glint ? fx('glint', v1, .35 + k * .65) : M.glint(v1.x, v1.y, v1.z, .5, .3 + k); if (k > .35) { v2.set(e.mz[0], e.mz[1], e.mz[2]); v3.copy(v2).addScaledVector(v1.set(dx, dy, dz), 120); fx('laser', v2, v3, (k - .35) * 1.1); } }
    if (e.tube) M.prop('mortar', e.pos.x - Math.sin(e.yaw) * .66, e.pos.y, e.pos.z - Math.cos(e.yaw) * .66, e.yaw); if (e.st === A.MOUNT && e.soldier) M.prop('mount', e.pos.x - Math.sin(e.yaw) * .64, e.pos.y + 1.14, e.pos.z - Math.cos(e.yaw) * .64, e.yaw, clamp(e.aimP, -.7, .5));
    if (e.type === 'dredge' && e.st === B.WIND) for (let i = 0; i < 5; i++) { const a = e.yaw - 1.05 + i * .525; M.ring(e.pos.x - Math.sin(a) * 6.8, e.pos.y, e.pos.z - Math.cos(a) * 6.8, 2.4, e.stK, .5); }
  }
  function shells() { // thrown grenades and, on clients, the muzzle flash of rounds that arrive from the host (fx.js marks where shells land)
    const L = G.combat?.projectiles; if (!L) return; for (const p of L) {
      if (p.src !== 'enemy') continue; if (p.kind === 'shell' && p.splash === FRAG_SPLASH) p.kind = 'frag';       if (!auth() && !p._seen) { p._seen = true; if (p.kind === 'frag') continue; let best = null, bd = 9; for (const e of list) { const d = Math.hypot(e.mz[0] - p.pos.x, e.mz[1] - p.pos.y, e.mz[2] - p.pos.z); if (d < bd) { bd = d; best = e; } } if (best) { best.rec = 1; fx('muzzle', p.pos, v2.copy(p.vel).normalize(), { runner: 'enemy_smg', sapper: 'enemy_smg', heavy: 'enemy_lmg', marksman: 'enemy_sniper' }[best.type] ?? (p.kind === 'shell' ? 'enemy_mortar' : 'enemy')); emit('enemy:shot', { enemy: best, kind: p.kind, pos: p.pos.clone() }); } }
    }
    for (const c of Q.charges) { M.prop('charge', c.pos.x, c.pos.y, c.pos.z, c.yaw); v1.copy(c.pos); v1.y += .26; fx('charge', v1, c.t); }
  }

  // ---- co-op replication ------------------------------------------------------------------------------------
  // [id, bits, x, y, z, yaw, aimYaw, aimPitch, hp or time left, action progress]
  const flag = e => e.ti & 7 | (e.ti >> 3) << 21 | (e.elite ? 8 : 0) | (e.st & 15) << 4 | (e.aim > .5 ? 256 : 0) | (e.crouch > .5 ? 512 : 0) | (e.sprint ? 1024 : 0) | (e.calm ? 2048 : 0) | (e.tube ? 4096 : 0) | (e.side > 0 ? 8192 : 0) | (e.open > .4 ? 16384 : 0) | e.rage << 15 | (e.lean > .3 ? 1 : e.lean < -.3 ? 2 : 0) << 17 | (e.scope > .02 ? 1 << 19 : 0) | (e.irregular ? 1 << 20 : 0) | (e.up ? 1 << 24 : 0);
  const cm = v => Math.round(v * 100), mr = v => Math.round(v * 1000);
  function pack() { const a = []; for (const e of list) a.push(e.id, flag(e), cm(e.pos.x), cm(e.pos.y), cm(e.pos.z), mr(e.yaw), mr(e.aimY), mr(e.aimP), Math.max(1, mr(e.hp / e.maxHp)), Math.round((e.scope > .02 ? e.scope : e.stK) * 100)); for (const c of Q.charges) a.push(c.id, CHARGE, cm(c.pos.x), cm(c.pos.y), cm(c.pos.z), mr(c.yaw), 0, 0, cm(c.t), 0); return a; }
  const HIGH = { h: null }, dead = new Set(); // HIGH: all a joined player needs to know. dead: ids killed on this client: late packs must not bring them back
  function applyPack(a) {
    if (auth() || !Array.isArray(a) && !ArrayBuffer.isView(a)) return; for (const e of list) e.fresh = false; const n = (a.length / PACK) | 0; for (const c of Q.charges) c.fresh = false;
    for (let k = 0; k < n; k++) {
      const o = k * PACK, id = a[o], bits = a[o + 1], x = a[o + 2] / 100, y = a[o + 3] / 100, z = a[o + 4] / 100; if (!Number.isFinite(x + y + z)) continue;
      if ((bits & 7) === CHARGE && !(bits >> 21 & 7)) { let c = Q.charges.find(q => q.id === id); if (!c) { c = { id, type: 'charge', isCharge: true, def: { name: 'Charge', score: 75, scrap: 0, hp: 20 }, pos: V().set(x, y, z), vel: V(), yaw: a[o + 5] / 1000, hp: 20, maxHp: 20, height: .3, radius: .2 }; Q.charges.push(c); tell({ type: 'sapper', pos: c.pos }, 'charge', a[o + 8] / 100, c.pos); } c.t = a[o + 8] / 100; c.fresh = true; continue; }
      const type = TYPES[bits & 7 | (bits >> 21 & 7) << 3]; if (!type) continue; let e = ids.get(id); if (!e) { if (dead.has(id)) continue; e = make(type, id, !!(bits & 8)); e.irregular = !!(bits & 1 << 20); e.pos.set(x, y, z); e.yaw = e.aimY = a[o + 5] / 1000; e.buf = []; e.st = bits >> 4 & 15; if (e.st === A.DOWN && e.soldier) e.st = 0; join(e); }
      e.fresh = true; e.gone = 0; e.buf.push([clock, x, y, z, a[o + 5] / 1000, a[o + 6] / 1000, a[o + 7] / 1000, bits, a[o + 9] / 100]); if (e.buf.length > 8) e.buf.shift(); e.hp = a[o + 8] / 1000 * e.maxHp;
    }
    for (const e of list) if (!e.fresh && !e.gone) e.gone = clock; for (let i = Q.charges.length - 1; i >= 0; i--) if (!Q.charges[i].fresh) Q.charges.splice(i, 1);
  }
  const TELL = { marksman: {}, grenadier: { [A.DEPLOY]: 'mortar', [A.MORTAR]: 'shell' }, sapper: { [A.PLANT]: 'plant' }, dredge: { [B.WIND]: 'sweep', [B.VENTS]: 'vents', [B.HATCH]: 'hatch' } };
  function puppet(e, dt) {
    const b = e.buf, t = clock - LAG; if (!b?.length) return true; if (e.gone && clock - e.gone > .6) return false; let i = b.length - 1; while (i > 0 && b[i][0] > t) i--; const s = b[i], q = b[i + 1], r = b[i - 1], f = s[7]; let x = s[1], y = s[2], z = s[3], yaw = s[4], ay = s[5], ap = s[6];
    if (q) { const k = clamp((t - s[0]) / Math.max(.001, q[0] - s[0]), 0, 1); x += (q[1] - x) * k; y += (q[2] - y) * k; z += (q[3] - z) * k; yaw += wrap(q[4] - yaw) * k; ay += wrap(q[5] - ay) * k; ap += (q[6] - ap) * k; } else if (r) { const k = clamp(t - s[0], 0, .15) / Math.max(.02, s[0] - r[0]); x += (s[1] - r[1]) * k; y += (s[2] - r[2]) * k; z += (s[3] - r[3]) * k; }
    if (dt > 0) { const g = Math.min(1, dt * 12), dx = (x - e.pos.x) / dt, dz = (z - e.pos.z) / dt; if (dx * dx + dz * dz > 900) { e.pos.set(x, y, z); if (e.soldier) rig.plant(e); } else { e.vel.x += (dx - e.vel.x) * g; e.vel.z += (dz - e.vel.z) * g; } } const st = f >> 4 & 15, was = e.st;
    e.pos.set(x, y, z); e.yaw = yaw; e.aimY = ay; e.aimP = ap; e.groundY = nav.height(x, z); e.up = f & 1 << 24 ? HIGH : null; e.aim = f & 256 ? 1 : 0; e.crouch = f & 512 ? 1 : 0; e.sprint = !!(f & 1024); e.calm = f & 2048 ? 1 : 0; e.tube = !!(f & 4096); e.side = f & 8192 ? 1 : -1; e.rage = f >> 15 & 3; const l = f >> 17 & 3; e.lean = l === 1 ? 1 : l === 2 ? -1 : 0; if (!e.soldier) Q.ease(e, 'open', f & 16384 ? 1 : 0, dt, 5);
    const k2 = q && (q[7] >> 4 & 15) === st ? s[8] + (q[8] - s[8]) * clamp((t - s[0]) / Math.max(.001, q[0] - s[0]), 0, 1) : s[8]; if (f & 1 << 19) { if (!e.scope) tell(e, 'scope', 1.4); e.scope = Math.max(.03, k2); } else e.scope = 0; e.stK = f & 1 << 19 ? 0 : k2;
    if (st !== was) { e.st = st; if (e.soldier) { if (st === A.DOWN) rig.limp(e, 0, 2.6, 0, 1); if (st === A.GETUP && e.rag) { e.ragP = e.P.slice(); rig.plant(e); } if (st === A.MOVE) e.rag = e.ragP = null; } const n = TELL[e.type]?.[st]; if (n) tell(e, n, .8); } if (e.soldier && st === A.DOWN && e.rag) rig.ragdoll(e, dt);
    if (e.type === 'sapper' && st === A.SAW && (e.fxT -= dt) < 0) { e.fxT = .09; v1.set(e.pos.x - Math.sin(e.yaw) * .95, e.pos.y + 1.05, e.pos.z - Math.cos(e.yaw) * .95); fx('sparks', v1, v2.set(Math.sin(e.yaw), .9, Math.cos(e.yaw)), 5); } return true;
  }
  function kill(id, info = {}) { const e = ids.get(id); dead.add(id); if (dead.size > 400) dead.delete(dead.values().next().value); if (e) die(e, info); }

  // ---- rays ------------------------------------------------------------------------------------------------------
  const R = { t: 0, nx: 0, ny: 0, nz: 0 };
  function rayBall(ox, oy, oz, d, cx, cy, cz, r) { const lx = cx - ox, ly = cy - oy, lz = cz - oz, b = lx * d.x + ly * d.y + lz * d.z, q = lx * lx + ly * ly + lz * lz - b * b; if (q > r * r) return false; const h = Math.sqrt(r * r - q), t = b - h; if (b + h < 0) return false; R.t = Math.max(0, t); R.nx = (ox + d.x * R.t - cx) / r; R.ny = (oy + d.y * R.t - cy) / r; R.nz = (oz + d.z * R.t - cz) / r; return true; }
  function rayBox(P, o, c, h, ox, oy, oz, d, s) { // s = scale of the part
    const x = ox - P[o + 3], y = oy - P[o + 7], z = oz - P[o + 11], q = 1 / (s * s); let t0 = -1e9, t1 = 1e9, ax = 0, sg = 1;
    for (let i = 0; i < 3; i++) { const p = (P[o + i] * x + P[o + 4 + i] * y + P[o + 8 + i] * z) * q - c[i], v = (P[o + i] * d.x + P[o + 4 + i] * d.y + P[o + 8 + i] * d.z) * q; if (Math.abs(v) < 1e-7) { if (Math.abs(p) > h[i]) return false; continue; } let a = (-h[i] - p) / v, b = (h[i] - p) / v, g = -1; if (a > b) { const w = a; a = b; b = w; g = 1; } if (a > t0) { t0 = a; ax = i; sg = g; } if (b < t1) t1 = b; if (t0 > t1) return false; }
    if (t1 < 0) return false; R.t = Math.max(0, t0); R.nx = P[o + ax] * sg; R.ny = P[o + 4 + ax] * sg; R.nz = P[o + 8 + ax] * sg; return true;
  }
  function rayLimb(ox, oy, oz, d, P, a, b, r) { // capsule between two part origins
    const ax = P[a + 3], ay = P[a + 7], az = P[a + 11], ux = P[b + 3] - ax, uy = P[b + 7] - ay, uz = P[b + 11] - az, wx = ox - ax, wy = oy - ay, wz = oz - az, uu = ux * ux + uy * uy + uz * uz, ud = ux * d.x + uy * d.y + uz * d.z, uw = ux * wx + uy * wy + uz * wz, dw = d.x * wx + d.y * wy + d.z * wz, D = uu - ud * ud, s = clamp(D > 1e-6 ? (uw - ud * dw) / D : 0, 0, 1), t = Math.max(0, ud * s - dw), qx = wx + d.x * t - ux * s, qy = wy + d.y * t - uy * s, qz = wz + d.z * t - uz * s, q = qx * qx + qy * qy + qz * qz; if (q > r * r) return false;
    const l = Math.sqrt(q) || 1; R.t = Math.max(0, t - Math.sqrt(r * r - q)); R.nx = qx / l; R.ny = qy / l; R.nz = qz / l; return true;
  }
  const O = rig.O, LIMBS = [[O.armL, O.foreL, .068], [O.foreL, O.handL, .055], [O.armR, O.foreR, .068], [O.foreR, O.handR, .055], [O.thighL, O.shinL, .1], [O.shinL, O.footL, .08], [O.thighR, O.shinR, .1], [O.shinR, O.footR, .08]];
  function raycast(o, d, max = 200) {
    let hit = null, ht = max, weak = false, nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < list.length; i++) {
      const e = list[i]; if (e.vehicle) { const q = e.o && Math.abs(e.pos.x - o.x) < ht + 9 && G.vehicles.raycast(e, o, d, ht); if (q) { ht = q.t; hit = e; weak = q.weak; nx = q.nx; ny = q.ny; nz = q.nz; } continue; } const big = !e.soldier, b0 = big ? 9.5 : 1.25, cy = e.pos.y + e.height * .5, lx = e.pos.x - o.x, ly = cy - o.y, lz = e.pos.z - o.z, b = lx * d.x + ly * d.y + lz * d.z; if (b < -b0 || b > ht + b0 || lx * lx + ly * ly + lz * lz - b * b > b0 * b0) continue;
      let bt = 1e9, wt = 1e9, bx = 0, by = 0, bz = 0, x2 = 0, y2 = 0, z2 = 0; const P = e.P, vols = VOLUMES[e.type], sz = big ? 1 : e.size;
      for (let v = 0; v < vols.length; v++) { const q = vols[v], s = q[0] * 16, c = q[2], ok = q[1] === 'ball' ? rayBall(o.x, o.y, o.z, d, mat4.px(P, s, c[0], c[1], c[2]), mat4.py(P, s, c[0], c[1], c[2]), mat4.pz(P, s, c[0], c[1], c[2]), q[3] * sz) : rayBox(P, s, c, q[3], o.x, o.y, o.z, d, sz); if (!ok) continue; if (q[4] === 1 || (q[4] === 2 && e.open > .35)) { if (R.t < wt) { wt = R.t; x2 = R.nx; y2 = R.ny; z2 = R.nz; } } else if (R.t < bt) { bt = R.t; bx = R.nx; by = R.ny; bz = R.nz; } }
      if (!big) for (let j = 0; j < 8; j++) { const l = LIMBS[j]; if (rayLimb(o.x, o.y, o.z, d, P, l[0], l[1], l[2] * sz) && R.t < bt) { bt = R.t; bx = R.nx; by = R.ny; bz = R.nz; } }
      const isWeak = wt < bt + (big ? .5 : .06), t = isWeak ? wt : bt; if (t < ht) { ht = t; hit = e; weak = isWeak; nx = isWeak ? x2 : bx; ny = isWeak ? y2 : by; nz = isWeak ? z2 : bz; }
    }
    for (const c of Q.charges) if (rayBall(o.x, o.y, o.z, d, c.pos.x, c.pos.y + .12, c.pos.z, .24) && R.t < ht) { ht = R.t; hit = c; weak = false; nx = R.nx; ny = R.ny; nz = R.nz; }
    return hit && { enemy: hit, point: V().copy(o).addScaledVector(d, ht), normal: V().set(nx, ny, nz).normalize(), dist: ht, weak };
  }

  // ---- public ---------------------------------------------------------------------------------------------------------
  const E = {
    chest(e, o) { const P = e.P, s = 32; return e.soldier && P ? o.set(mat4.px(P, s, 0, .1, 0), mat4.py(P, s, 0, .1, 0), mat4.pz(P, s, 0, .1, 0)) : o.set(e.pos.x, e.pos.y + e.height * .55, e.pos.z); }, // where the middle of him really is, crouched or leaning
    list, nav, models: M, people, rig, get ready() { return ready; }, loaded, squads: Q, get ms() { return ms; }, get dying() { return dying.filter(e => !e.wreck); }, get corpses() { return corpses; }, get revealing() { return revealT; }, get charges() { return Q.charges; },
    // hostiles that belong to the running assault (camp garrisons do not count)
    get assaulting() { let n = 0; for (const e of list) if (!e.sq?.home && !e.sq?.apart) n++; return n; },
    spawn: (type, x, z, o) => spawn(type, x, z, o), squad: (kind = 'assault', mind) => Q.makeSquad(kind, mind), raycast, damage, kill, pack, applyPack, byId: id => ids.get(id) ?? (id < 0 ? Q.charges.find(c => c.id === id) : null) ?? null,
    hear: heard, inRadius(pos, r, res = []) { for (const e of list) { const dx = e.pos.x - pos.x, dy = e.pos.y + e.height * .5 - pos.y, dz = e.pos.z - pos.z, q = r + e.radius; if (dx * dx + dy * dy + dz * dz < q * q) res.push(e); } return res; },
    nearest(pos, r = 1e9, filter) { let best = null, bd = r * r; for (const e of list) { const dx = e.pos.x - pos.x, dy = e.pos.y - pos.y, dz = e.pos.z - pos.z, d = dx * dx + dy * dy + dz * dz; if (d < bd && (!filter || filter(e))) { bd = d; best = e; } } return best; },
    reveal(sec) { revealT = Math.max(revealT, sec); }, campState: () => [...Q.cleared], loadCamps(a) { if (Array.isArray(a)) for (const id of a) Q.cleared.add(id); },
    // Waves call this when an assault drags on: forget the players and go for the core.
    rush(on = true) { rushing = on; if (on) for (const e of list) if (!e.sq?.home && !e.sq?.apart && e.mind !== 'core') { e.mind = 'core'; e.navT = 0; e.cv = null; e.job = 'go'; e.speed = Math.min(e.speed * 1.2, 6.8); } },
    get calmed() { return truce; }, truce(on = true) { truce = on; if (on) { rushing = false; for (let i = Q.charges.length - 1; i >= 0; i--) Q.charges.splice(i, 1); } },
    clear() { truce = false; for (const e of list) { e.dead = true; if (e.vehicle && e.o) G.vehicles.detach(e); } list.length = 0; ids.clear(); corpses.length = dying.length = 0; dead.clear(); rushing = false; const c = [...Q.cleared]; Q.reset(); for (const id of c) Q.cleared.add(id); },
    reset() { E.clear(); Q.cleared.clear(); revealT = revealK = 0; nav.reset(); U.reset(); }, upstairs: U,
    update(dt) {
      const t0 = performance.now(); clock += G.time.real || dt; M.begin(); people.begin(); M.clearLines(); if (cold.length && ready) { const k = cold.pop(); if (!list.length) { M.put(k, NONE, false); M.put(k, NONE, true); } } const on = auth(), cam = G.camera, active = list.length > 0 || G.state.phase === 'assault' || G.state.timer < 25; nav.update(active, .7);
      if (on && dt > 0) { Q.begin(); Q.watch(dt); for (const s of Q.squads) Q.brief(s, dt); Q.prune(); crowd(); for (let i = list.length - 1; i >= 0; i--) { const e = list[i]; if (e) think(e, dt); } } else if (!on) for (let i = list.length - 1; i >= 0; i--) if (!puppet(list[i], dt)) drop(list[i]); if (dt > 0) Q.tickCharges(dt);
      frustum.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse.copy(cam.matrixWorld).invert())); const focus = G.director?.focus ?? cam.position, zoom = (75 / Math.max(5, cam.fov)) ** 2, cx = cam.matrixWorld.elements[12], cy = cam.matrixWorld.elements[13], cz = cam.matrixWorld.elements[14];
      for (const e of list) {
        ball.center.set(e.pos.x, e.pos.y + e.height * .5, e.pos.z); ball.radius = e.soldier ? 1.7 : 12; e.vis = frustum.intersectsSphere(ball) || (e.pos.x - focus.x) ** 2 + (e.pos.z - focus.z) ** 2 < 26 * 26; const d2 = (e.pos.x - cx) ** 2 + (e.pos.y - cy) ** 2 + (e.pos.z - cz) ** 2;
        e.late += dt; e.skip = (e.skip + 1) % 6; if (e.vis && (d2 < 2000 * zoom || !e.soldier) ? true : e.vis ? e.skip % 2 === 0 : e.skip % 3 === 0) { // half rate beyond 45 m, a third when out of sight
          if (e.vehicle) ; else if (!e.soldier) M.poseDredge(e, e.late); else if (e.st !== A.DOWN) rig.pose(e, e.late); e.late = 0; } if (e.vehicle) { G.vehicles.pose(e, dt); continue; } if (e.vis && d2 < 320 * 320 * zoom) e.soldier ? draw(e, lodAt(d2 / zoom)) : M.put(e.k, e.P, false); extras(e);
      }
      G.folk?.paint?.(people, rig, frustum, d => lodAt(d / zoom), dt); G.palace?.paint?.(people, rig, frustum, d => lodAt(d / zoom), dt);
      shells(); fallen(dt); revealT = Math.max(0, revealT - dt); revealK += ((revealT > 0 ? 1 : 0) - revealK) * Math.min(1, dt * 4); M.end(revealK > .01 ? revealK : 0); people.end(revealK > .01 ? revealK : 0); ms = performance.now() - t0;
    },
  };
  return E;
}
