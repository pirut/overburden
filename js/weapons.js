// Weapon rules: trigger, spread, recoil, ammo, reloads, swaps, melee and grenades.
// Presentation lives in viewmodel.js, fed by the `A` record below.
import * as THREE from 'three';
import { createViewmodel } from './viewmodel.js';
import { VIEW, NADE } from './gunposes.js';
const { clamp, lerp, smoothstep } = THREE.MathUtils, RAD = Math.PI / 180;

const SPRINT_OUT = .13, TAC_OUT = .23; // sprint-to-fire, and from a tactical sprint
const LOWER = .16;           // half of a swap; raising takes longer with weight
const QUEUE = .14;           // a click this early still fires
const RUNUP = .62;           // share of full rate a run-up gun starts at
const MELEE_HIT = .29;       // fraction of the swing where it connects
// Horizontal recoil walks through this table (per shot, −1..1), so sprays can be learned.
const DRIFT = [0, .15, -.1, .3, .55, .7, .35, -.2, -.6, -.85, -.7, -.3, .2, .65, .9, .75, .4, -.1, -.55, -.9, -.8, -.45, 0, .5, .85, .7, .25, -.3, -.7, -.6, -.2, .3];
const CLACK = { pump: .24, bolt: .4 }; // fraction of the work cycle where its sound starts, so that the stops in the sample fall on the stops of the hand
const FLASH = { sidekick: 'pistol', kestrel: 'rifle', brute: 'shotgun', wasp: 'wasp', longbow: 'heavy', hailstorm: 'rotary', anvil: 'rocket', stork: 'mortar', heron: 'rocket' };
const FITKEY = 'overburden.fits.v1', LOBG = 11; // how you fitted out your guns stays on this machine

export function createWeapons(G) {
  const CFG = G.cfg.WEAPONS, ORDER = Object.keys(CFG).sort((a, b) => CFG[a].slot - CFG[b].slot), tidy = () => W.owned.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)), V = () => new THREE.Vector3();
  const view = createViewmodel(G), eye = V(), dir = V(), right = V(), up = V(), muzzle = V(), port = V(), vel = V(), tmp = V(), ref = Object.assign(new THREE.Object3D(), { fov: 60 }), dirs = Array.from({ length: 16 }, V); let di = 0;
  const A = { visible: false, lower: 0, raising: true, reload: null, shell: null, since: 9, work: null, locked: false, trigger: false, heat: 0, mag: 0, melee: null, nade: null, tool: 0, placed: 0, scoped: 0, slash: 0 };
  const rl = { k: 0, empty: false }, sh = { phase: 'in', k: 0 };

  let cut = 1, swap = null, swapT = 0, raise = 0, cool = 0, queued = 0, burst = 0, rest = 9, bloom = 0, reload = null, meleeT = -1, meleeDone = false, nadeT = -1, nadeOut = false, nadeRegen = 0, autoT = 0, workT = -1, ejected = true, clacked = true, wisp = 0, wispT = 0, shots = 0, last = null, toolOn = false, scoped = 0, seated = false, beat = 0, dryLock = false, run = 0, hot = false;

  // What a magazine holds and how long things take, with research counted in.
  const magOf = w => w.mag > 1 ? Math.round(w.mag * (G.mods?.mag ?? 1)) : w.mag, quick = () => G.mods?.reload ?? 1;
  // A gun with its parts on. Everything that asks what a gun does asks here.
  const FITS = G.cfg.FITS, made = new Map(); let fits = {}; try { fits = JSON.parse(localStorage.getItem(FITKEY)) ?? {}; } catch { fits = {}; }
  function def(id) {
    let w = made.get(id); if (w) return w; const b = CFG[id], f = W.fitOf(id); w = b; if (b && Object.keys(f).length) { w = { ...b, recoil: [...b.recoil], falloff: b.falloff && [...b.falloff], loud: G.cfg.LOUD[id] }; for (const s in f) { const q = FITS[f[s]]; for (const k of ['hip', 'ads', 'adsTime', 'loud']) if (q[k]) w[k] *= q[k]; if (q.recoil) { w.recoil[0] *= q.recoil; w.recoil[1] *= q.recoil; } if (q.mag) w.mag = Math.round(w.mag * q.mag); if (q.reload) { w.reload *= q.reload; if (w.reloadEmpty) w.reloadEmpty *= q.reload; } if (q.reach) { w.range *= q.reach; if (w.falloff) { w.falloff[0] *= q.reach; w.falloff[1] *= q.reach; } } if (q.adsFov) w.adsFov = q.adsFov; } }
    if (w) made.set(id, w); return w;
  }
  const cfg = () => def(W.cur), has = id => W.owned.includes(id), cost = w => w.cost ?? 1, unlimited = w => !w.ammo;
  const live = () => G.state.mode === 'play' && G.view === 'fps' && !G.ui?.blocking && G.player.alive && !(G.player.ride && G.player.seat === 0);
  const reserveShots = w => unlimited(w) ? Infinity : Math.floor((W.reserve[w.ammo] ?? 0) / cost(w));
  const canReload = () => { const w = cfg(); return W.mag[W.cur] < magOf(w) && reserveShots(w) > 0; };

  const W = {
    def, lock: null, // {e, k} what a missile is locking on to, k 0..1
    loud: id => def(id)?.loud ?? G.cfg.LOUD[id] ?? 60,
    // What is on a gun right now: only parts that exist for it and that the squad has made.
    fitOf(id) { const o = {}, f = fits[id]; if (f && CFG[id]) for (const s in f) { const q = FITS[f[s]]; if (q && q.slot === s && (s === 'paint' ? CFG[id].parts : q.for.includes(id) && G.arms?.made?.(id, f[s]))) o[s] = f[s]; } return o; },
    fit(id, slot, part) { const f = fits[id] ??= {}; if (part) f[slot] = part; else delete f[slot]; try { localStorage.setItem(FITKEY, JSON.stringify(fits)); } catch { /* this visit only */ } W.refit(id); G.bus.emit('gun:fit', { id, slot, part }); },
    refit(id) { for (const g of id ? [id] : ORDER) { made.delete(g); if (!W.view?.guns.has(g)) continue; W.view.refit(g, W.fitOf(g)); if (W.mag[g] > magOf(def(g))) { const w = def(g), over = W.mag[g] - magOf(w); W.mag[g] = magOf(w); if (w.ammo) W.reserve[w.ammo] = Math.min(W.reserveMax(w.ammo), (W.reserve[w.ammo] ?? 0) + over * cost(w)); } } },
    lobAt: () => lobAim(),
    owned: [], cur: 'knife', slots: [], mag: {}, reserve: { rounds: 0, shells: 0, rockets: 0 }, reloading: null, spread: 2, grenades: G.cfg.GRENADE.max, heat: 0, spin: 0, busy: false, firing: false, view, anim: A,
    get last() { return last; }, get nadeFrac() { return W.grenades >= maxNades() ? 1 : nadeRegen / G.cfg.GRENADE.regen * (G.mods.nadeRegen ?? 1); },
    magOf: id => magOf(def(id)),
    reserveMax(kind) { let m = 0; for (const id of W.owned) { const w = def(id); if (w.ammo === kind) m = Math.max(m, Math.round(w.reserve * (G.mods?.mag ?? 1) * (G.mods?.reserve ?? 1)) * cost(w)); } return m; },
    addAmmo(kind, n) { if (!(kind in W.reserve)) return 0; const q = Math.max(0, Math.min(n, W.reserveMax(kind) - W.reserve[kind])); W.reserve[kind] += q; return q; },
    give(id) { if (!CFG[id] || has(id)) return; W.owned.push(id); tidy(); const w = def(id); W.mag[id] = magOf(w); slots(); if (w.ammo) W.reserve[w.ammo] = Math.max(W.reserve[w.ammo], Math.min(W.reserveMax(w.ammo), magOf(w) * cost(w) * 2)); }, // two magazines in the box
    // Exactly these, and what everybody lands with. The best of them in hand.
    hold(ids) { W.owned.length = 0; for (const id of ORDER) if (CFG[id].start || [...ids].includes(id)) { W.owned.push(id); W.mag[id] = magOf(def(id)); } for (const k in W.reserve) W.reserve[k] = W.reserveMax(k); slots(); swap = null; A.lower = 0; take(best(), true); last = null; },
    // Swaps with animation in play, instantly otherwise (loading a save, tests).
    equip(id, instant = G.state.mode !== 'play') {
      if (!has(id) || (id === W.cur && !swap)) return false; if (instant) { take(id); swap = null; A.lower = 0; return true; }
      if (swap === id) return true; cancelReload(); if (!swap) G.bus.emit('weapon:lower', { id: W.cur }); swap = id === W.cur ? null : id; return true;
    },
    canAds: () => !cfg().melee && !swap && !reload && A.lower < .5 && meleeT < 0 && nadeT < 0 && !toolOn && raise <= .05,
    reset() {
      W.owned.length = 0; for (const id of ORDER) if (CFG[id].start) { W.owned.push(id); } for (const k in W.mag) delete W.mag[k]; for (const id of W.owned) W.mag[id] = magOf(def(id)); for (const k in W.reserve) W.reserve[k] = W.reserveMax(k); slots();
      W.grenades = maxNades(); nadeRegen = 0; swap = null; last = null; raise = cool = queued = burst = bloom = autoT = 0; rest = 9; reload = null; meleeT = nadeT = workT = -1; toolOn = false; Object.assign(A, { lower: 0, reload: null, shell: null, since: 9, work: null, melee: null, nade: null, tool: 0, heat: 0 }); run = 0; hot = false; W.heat = 0; W.reloading = null; view.reset(); take(best(), true);
    },
    update,
  };
  const maxNades = () => G.cfg.GRENADE.max + (G.mods?.grenades ?? 0);
  const slots = () => { W.slots.length = 0; for (const id of W.owned) (W.slots[CFG[id].slot] ??= []).push(id); }, best = () => W.owned.find(id => CFG[id].slot === 2) ?? W.owned.filter(id => !CFG[id].melee).at(-1) ?? 'knife';
  function take(id, quiet) { if (id !== W.cur) last = W.cur; W.cur = id; cancelReload(); workT = -1; burst = 0; bloom = 0; cool = Math.max(0, Math.min(cool, .1)); A.since = 9; A.heat = 0; run = 0; hot = false; view.show(toolOn ? 'tool' : id); if (!quiet) G.bus.emit('weapon:switch', { id }); }

  // ---- reload ------------------------------------------------------------------------------
  function startReload() {
    const w = cfg(); if (reload || swap || !canReload() || meleeT >= 0 || nadeT >= 0) return; const empty = W.mag[W.cur] <= 0; autoT = 0; beat = 0; seated = false; workT = -1;
    if (w.perShell) { reload = { shell: true, t: 0, phase: 'in', empty, stop: false }; G.bus.emit('reload:start', { weapon: W.cur, time: w.reload * quick() * Math.min(magOf(w) - W.mag[W.cur], reserveShots(w)) + .5, empty }); return; }
    reload = { t: 0, len: (empty ? w.reloadEmpty ?? w.reload : w.reload) * quick(), empty }; G.bus.emit('reload:start', { weapon: W.cur, time: reload.len, empty });
  }
  function cancelReload() { if (!reload) return; reload = null; A.reload = A.shell = null; W.reloading = null; G.bus.emit('reload:cancel', { weapon: W.cur }); }
  function fill(n) { const w = cfg(), q = Math.min(n, magOf(w) - W.mag[W.cur], reserveShots(w)); W.mag[W.cur] += q; if (!unlimited(w)) W.reserve[w.ammo] -= q * cost(w); return q; }
  function stepReload(dt) {
    const w = cfg(), r = reload, T = VIEW[W.cur]; r.t += dt;
    if (r.shell) {
      const len = r.phase === 'load' ? w.reload * quick() : r.phase === 'in' ? .26 : .28, k = Math.min(1, r.t / len); sh.phase = r.phase; sh.k = k; A.shell = sh; W.reloading = clamp((W.mag[W.cur] + (r.phase === 'load' && !seated ? k * .9 : 0)) / magOf(w), 0, .999);
      if (r.phase === 'load' && !seated && k >= T.shell.seat) { seated = true; fill(1); view.beat('shell'); G.bus.emit('reload:shell', { weapon: W.cur, mag: W.mag[W.cur] }); }
      if (r.phase === 'load' && !r.reach && k > .1) { r.reach = true; G.bus.emit('reload:beat', { weapon: W.cur, name: 'shellgrab' }); }
      if (k < 1) return; r.t -= len; seated = r.reach = false;
      if (r.phase === 'in') r.phase = 'load'; else if (r.phase === 'load') { if (r.stop || !canReload()) r.phase = 'out'; } else { const e = r.empty; endReload(); if (e) { workT = 0; ejected = true; clacked = false; cool = Math.max(cool, .5); } }
      return;
    }
    const k = Math.min(1, r.t / r.len), tr = r.empty && T.empty ? T.empty : T.tac; rl.k = k; rl.empty = r.empty; A.reload = rl; W.reloading = Math.min(.999, k);
    while (beat < tr.s.length && k >= tr.s[beat][0]) { const name = tr.s[beat++][1]; if (name === 'drop') { dropMag(tr.free); continue; } view.beat(name); G.bus.emit('reload:beat', { weapon: W.cur, name }); }
    if (!seated && k >= tr.seat) { seated = true; fill(magOf(w)); }
    if (k >= 1) endReload();
  }
  // The empty magazine leaves as a thing of its own. Thumbed free it falls out of the gun; pulled out by hand it is let go low on the left, just out of view.
  const LOOSE = { sidekick: 0, kestrel: 1, wasp: 4, longbow: 2, hailstorm: 3 }, ev = { pos: V(), time: 0, kind: '', weapon: '', surface: '' };
  const landing = (p, vy, g) => { const y = G.world?.groundAt?.(p.x, p.z, p.y) ?? 0, h = Math.max(0, p.y - y); ev.pos.set(p.x, y, p.z); ev.surface = G.world?.surfaceAt?.(p.x, p.z) ?? 'dirt'; return ev.time = (vy + Math.sqrt(vy * vy + 2 * g * h)) / g; };
  function dropMag(free) {
    const part = LOOSE[W.cur]; if (part === undefined || !A.visible) return; basis(); view.magAt(port, ref); if (free) port.multiplyScalar(1.15); else port.set(-.2, -.46, -.42); port.applyQuaternion(ref.quaternion).add(ref.position); const s = G.rng;
    if (free) vel.copy(right).multiplyScalar(-.5 - s() * .5).addScaledVector(up, -.35).addScaledVector(dir, .2); else vel.copy(right).multiplyScalar(-.3 - s() * .4).addScaledVector(up, -.4).addScaledVector(dir, .3 + s() * .3); if (G.player.vel) vel.addScaledVector(G.player.vel, .8);
    ev.weapon = W.cur; const t = landing(port, vel.y, 14); ev.pos.x += vel.x * t; ev.pos.z += vel.z * t; G.fx.magazine?.(port, vel, part, G.player.yaw); G.bus.emit('mag:drop', ev);
  }
  function endReload() { reload = null; A.reload = A.shell = null; W.reloading = null; seated = false; burst = 0; bloom = 0; G.bus.emit('reload:end', { weapon: W.cur }); }

  // ---- firing ------------------------------------------------------------------------------
  function basis() { G.player.applyCamera(ref); ref.updateMatrix(); if (G.player.aim) G.player.aim(eye, dir); else { G.player.eye(eye); G.player.forward(dir); } right.set(1, 0, 0).applyQuaternion(ref.quaternion); up.set(0, 1, 0).applyQuaternion(ref.quaternion); }
  const place = (o, f) => { f(o, ref); return o.applyQuaternion(ref.quaternion).add(ref.position); };
  const scatter = deg => { const r = Math.tan(deg * RAD) * Math.sqrt(G.rng()), t = G.rng() * 6.283, o = dirs[di = (di + 1) % dirs.length]; return o.copy(dir).addScaledVector(right, Math.cos(t) * r).addScaledVector(up, Math.sin(t) * r).normalize(); };
  function computeSpread() {
    const w = cfg(), P = G.player, st = P.st ?? {}, a = smoothstep(P.adsT ?? 0, .1, 1), mv = Math.min(1.4, (P.speed ?? 0) / G.cfg.PLAYER.walk), air = st.grounded === false ? 1 : 0;
    const hip = w.hip * (st.crouch ? .72 : 1) * (1 + mv * .35 + air * .9 + (st.slide ? .1 : 0)) + bloom, ads = w.ads * (1 + mv * .5 + air * 2) + (air ? .6 : 0) + bloom * (w.pellets ? .3 : .09); W.spread = lerp(hip * (G.input.device !== 'keys' && !w.pellets ? 1 - (G.input.device === 'pad' ? .15 : .3) * (G.settings.assist ?? .65) : 1), ads, a) + (P.sprintT ?? 0) * 1.6;
  }
  function shoot() {
    const w = cfg(), id = W.cur, P = G.player, a = P.adsT ?? 0, st = P.st ?? {}; W.mag[id]--; A.since = 0; const rest0 = rest; rest = 0; basis(); P.unprotect?.();
    place(muzzle, view.muzzle); if (scoped > .9) muzzle.copy(eye).addScaledVector(dir, .7).addScaledVector(up, -.09).addScaledVector(right, .02); const first = burst === 0;
    const quiet = view.A0.quiet = W.loud(id) < 32; G.fx.calibre = w.pellets ? .8 : id === 'longbow' ? 1.9 : id === 'hailstorm' ? 1.15 : id === 'sidekick' || id === 'wasp' ? .9 : 1;
    if (w.lob) { const L = lobAim(), t = L.t; vel.set((L.x - muzzle.x) / t, (L.y - muzzle.y) / t + LOBG * t / 2, (L.z - muzzle.z) / t); G.combat.rocket({ pos: muzzle, vel, dmg: w.dmg * (G.mods.rocketDmg ?? 1), splash: w.splash, src: 'player', kind: 'shell', gravity: LOBG, life: t + 3 }); }
    else if (w.lock) { vel.copy(dir).multiplyScalar(17); vel.y += 3.2; G.combat.rocket({ pos: muzzle, vel, dmg: w.dmg * (G.mods.missileDmg ?? 1), splash: w.splash, src: 'player', kind: 'missile', life: 9, seek: W.lock.e.id, top: w.speed }); W.lock = null; }
    else if (w.projectile) { const d = scatter(W.spread * .5); tmp.copy(eye).addScaledVector(d, 160); const hit = G.combat.ray(eye, d, 160); if (hit) tmp.copy(hit.point); vel.copy(tmp).sub(muzzle).normalize(); if (vel.dot(d) < .9) vel.copy(d); G.combat.rocket({ pos: muzzle, vel: vel.multiplyScalar(w.speed * (G.mods.rocketSpeed ?? 1)), dmg: w.dmg * (G.mods.rocketDmg ?? 1), splash: w.splash, src: 'player', kind: w.projectile }); }
    else if (w.pellets) for (let i = 0; i < w.pellets; i++) { // even pattern: one in the middle, the rest in two rings, jittered
      const ring = i === 0 ? .12 : i < 4 ? .5 : .92, t = i * 2.399 + burst, r = Math.tan(W.spread * RAD) * ring * (.85 + G.rng() * .25), o = dirs[di = (di + 1) % dirs.length]; o.copy(dir).addScaledVector(right, Math.cos(t) * r).addScaledVector(up, Math.sin(t) * r).normalize(); G.combat.bullet({ o: eye, d: o, dmg: w.dmg, range: w.range, falloff: w.falloff, crit: w.crit * (G.mods?.crit ?? 1), pierce: 1, src: 'player', weapon: id, quiet, from: muzzle }); }
    else G.combat.bullet({ o: eye, d: scatter(W.spread), dmg: w.dmg, range: w.range, falloff: w.falloff, crit: w.crit * (G.mods?.crit ?? 1), pierce: (w.pierce ?? 1) + (G.mods?.pierce ?? 0), src: 'player', weapon: id, quiet, from: muzzle });
    G.fx.calibre = 1;
    // recoil: the first shots of a burst climb hardest, long bursts wander sideways
    const i = burst++, climb = w.auto ? (i < 3 ? 1.25 : i < 10 ? 1 : i < 18 ? .72 : .5) : 1, k = (a > .5 ? .88 : 1) * (st.crouch ? .82 : 1) * (G.mods?.recoil ?? 1); P.kick((w.recoil[0] * climb * (.9 + G.rng() * .2)) * k, (DRIFT[i % DRIFT.length] * 1.15 + (G.rng() - .5) * .7) * w.recoil[1] * k); P.punch?.(clamp(w.recoil[0] * .32, .1, 1.3), (G.rng() - .5) * w.recoil[0] * .035);
    bloom = Math.min(w.hip * 1.1, bloom + w.hip * (w.auto ? .13 : .4)); A.heat = Math.min(1, A.heat + (w.spin ? .009 : w.auto ? .012 : w.pellets ? .14 : .06));
    G.fx.muzzle?.(muzzle, dir, quiet ? 'quiet' : FLASH[id] ?? 'rifle', { vm: true }); view.fire(first); if (w.recoil[0] > 2) G.director?.shake?.(Math.min(.34, w.recoil[0] * .06)); { const K = VIEW[id].punch, q = (1 - .4 * a) * (scoped > .5 ? .35 : 1); if (K) G.director?.punch?.(K[0] * q, K[1] * q * (G.rng() * 2 - 1)); }
    shots = rest0 < .35 ? shots + 1 : 1; wisp = w.recoil[0] > 2 ? .9 : shots >= 4 ? Math.min(1, .3 + shots * .04) : 0; wispT = .06;
    if (w.pump || w.bolt) { workT = 0; ejected = clacked = false; } else if (!w.projectile) eject();
    G.bus.emit('shot', { weapon: id, pos: muzzle.clone(), dir: dir.clone(), left: W.mag[id], size: magOf(w), loud: W.loud(id), quiet });
    if (W.mag[id] <= 0) autoT = w.pump || w.bolt ? 60 / (w.rof * (G.mods.rof ?? 1)) * .25 : .22;
  }
  function eject() {
    const w = cfg(); if (scoped > .9) return; basis(); view.port(port, ref); port.multiplyScalar(1.9).applyQuaternion(ref.quaternion).add(ref.position); const s = G.rng; if (W.cur === 'hailstorm') vel.copy(right).multiplyScalar(1.9 + s() * .8).addScaledVector(up, -.5).addScaledVector(dir, .3); else vel.copy(right).multiplyScalar(2.2 + s() * 1.1).addScaledVector(up, 1.5 + s() * .9).addScaledVector(dir, -.5 - s() * .6);
    if (G.player.vel) vel.add(G.player.vel); const kind = w.ammo === 'shells' ? 'shells' : W.cur === 'longbow' ? 'heavy' : W.cur === 'sidekick' || W.cur === 'wasp' ? 'pistol' : 'rounds'; G.fx.shell?.(port, vel, kind); ev.kind = kind; const t = landing(port, vel.y, 14); ev.pos.x += vel.x * t; ev.pos.z += vel.z * t; G.bus.emit('brass', ev);
  }
  function dry() { if (dryLock) return; dryLock = true; A.trigger = true; G.bus.emit('dryfire', { weapon: W.cur }); view.beat('dry'); }

  // The mortar: how far it throws goes by how high you look, and the way goes over whatever is between.
  const LB = { x: 0, y: 0, z: 0, r: 0, t: 1 }; function lobAim() { const w = CFG.stork, P = G.player; P.aim ? P.aim(eye, dir) : (P.eye(eye), P.forward(dir)); const k = clamp((Math.asin(clamp(dir.y, -1, 1)) / RAD + 32) / 52, 0, 1), r = lerp(w.lob[0], w.lob[1], k * (.55 + .45 * k)), h = Math.hypot(dir.x, dir.z) || 1; LB.x = P.pos.x + dir.x / h * r; LB.z = P.pos.z + dir.z / h * r; LB.y = G.world.heightAt(LB.x, LB.z); LB.r = r; LB.t = clamp(2.5 + r / 48, 2.8, 6.4); return LB; }
  // The missile: it needs an engine in front of it, in the open, for a moment.
  function seek(dt, w) {
    if (!w.lock || (G.player.adsT ?? 0) < .7 || W.mag[W.cur] <= 0 || reload || swap) { if (W.lock) { W.lock = null; G.bus.emit('lock', { state: 'off' }); } return; } basis(); let best = null, bs = .965;
    for (const e of G.enemies.list) { if (e.dead || !(e.vehicle || e.def?.boss)) continue; tmp.copy(e.pos); tmp.y += e.height * .55; tmp.sub(eye); const d = tmp.length(); if (d > w.range || d < 14) continue; const k = tmp.divideScalar(d).dot(dir) + (W.lock?.e === e ? .012 : 0); if (k > bs) { const h = G.combat.ray(eye, tmp, d - e.radius - 1, { ignore: 'enemy' }); if (h) continue; bs = k; best = e; } }
    if (best !== (W.lock?.e ?? null)) { W.lock = best ? { e: best, k: 0, beep: 0 } : null; G.bus.emit('lock', { state: best ? 'seek' : 'off', e: best }); } const L = W.lock; if (!L) return; const was = L.k; L.k = Math.min(1, L.k + dt / (w.lock * (G.mods.lock ?? 1))); if (L.k >= 1 && was < 1) G.bus.emit('lock', { state: 'on', e: best }); else if (L.k < 1 && (L.beep -= dt) <= 0) { L.beep = .22; G.bus.emit('lock', { state: 'beep', e: best }); }
  }
  // ---- melee, grenades ---------------------------------------------------------------------
  function startMelee() {
    if (meleeT >= 0 || nadeT >= 0 || G.player.st?.mantle) return; cancelReload(); swap = null; meleeT = 0; meleeDone = false; cut = 1 - cut; A.slash = cut; G.bus.emit('melee:swing', { weapon: W.cur }); basis(); // a target just out of reach pulls you in
    const e = target(4.2, .82); if (e) { const p = G.player; tmp.copy(e.pos).sub(p.pos).setY(0); const d = tmp.length() - e.radius; if (d > 1.2) { if (cfg().melee) A.slash = 2; tmp.normalize().multiplyScalar(Math.min(8.5, d * 3.4)); p.vel.x = tmp.x; p.vel.z = tmp.z; } }
  }
  function target(range, cone) { let best = null, bs = -1; for (const e of G.enemies.list ?? []) { if (e.dead) continue; tmp.copy(e.pos); tmp.y += e.height * .5; tmp.sub(eye); const d = tmp.length() - e.radius; if (d > range) continue; const k = tmp.normalize().dot(dir); if (k > (d < 1 ? .3 : cone) && k > bs) { bs = k; best = e; } } return best; }
  function hitMelee() {
    basis(); const M = G.cfg.MELEE; let hit = G.combat.ray(eye, dir, M.range); let e = hit?.kind === 'enemy' ? hit.enemy : null, p = hit?.point; if (!e) { e = target(M.range, .7); if (e) { p = tmp.copy(e.pos).setY(Math.min(eye.y, e.pos.y + e.height * .7)).clone(); } }
    if (e) { const back = e.sq?.home && !e.sq.alert || (Math.sin(e.yaw) * dir.x + Math.cos(e.yaw) * dir.z) < -.4 && !e.sees; G.enemies.damage(e, M.dmg * (back && e.soldier ? 2.5 : 1), { src: 'player', weapon: 'melee', quiet: true, weak: false, point: p, dir: dirs[di = (di + 1) % dirs.length].copy(dir) }); G.fx.impact?.(p, vel.copy(dir).negate(), 'enemy'); G.fx.sparks?.(p, dir, 14); G.director?.shake?.(.22); G.player.punch?.(-.8, .05); }
    else if (hit) { G.fx.impact?.(hit.point, hit.normal, hit.surface ?? 'rock'); G.director?.shake?.(.12); }
    G.bus.emit('melee', { hit: !!(e || hit), enemy: e ?? null, surface: e ? 'enemy' : hit?.surface ?? null });
  }
  function releaseNade() {
    basis(); const p = G.player, D = G.cfg.GRENADE; W.grenades--; tmp.copy(eye).addScaledVector(right, -.18).addScaledVector(up, -.02).addScaledVector(dir, .45); if (G.combat.ray(eye, dir, .6)) tmp.copy(eye); vel.copy(dir).multiplyScalar(D.speed).addScaledVector(up, 3.2); if (p.vel) vel.addScaledVector(p.vel, .6);
    G.combat.throwGrenade(tmp, vel, D.fuse); G.bus.emit('grenade:throw', { pos: tmp.clone(), vel: vel.clone() });
  }

  // ---- frame -------------------------------------------------------------------------------
  function update(dt) {
    const I = G.input, M = I.mouse, P = G.player, st = P.st ?? {}, on = live(), build = G.build?.active === true && G.view === 'fps';
    // visible only while the camera is really behind these eyes
    P.eye(eye); A.visible = P.alive && (G.state.mode === 'play' || G.state.mode === 'paused' || G.state.mode === 'infil') && G.camera.position.distanceToSquared(eye) < 1.2 && (G.view === 'fps');
    if (W.grenades < maxNades()) { nadeRegen += dt; if (nadeRegen * (G.mods.nadeRegen ?? 1) >= G.cfg.GRENADE.regen) { nadeRegen = 0; W.grenades++; G.bus.emit('grenade:ready', { n: W.grenades }); } } else nadeRegen = 0;
    if (W.grenades > maxNades()) W.grenades = maxNades();

    if (dt > 0) {
      if (build !== toolOn && !swap) { cancelReload(); swap = build ? 'tool' : W.cur; }
      if (on && !build) {
        for (let i = 1; i <= 6; i++) if (I.pressed('Digit' + i) && W.slots[i]) { const L = W.slots[i], at = L.indexOf(swap && swap !== 'tool' ? swap : W.cur); W.equip(L[(at + 1) % L.length]); }
        if (I.pressed('KeyQ') && last && has(last)) W.equip(last);
        if (M.wheel && W.owned.length > 1) { const from = W.owned.indexOf(swap && swap !== 'tool' ? swap : W.cur); W.equip(W.owned[(from + Math.sign(M.wheel) + W.owned.length) % W.owned.length]); }
        if (I.pressed('KeyR')) startReload(); if (I.pressed('KeyF')) startMelee();
        if (I.pressed('KeyG') && nadeT < 0 && meleeT < 0 && !swap && W.grenades > 0) { cancelReload(); nadeT = 0; nadeOut = false; }
      }
      // swap: down, change, up
      const heavy = VIEW[swap === 'tool' || toolOn ? 'tool' : W.cur]?.weight ?? 1;
      if (swap) { A.raising = false; A.lower = Math.min(1, A.lower + dt / LOWER); if (A.lower >= 1) { if (swap === 'tool') { toolOn = true; view.show('tool'); } else { toolOn = false; if (swap !== W.cur) take(swap); else view.show(W.cur); } swap = null; A.raising = true; } }
      else if (A.lower > 0) { A.raising = true; A.lower = Math.max(0, A.lower - dt / (.2 + heavy * .11)); }
      A.tool = clamp(A.tool + (toolOn && !swap ? dt : -dt) * 5, 0, 1); if (toolOn && on && M.lp) A.placed = 1; A.placed = Math.max(0, A.placed - dt * 6);
      raise = st.sprint || st.mantle ? (st.tac ? TAC_OUT : SPRINT_OUT) : Math.max(0, raise - dt);

      if (nadeT >= 0) { nadeT += dt / .68; if (!nadeOut && nadeT >= NADE.release) { if (on && I.down('KeyG') && nadeT < NADE.release + .02) nadeT = NADE.release - .001; else { nadeOut = true; releaseNade(); } } if (nadeT >= 1) nadeT = -1; }
      if (meleeT >= 0) { meleeT += dt / (cfg().time ?? G.cfg.MELEE.time); if (!meleeDone && meleeT >= MELEE_HIT) { meleeDone = true; hitMelee(); } if (meleeT >= 1) meleeT = -1; }
      if (!P.alive) { cancelReload(); meleeT = nadeT = -1; }
      if (reload) stepReload(dt);

      // trigger
      const w = cfg(), id = W.cur; run = w.spin ? clamp(run + (hot ? dt / w.spin : -dt / .35), 0, 1) : 1; // `spin` = seconds a heavy open bolt takes to reach full rate; the first round still leaves at once
      const step = 60 / (w.rof * (G.mods.rof ?? 1) * lerp(RUNUP, 1, run)), hold = on && !build && !toolOn && M.l; if (!M.l) dryLock = false; queued -= dt; if (on && !build && M.lp) queued = QUEUE;
      const ready = on && !build && !toolOn && !swap && A.lower < .12 && raise <= 0 && !st.mantle && meleeT < 0 && nadeT < 0 && (!reload || reload.shell);
      A.since += dt; rest += dt; const c0 = cool; cool -= dt; let want = w.auto ? hold : queued > 0;
      if (want && reload?.shell && W.mag[id] > 0) { reload.stop = true; if (reload.phase !== 'load' || !seated) { if (reload.phase !== 'out') { reload.phase = 'out'; reload.t = 0; reload.empty = false; } } if (!w.auto) queued = Math.max(queued, .05); }
      W.firing = hot = false;
      if (w.melee) { if ((hold || queued > 0) && on && !build && !toolOn && !swap && A.lower < .3 && !st.mantle && meleeT < 0 && nadeT < 0) { queued = 0; startMelee(); } }
      else if (want && ready && !reload) { hot = w.auto && W.mag[id] > 0;
        if (W.mag[id] <= 0) { if (canReload()) { if (cool <= 0) startReload(); } else dry(); queued = 0; }
        else if (w.lock && !(W.lock?.k >= 1)) { queued = 0; if (!dryLock) { dryLock = true; G.bus.emit('lock', { state: 'none', e: W.lock?.e ?? null }); } }
        else { if (c0 <= 0 && rest > step) cool = 0; while (cool <= 1e-9 && W.mag[id] > 0) { computeSpread(); shoot(); cool += step; W.firing = true; if (!w.auto) { queued = 0; break; } } }
      }
      if (cool < 0) cool = 0; if (rest > step * 1.6 + .05) burst = Math.max(0, burst - dt * 26); if (rest > .4) burst = 0; else burst = Math.ceil(burst);
      if (autoT > 0 && (autoT -= dt) <= 0 && W.mag[id] <= 0) startReload(); else if (on && !build && W.mag[id] <= 0 && !reload && autoT <= 0 && rest > .5 && !swap && A.lower <= 0 && meleeT < 0 && nadeT < 0 && canReload()) startReload();
      // pump and bolt run on the clock of the shot
      if (workT >= 0) { const len = Math.min(1.1, step * .98); const a = workT; workT += dt / len; const at = w.pump ? .34 : VIEW.longbow.work.eject, snd = w.pump ? CLACK.pump : CLACK.bolt, B1 = w.pump ? .36 : .54, B2 = w.pump ? .62 : .68; if (!clacked && workT >= snd) { clacked = true; G.bus.emit('reload:beat', { weapon: id, name: w.pump ? 'pump' : 'bolt' }); } if (!ejected && a < at && workT >= at) { ejected = true; eject(); if (w.bolt && scoped > .5) P.punch?.(.35, -.02); } if (a < B1 && workT >= B1) view.beat('pumpback', scoped > .5 ? .5 : 1); if (a < B2 && workT >= B2) view.beat('pumpfwd', scoped > .5 ? .5 : 1); if (workT >= 1) workT = -1; }
      bloom = Math.max(0, bloom - dt * (w.hip * (rest < step * 1.2 ? .55 : 3.4) + bloom * 2.2)); A.heat = Math.max(0, A.heat - dt * (rest > .3 ? .2 : .05));
      seek(dt, w); A.trigger = hold && ready && (w.auto ? W.mag[id] > 0 : A.since < .12);
    }
    A.reload = reload && !reload.shell ? rl : null; A.shell = reload?.shell ? sh : null; if (!reload) W.reloading = null; A.work = workT >= 0 ? workT : null; A.locked = W.mag[W.cur] <= 0; A.mag = W.mag[W.cur] ?? 0; A.melee = meleeT >= 0 ? meleeT : null; A.nade = nadeT >= 0 ? nadeT : null;
    if (wisp > 0 && dt > 0) { if (swap || reload || toolOn || !A.visible) wisp = 0; else if (rest > .07 && (wispT -= dt) <= 0) { wispT = .05; wisp -= .055; basis(); place(muzzle, view.muzzle); G.fx.wisp?.(muzzle, dir, Math.min(1, wisp) * (1 - .7 * smoothstep(P.adsT ?? 0, 0, 1))); } } // the barrel breathes out after a burst
    W.heat = A.heat; W.busy = meleeT >= 0 || nadeT >= 0 || rest < .12; computeSpread();
    // glass: past ~85% aim the eye is behind the scope and the overlay takes over
    const w = cfg() ?? CFG.knife; scoped = w.scope && A.visible && !toolOn ? smoothstep(P.adsT ?? 0, .8, .97) : 0; A.scoped = scoped; G.post.set?.('scope', scoped);
    view.update(dt, A);
  }
  G.bus.on('player:spawn', () => { cancelReload(); meleeT = nadeT = -1; swap = null; A.lower = 1; A.raising = true; for (const id of W.owned) { const w = CFG[id]; W.mag[id] = magOf(w); if (w.ammo) W.reserve[w.ammo] = Math.max(W.reserve[w.ammo] ?? 0, Math.min(W.reserveMax(w.ammo), magOf(w) * cost(w) * 2)); } W.grenades = Math.max(W.grenades, 1); });
  W.reset(); return W;
}
