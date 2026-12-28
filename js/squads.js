// How the raiders think. Fireteams of 3-5 share what they know (a squad), and each role has its own brain on top of
// one common way of fighting: get to cover that faces the threat, hide, peek, fire a burst, hide, reload down there,
// and move only while somebody else is shooting. Also: demolition charges, mortar crews and camp garrisons.
//
// Fairness rules live here too: few people may shoot at one player at once, fire starts inaccurate and tightens with
// exposure, running, sliding and shooting back spoil their aim, and everything heavy is announced well ahead.
import * as THREE from 'three';
import { ACTS as A, BOSS, DREDGE, mat4 } from './enemymodels.js';

const { sin, cos, abs, min, max, hypot, atan2, sqrt, PI } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => atan2(sin(a), cos(a)), lerp = (a, b, t) => a + (b - a) * t;
// pref/near/far = fighting distance; hide = seconds down between peeks; bursts per peek; aim = seconds from peek to first shot; turn, shy = how soon he moves on
const ROLE = {
  runner: { pref: 9, near: 3.5, far: 17, hide: [.25, .8], bursts: 2, aim: .30, turn: 9, stay: 2, flank: 1 }, rifleman: { pref: 25, near: 9, far: 44, hide: [.8, 2.0], bursts: 2, aim: .42, turn: 7, stay: 4, flank: .5 },
  sapper: { pref: 13, near: 5, far: 24, hide: [.7, 1.6], bursts: 1, aim: .45, turn: 6, stay: 3, flank: .2 }, marksman: { pref: 62, near: 26, far: 110, hide: [1.2, 2.6], bursts: 1, aim: 1.55, turn: 5, stay: 2, flank: 0 },
  grenadier: { pref: 22, near: 9, far: 40, hide: [.9, 2], bursts: 1, aim: .45, turn: 6, stay: 3, flank: .1 }, heavy: { pref: 17, near: 6, far: 32, hide: [.4, 1.0], bursts: 3, aim: .55, turn: 3.4, stay: 3, flank: 0 },
};
// Two sorts of people. Irregulars spray, take longer to settle, stand in the open more often than is good for them and duck early.
// Soldiers fire short aimed bursts, always look for cover, notice sooner when it is turned, and go round the side.
//   spread, react = factors on error and on time to first shot; settle = how fast aim tightens; burst = rounds more or less;
//   down = how long they stay down between peeks; more = extra bursts per peek; open = chance to
//   do without cover for a while; look = time between looks for better cover; fuss = how carelessly it is chosen; keep = head down under fire above this
const DRILL = {
  irregular: { spread: 1.7, react: 1.3, settle: .6, down: 1.1, more: 0, burst: [0, 5], open: .5, look: 1.6, fuss: 9, wake: 1.3, keep: .55, frag: [18, 9], lob: 3.6 },
  soldier: { spread: .8, react: .8, settle: 1.5, down: .6, more: 1, burst: [-1, 2], open: 0, look: .8, fuss: 2, wake: .35, keep: .8, frag: [11, 6], lob: 2.0 },
};
export const drill = e => e.irregular ? DRILL.irregular : DRILL.soldier;
// Which people in these fireteams (lists of roles) are the n trained ones: a leader per team, then marksmen, then whole teams filled up
// one after another. Light runners come last. Returns the same lists as booleans.
const LEAD = ['rifleman', 'heavy', 'grenadier', 'marksman', 'sapper', 'runner'];
export function enlist(teams, n) {
  const res = teams.map(t => t.map(() => false)), take = (t, i) => { if (n > 0 && i >= 0 && !res[t][i]) { res[t][i] = true; n--; } }, rush = m => m.every(r => r === 'runner') ? 1 : 0, order = teams.map((m, t) => t).sort((a, b) => rush(teams[a]) - rush(teams[b]) || a - b);
  for (const t of order) if (!rush(teams[t])) take(t, teams[t].indexOf(LEAD.find(r => teams[t].includes(r)))); for (const t of order) teams[t].forEach((r, i) => { if (r === 'marksman') take(t, i); });
  for (const light of [false, true]) for (const t of order) teams[t].forEach((r, i) => { if ((r === 'runner') === light) take(t, i); }); return res;
}
const MUZZLE = { runner: 'enemy_smg', sapper: 'enemy_smg', rifleman: 'enemy', grenadier: 'enemy', marksman: 'enemy_sniper', heavy: 'enemy_lmg' };
export const FRAG_SPLASH = 5.01; // a thrown grenade travels as a shell; this odd radius tells joined clients which it is
const WANT = { transmitter: .42, turret: .5, mortar: .5, tesla: .55, generator: .7, core: .9, assembler: .8, lab: .85, chest: 1.3, cannon: .5, turbine: .65, refinery: .7, hall: .75, terminal: .7, depot: .9, station: .9, solar: 1.1, pylon: .8, warehouse: 1.1 };

export function createSquads(X) {
  const { G, C, nav, list, now, rnd, emit, fx, state, over, shake } = X, V = () => new THREE.Vector3(), v1 = V(), v2 = V(), v3 = V(), out = { x: 0, z: 0, ent: null, ok: false, vault: false }, found = [], squads = [], charges = [], shooters = new Map(), camps = new Map(), cleared = new Set();
  let uid = 0, chargeId = 0, barkAt = -9, coverBudget = 0;
  const wave = () => G.state.wave | 0, hunting = () => G.state.mode === 'play' || G.state.mode === 'paused', players = () => G.players.list, count = p => shooters.get(p) ?? 0;
  const inView = (p, e) => { const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, l = hypot(dx, dz) || 1; return (-sin(p.yaw) * dx - cos(p.yaw) * dz) / l > .42 && !(p.local && G.view === 'tactical'); };
  const mayShoot = (e, p) => count(p) < (inView(p, e) ? wave() < 5 ? 3 : 4 : 2);
  const yawTo = (e, x, z) => atan2(-(x - e.pos.x), -(z - e.pos.z)), ease = (e, k, to, dt, r) => { e[k] += (to - e[k]) * min(1, dt * r); };
  const turn = (e, yaw, dt, k = 1) => { const r = (ROLE[e.type]?.turn ?? 1) * k * dt; e.yaw = wrap(e.yaw + clamp(wrap(yaw - e.yaw), -r, r)); };
  const reach = (e, ent) => ent && ent.hp > 0 && G.factory.entities.has(ent.id) ? nav.distTo(ent, e.pos.x, e.pos.z) - .4 : 1e9;
  const chestY = p => p.pos.y + (p.st?.crouch || p.st?.slide ? .8 : 1.2), entY = t => t.gy !== undefined ? t.gy : nav.height(t.cx, t.cz) + min(t.def.height ?? 2, 2.4) * .55;
  function bark(e, kind) { if (now() - barkAt < .9 || now() - (e.sq?.barkAt ?? -9) < 2.5) return; barkAt = now(); if (e.sq) e.sq.barkAt = barkAt; emit('enemy:bark', { enemy: e, kind }); }

  // ---- legs ---------------------------------------------------------------------------------------------------------
  const steer = (e, x, z) => { e.wx = x; e.wz = z; };
  const toward = (e, x, z, sp) => { const dx = x - e.pos.x, dz = z - e.pos.z, l = hypot(dx, dz); l < .05 ? steer(e, 0, 0) : steer(e, dx / l * sp, dz / l * sp); return l; };
  function follow(e, goal, sp, fallback) {
    if (e.navT < now()) { e.navT = now() + .12 + rnd() * .08; nav.follow(nav.use(goal), e.pos.x, e.pos.z, out); e.gok = out.ok; e.be = out.ent; if (out.ok) { e.gx = out.x; e.gz = out.z; } }
    const f = fallback ?? G.world.corePos; if (!e.gok) { e.gx = f?.x ?? 0; e.gz = f?.z ?? 0; } return toward(e, e.gx, e.gz, sp);
  }
  // Walk to a nearby spot round obstacles. Returns the distance left, or -1 when there is no way.
  function travel(e, x, z, sp) {
    const d = hypot(x - e.pos.x, z - e.pos.z); if (d < .12) { steer(e, 0, 0); return d; }
    if (abs(e.rx - x) + abs(e.rz - z) > .3 || e.rT < now()) { const r = nav.route(e.pos.x, e.pos.z, x, z); if (r === null) { e.route = null; return -1; } if (r) { e.route = r; e.ri = 0; e.rx = x; e.rz = z; e.rT = now() + 2 + rnd(); } }
    const r = e.route; if (!r) { toward(e, x, z, sp); return d; } while (e.ri < r.length - 2 && hypot(r[e.ri] - e.pos.x, r[e.ri + 1] - e.pos.z) < .6) e.ri += 2; toward(e, r[e.ri], r[e.ri + 1], e.ri >= r.length - 2 ? min(sp, .6 + d * 3.2) : sp); return d;
  }
  const faceMove = (e, dt) => { if (hypot(e.vel.x, e.vel.z) > .5) turn(e, atan2(-e.vel.x, -e.vel.z), dt); };

  // ---- guns ---------------------------------------------------------------------------------------------------------
  function aimAt(e, x, y, z, k = 1) { const dx = x - e.pos.x, dz = z - e.pos.z; e.aimY = wrap(e.aimY + wrap(atan2(-dx, -dz) - e.aimY) * k); e.aimP += (atan2(y - (e.pos.y + 1.45 - e.crouch * .45), hypot(dx, dz)) - e.aimP) * k; }
  function track(e, x, y, z, speed, dt) { const dx = x - e.tx, dy = y - e.ty, dz = z - e.tz, l = sqrt(dx * dx + dy * dy + dz * dz), k = l > 16 ? 1 : min(1, speed * dt / (l || 1)); e.tx += dx * k; e.ty += dy * k; e.tz += dz * k; aimAt(e, e.tx, e.ty, e.tz, min(1, dt * 14)); }
  function shoot(e, p) { // at a player, or at a building: rifle rounds do little to steel, and less to the core
    const K = drill(e), S = e.def.spread, ps = p ? hypot(p.vel.x, p.vel.z) : 0, ease = wave() < 3 ? 1.35 : 1, deg = (lerp(S[0], S[1], e.expo) * (1 + ps * .07) + e.supp * 2.4 + hypot(e.vel.x, e.vel.z) * .3 + (p?.st?.slide ? 2 : 0) + (p && !inView(p, e) ? 1 : 0)) * ease * K.spread * (e.elite ? .8 : 1);
    v1.set(e.mz[0], e.mz[1], e.mz[2]); v2.set(e.tx, e.ty, e.tz).sub(v1).normalize(); const s = deg * PI / 180, a = rnd() * 6.283, r = sqrt(rnd()) * s; v3.set(-v2.z, 0, v2.x).normalize(); v2.addScaledVector(v3, cos(a) * r); v2.y += sin(a) * r * .8; v2.normalize();
    G.combat.enemyShot({ pos: v1, dir: v2, speed: e.type === 'marksman' ? 170 : 105, dmg: (e.type === 'sapper' || e.type === 'grenadier' ? e.shotDmg : e.dmg) * (p ? 1 : e.onCore ? .25 : .55), kind: 'bolt' }); e.rec = 1; e.mag--; fx('muzzle', v1, v2, MUZZLE[e.type] ?? 'enemy'); emit('enemy:shot', { enemy: e, kind: 'bolt', pos: v1.clone() });
  }
  // Work the trigger at a player (p) or a point. Returns true while busy aiming or firing.
  function trigger(e, dt, x, y, z, p) {
    const R = ROLE[e.type], sniper = e.type === 'marksman';
    if (e.fs === 0) {
      if (e.mag <= 0 || e.cd > 0 || (p && !mayShoot(e, p))) { track(e, x, y, z, 12, dt); return false; }
      e.fs = 1; const late = max(0, 4 - wave()) * .12; e.ft = R.aim * (.85 + rnd() * .4) * drill(e).react + late + (p && !inView(p, e) ? .4 : 0); e.fl = e.ft; e.tx = x + (rnd() - .5) * 2.2; e.ty = y + (rnd() - .3) * .8; e.tz = z + (rnd() - .5) * 2.2; if (p) shooters.set(p, count(p) + 1); if (sniper) emit('enemy:telegraph', { enemy: e, kind: 'scope', time: e.ft }); else if (p && !inView(p, e)) emit('enemy:telegraph', { enemy: e, kind: 'aim', time: e.ft });
    }
    if (e.fs === 1) { track(e, x, y, z, sniper ? 7 + e.expo * 6 : 11, dt); if ((e.ft -= dt) <= 0) { e.fs = 2; const b = drill(e).burst; e.shots = min(e.mag, sniper ? e.def.burst : max(2, e.def.burst + b[0] + (rnd() * b[1] | 0))); e.shotT = 0; } return true; }
    if (p) { const l = hypot(x - e.pos.x, z - e.pos.z) / 105 * .8; track(e, x + p.vel.x * l, y, z + p.vel.z * l, 3 + e.expo * 4, dt); } else track(e, x, y, z, 8, dt);
    e.shotT -= dt; let n = 0; while (e.shotT <= 0 && e.shots > 0 && n++ < 3) { shoot(e, p); e.shots--; e.shotT += e.type === 'sapper' || e.type === 'grenadier' ? .11 : min(e.def.rate, .2); } if (e.shots <= 0 || e.mag <= 0) { e.fs = 0; e.cd = e.def.burstGap * (.7 + rnd() * .6); e.fired++; } return true;
  }
  const reload = e => { state(e, A.RELOAD, e.def.reload ?? 2.2); e.fs = 0; bark(e, 'reload'); };

  // ---- cover ----------------------------------------------------------------------------------------------------------
  // Best spot behind something solid as seen from (tx,tz), searched round (ox,oz). bias = angle round the threat we would like.
  function findCover(e, tx, ty, tz, ox, oz, R, pref, bias = null) {
    const fuss = drill(e).fuss; if (coverBudget-- <= 0) return undefined; found.length = 0; G.world.cover?.(ox, oz, R, found); let best = null, bs = 1e9; const tops = [];
    const consider = (cx, cz, hw, hd, h, round) => {
      let ux = cx - tx, uz = cz - tz; const td = hypot(ux, uz) || 1; ux /= td; uz /= td; if (td < 3) return; const D = round ? hw : abs(ux) * hw + abs(uz) * hd, L = round ? hw : abs(uz) * hw + abs(ux) * hd, low = h < 1.45, side = (e.id & 1 ? 1 : -1), x0 = cx + ux * (D + .55), z0 = cz + uz * (D + .55);
      for (const s of low ? [0] : [side, -side]) {
        const lat = s * max(0, L - .42), x = x0 - uz * lat, z = z0 + ux * lat, d = hypot(x - e.pos.x, z - e.pos.z), ds = hypot(x - tx, z - tz); if (nav.blocked(x, z) || nav.entAt(x, z)) continue;
        let sc = d * .9 + abs(ds - pref) * .8 + (low ? 0 : 1.2) + rnd() * fuss + (s === -side ? .8 : 0); if (bias !== null) sc += abs(wrap(atan2(x - tx, z - tz) - bias)) * 14; for (const q of list) if (q !== e && q.cv && hypot(q.cv.x - x, q.cv.z - z) < 1.3) sc += 30; if (e.cv && hypot(e.cv.x - x, e.cv.z - z) < 1.2) sc += 6; if (sc < bs + 14) tops.push({ sc, x, z, px: x - uz * s * .95, pz: z + ux * s * .95, low, side: -s, h }); if (sc < bs) bs = sc;
      }
    };
    for (const c of found) if (c.h > .7) consider(c.x, c.z, c.r, c.r, c.h, true); for (const b of nav.worthy) { if (b.hp <= 0 || (b.def.height ?? 2) < .85) continue; if (abs(b.cx - ox) < R && abs(b.cz - oz) < R) consider(b.cx, b.cz, b.w / 2, b.d / 2, b.def.height ?? 2, false); }
    tops.sort((a, b) => a.sc - b.sc); for (let i = 0; i < min(4, tops.length); i++) { const c = tops[i], g = nav.height(c.x, c.z); if (nav.sees(c.x, g + .75, c.z, tx, ty, tz)) continue; if (!nav.sees(c.px, g + 1.5, c.pz, tx, ty, tz)) { if (!best) best = c; continue; } best = c; break; } return best;
  }

  // ---- the common firefight ----------------------------------------------------------------------------------------------
  function fight(e, dt, p, o = {}) {
    const R = ROLE[e.type], K = drill(e), sq = e.sq, d = e.td, px = p.pos.x, pz = p.pos.z, py = chestY(p), sp = e.speed, hurt = e.hp < e.maxHp * .4, pref = o.pref ?? (hurt ? min(R.far, R.pref * 1.5) : sq?.push > now() && R.pref < 30 ? max(5, R.pref * .4) : R.pref); let mode = e.job;
    if (e.st === A.RELOAD) { e.aim = 0; e.crouch = 1; e.lean = 0; if (e.cv && hypot(e.cv.x - e.pos.x, e.cv.z - e.pos.z) > .5) { travel(e, e.cv.x, e.cv.z, sp * .8); e.crouch = .35; } else steer(e, 0, 0); turn(e, yawTo(e, px, pz), dt); if (over(e)) { e.mag = e.def.mag; state(e, A.MOVE, 1); } return; }
    if (e.mag <= 0 && mode !== 'move') { reload(e); return; }
    if (e.supp > K.keep && e.job === 'peek' && rnd() < dt * 5) { e.job = 'hide'; e.jobT = R.hide[1] * (.8 + rnd() * .5); e.fs = 0; }
    // a spot goes bad when the threat walks round it, or after a few peeks
    const stale = e.cv && (e.cvT < now()) && (e.cvT = now() + K.wake, nav.sees(e.cv.x, nav.height(e.cv.x, e.cv.z) + .75, e.cv.z, px, py, pz) || abs(hypot(e.cv.x - px, e.cv.z - pz) - pref) > max(12, pref * .6)); const mover = !sq || sq.mover === e || sq.members.length < 3 || e.type === 'runner' || hurt;
    if ((!e.cv || stale || (e.fired >= R.stay && mover)) && e.job !== 'move' && e.fs === 0 && e.lookT < now()) {
      if (!hurt && e.supp < K.keep && rnd() < K.open) { e.cv = null; e.job = 'open'; e.lookT = now() + 2.5 + rnd() * 3.5; } else { // thinks he can do without: a few seconds in the open
      const fl = e.flank && sq ? sq.dir + e.flank * 1.25 : null, ox = fl !== null ? px + sin(fl) * pref : lerp(e.pos.x, px, clamp((d - pref) / d, -.3, .5)), oz = fl !== null ? pz + cos(fl) * pref : lerp(e.pos.z, pz, clamp((d - pref) / d, -.3, .5)), c = findCover(e, px, py, pz, ox, oz, 17, pref, fl);
      if (c !== undefined) { e.lookT = now() + (1.1 + rnd()) * K.look; if (c) { e.cv = c; e.job = 'move'; e.jobT = 7; e.fired = 0; if (e.flank) bark(e, 'flank'); } else if (stale) e.cv = null; } }
    }
    if (e.job === 'move' && e.cv) { // run for it; fire on the move only when it is far and nobody covers
      const left = travel(e, e.cv.x, e.cv.z, sp); if (left < 0 || (e.jobT -= dt) < 0) { e.cv = null; e.job = 'open'; e.lookT = now() + .6; return; } e.lean = 0; e.sprint = left > 3 && !(e.type === 'heavy'); e.crouch = left < 1.6 ? .7 : 0; e.aim = 0; e.fs = 0; left > 1.2 ? faceMove(e, dt) : turn(e, yawTo(e, px, pz), dt);
      if (e.type === 'runner' && e.sprint && left > 3.2 && left < 5 && e.cd2 <= 0 && hypot(e.vel.x, e.vel.z) > 5) { state(e, A.SLIDE, .62); e.cd2 = 4 + rnd() * 3; } if (left < .32) { e.job = 'hide'; e.jobT = R.hide[0] + rnd() * .4; } return;
    }
    if (e.cv && (e.job === 'hide' || e.job === 'peek')) {
      const c = e.cv; turn(e, yawTo(e, px, pz), dt, 1.3);
      if (e.job === 'hide') { travel(e, c.x, c.z, 2.4); e.crouch = 1; e.lean = 0; ease(e, 'aim', 0, dt, 8); e.fs = 0; if (e.mag < e.def.mag * .3) { reload(e); return; } if ((e.jobT -= dt) <= 0 && e.supp < .8 && !(e.irregular && sq?.shaken > now() && rnd() > dt * .3)) { e.job = 'peek'; e.jobT = 3.4 + rnd() * 1.4; e.peeks = 0; e.fired0 = e.fired; } return; }
      c.low ? travel(e, c.x, c.z, 2) : travel(e, lerp(c.x, c.px, .62), lerp(c.z, c.pz, .62), 2.2); e.crouch = c.low ? (c.h > 1.15 ? .12 : .45) : .25; e.lean = c.low ? 0 : c.side; e.aim = 1; const ready = hypot(e.vel.x, e.vel.z) < 1.2;
      if (e.sees || now() - e.lostAt < 1.1) { if (ready || e.fs) trigger(e, dt, e.sees ? px : e.lx, py, e.sees ? pz : e.lz, p); else track(e, px, py, pz, 12, dt); } else { track(e, e.lx, py, e.lz, 6, dt); if (now() - e.lostAt > 1.8) { e.fired = 9; e.jobT = -9; } } // nothing to see from here: find a better spot
      if ((e.jobT -= dt) <= 0 || (e.fs === 0 && (e.fired - e.fired0 >= R.bursts + (R.bursts > 1 ? K.more : 0) || now() - e.hurtAt < .25))) { if (e.fs === 0 || e.jobT < -1.2) { e.job = 'hide'; e.jobT = (R.hide[0] + rnd() * (R.hide[1] - R.hide[0])) * K.down + (hurt ? 1 : 0); e.fs = 0; } } return;
    }
    // no cover worth having: keep moving sideways, kneel now and then, shoot
    e.job = 'open'; if ((e.sideT -= dt) < 0 || e.touch) { e.sideT = 1.2 + rnd() * 1.8; if (rnd() < .6 || e.touch) e.side *= -1; e.kneel = rnd() < .35 && e.type !== 'runner'; }
    const ux = (px - e.pos.x) / (d || 1), uz = (pz - e.pos.z) / (d || 1), k = d > R.far ? 1 : d > pref + 4 ? .7 : d < R.near ? -1 : d < pref - 5 ? -.45 : 0, busy = e.fs > 0, m = busy ? (e.type === 'runner' ? .55 : .25) : .8, s = e.kneel ? 0 : .7;
    if (!e.sees && !busy) { follow(e, p, sp * .9, p.pos); e.aim = d < 30 ? .6 : 0; e.crouch = 0; faceMove(e, dt); track(e, px, py, pz, 6, dt); return; }
    steer(e, (ux * k - uz * e.side * s) * sp * m, (uz * k + ux * e.side * s) * sp * m); e.sprint = false; e.lean = 0; e.crouch = e.kneel ? 1 : .12; e.aim = 1; turn(e, atan2(-ux, -uz), dt); trigger(e, dt, px, py, pz, p);
  }

  // Shoot up a building from a little way off, kneeling.
  function shootAt(e, dt, t) { e.onCore = t.type === 'core'; const d = hypot(t.cx - e.pos.x, t.cz - e.pos.z); e.job = 'go'; e.cv = null; if (e.st === A.RELOAD) { steer(e, 0, 0); e.crouch = 1; e.aim = 0; if (over(e)) { e.mag = e.def.mag; state(e, A.MOVE, 1); } return; } if (e.mag <= 0) return reload(e); const near = min(18, e.def.range * .5); d > near + 3 && e.fs === 0 ? follow(e, e.mind === 'core' ? 'core' : 'site', e.speed * .7) : steer(e, 0, 0); turn(e, yawTo(e, t.cx, t.cz), dt); e.aim = 1; e.crouch = d > near + 3 ? 0 : (e.id % 3 ? 1 : 0); trigger(e, dt, t.cx, entY(t), t.cz, null); }
  function advance(e, dt, p) { // nobody to fight yet: move on the objective
    const T = e.sq?.target; if (T) { // sent for one building, far from everything the flow fields know
      e.job = 'go'; e.cv = null; e.fs = 0; e.lean = 0; e.crouch = 0; ease(e, 'aim', 0, dt, 4); if (!(T.hp > 0) || !G.factory.entities.has(T.id)) { steer(e, 0, 0); return null; } const cut = e.type === 'sapper', r = reach(e, T); e.be = T; e.gok = true; if (r > (cut ? 1.2 : 6 + e.id % 3)) { const a = atan2(e.pos.x - T.cx, e.pos.z - T.cz), x = T.cx + sin(a) * (T.w / 2 + .9), z = T.cz + cos(a) * (T.d / 2 + .9); if (travel(e, x, z, e.speed * .9) < 0) toward(e, x, z, e.speed * .7); e.sprint = r > 12; faceMove(e, dt); } else steer(e, 0, 0); return r < (cut ? 1.5 : 9) ? T : null; }
    e.job = 'go'; e.cv = null; e.fs = 0; e.lean = 0; e.crouch = 0; ease(e, 'aim', 0, dt, 4); const far = !e.contact || now() - e.contact > 6, goal = e.mind === 'core' ? 'core' : p && e.mind === 'hunt' && e.td < 115 ? p : e.type === 'sapper' ? 'any' : 'site';
    follow(e, goal, e.speed * (far ? .92 : .75), goal === p ? p.pos : undefined); e.sprint = far && e.type !== 'heavy' && e.type !== 'grenadier'; const w = sin(now() * .5 + e.id * 1.9) * .22, x = e.wx, z = e.wz; e.wx = x - z * w; e.wz = z + x * w; faceMove(e, dt); if (e.mag < e.def.mag * .5 && e.st === A.MOVE && far) e.mag = e.def.mag;
    if (e.be && reach(e, e.be) < (e.type === 'sapper' ? 1.5 : 9)) return e.be; return null;
  }

  // ---- roles ------------------------------------------------------------------------------------------------------------
  function grunt(e, dt, p, sq) { // runner and rifleman, and anyone defending himself
    if (e.st === A.THROW) { steer(e, 0, 0); e.aim = 0; e.crouch = 0; e.lean = 0; turn(e, yawTo(e, e.nx, e.nz), dt); if (!e.done && e.stK > .5) { e.done = true; v1.set(e.pos.x - sin(e.yaw) * .4, e.pos.y + 1.9, e.pos.z - cos(e.yaw) * .4); v2.set(e.nx, (p && p.pos.y > nav.height(p.pos.x, p.pos.z) + 1.5 ? p.pos.y : nav.height(e.nx, e.nz)) + .1, e.nz); const q = G.combat.enemyShot({ pos: v1, target: v2, dmg: e.def.grenade ?? 80, kind: 'shell', splash: FRAG_SPLASH }); if (q) { q.kind = 'frag'; emit('enemy:grenade', { enemy: e, pos: v2.clone(), target: v2.clone(), time: max(.5, q.life - 2) }); } } if (over(e)) state(e, A.MOVE, 1); return; }
    if (e.st === A.SIGNAL) { steer(e, 0, 0); if (over(e)) state(e, A.MOVE, 1); return; }
    const t = e.te, fightP = p && (e.sees || now() - e.lostAt < 5) && (e.mind !== 'raid' || e.td < 34);
    if (fightP) { // smoke him out when he sits still behind something
      if (e.type === 'rifleman' && e.st === A.MOVE && sq && sq.fragAt < now() && e.td > 9 && e.td < 28 && sq.camp > 2.6 && e.job !== 'move' && now() - e.born > 4) { const near = list.some(q => q !== e && !q.dead && hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < 6); if (!near) { const K = drill(e); sq.fragAt = now() + K.frag[0] + rnd() * K.frag[1]; e.nx = p.pos.x + (rnd() - .5) * K.lob; e.nz = p.pos.z + (rnd() - .5) * K.lob; e.fs = 0; state(e, A.THROW, 1.15); bark(e, 'grenade'); return; } }
      fight(e, dt, p); return;
    }
    const b = e.be && reach(e, e.be) < 9 && e.gok ? e.be : e.seesT && (!p || e.mind !== 'hunt') && (e.mind !== 'core' || t?.type === 'core') ? t : null; if (b && hypot(b.cx - e.pos.x, b.cz - e.pos.z) < e.def.range * .8) { shootAt(e, dt, b); return; }
    if (e.st === A.RELOAD) { if (over(e)) { e.mag = e.def.mag; state(e, A.MOVE, 1); } e.crouch = .3; steer(e, 0, 0); return; } advance(e, dt, p);
  }
  const ROLES = {
    runner: grunt, rifleman: grunt,
    heavy(e, dt, p, sq) { if (e.job === 'move' && e.sprint) e.sprint = false; grunt(e, dt, p, sq); e.sprint = false; },
    marksman(e, dt, p, sq) {
      if (!p || (e.mind === 'raid' && !e.sees)) return grunt(e, dt, p, sq); if (e.st === A.RELOAD || e.td < 24) return fight(e, dt, p, { pref: 34 });
      if (e.sees && e.td < e.def.range * .8) { fight(e, dt, p); if (e.fs === 1) { const k = 1 - e.ft / (e.fl || 1); e.scope = k; } else e.scope = 0; return; } e.scope = 0; if (now() - e.lostAt < 3 && e.cv) return fight(e, dt, p); advance(e, dt, p);
    },
    sapper(e, dt, p, sq) {
      if (p && e.sees && e.td < (now() - e.hurtAt < 3 ? 22 : 9) && e.st !== A.PLANT) { if (e.st === A.SAW) state(e, A.MOVE, 1); return fight(e, dt, p); }
      if (e.st === A.PLANT) { steer(e, 0, 0); e.aim = 0; const t = e.hitEnt; if (t) turn(e, yawTo(e, t.cx, t.cz), dt); if (over(e)) { if (t && t.hp > 0) charge(e, t); state(e, A.MOVE, 1); e.cd3 = 13 + rnd() * 5; e.back = now() + 4.5; } return; }
      if (now() < (e.back ?? 0) && e.st === A.MOVE) { // clear of the blast, face it, wait
        const c = e.chg; if (c && charges.includes(c)) { const d = hypot(c.pos.x - e.pos.x, c.pos.z - e.pos.z); if (d < 7.5) { toward(e, e.pos.x + (e.pos.x - c.pos.x) * 3, e.pos.z + (e.pos.z - c.pos.z) * 3, e.speed); e.sprint = true; faceMove(e, dt); } else { steer(e, 0, 0); e.crouch = 1; turn(e, yawTo(e, c.pos.x, c.pos.z), dt); } return; }
      }
      const t = advance(e, dt, null); if (!t || reach(e, t) > 1.5) { if (e.st === A.SAW) state(e, A.MOVE, 1); return; } steer(e, 0, 0); e.sprint = false; turn(e, yawTo(e, t.cx, t.cz), dt);
      if (e.cd3 <= 0 && t.hp > 120) { e.hitEnt = t; state(e, A.PLANT, 1.7); bark(e, 'push'); emit('enemy:telegraph', { enemy: e, kind: 'plant', time: 1.7 }); return; }
      if (e.st !== A.SAW) state(e, A.SAW, 1e9); if ((e.shotT -= dt) <= 0) { e.shotT = e.def.rate; X.bite(t, e.dmg); emit('enemy:saw', { enemy: e, ent: t }); } if ((e.fxT -= dt) < 0) { e.fxT = .06; v1.set(e.pos.x - sin(e.yaw) * .95 + cos(e.yaw) * .1, e.pos.y + 1.05, e.pos.z - cos(e.yaw) * .95 - sin(e.yaw) * .1); fx('sparks', v1, v2.set(sin(e.yaw) + rnd() - .5, .9, cos(e.yaw) + rnd() - .5), 5); }
    },
    grenadier(e, dt, p, sq) {
      const close = p && e.sees && e.td < 13, t = e.te && e.te.hp > 0 ? e.te : null, d = t ? hypot(t.cx - e.pos.x, t.cz - e.pos.z) : 1e9;
      if (e.tube) { // crew the mortar
        steer(e, 0, 0); e.aim = 0; if (close || !t || d > e.def.range + 6) { e.tube = false; state(e, A.MOVE, 1); return; } if (e.st === A.DEPLOY) { if (over(e)) { state(e, A.MORTAR, e.def.rate); aimMortar(e, t, p); } return; }
        if (e.st === A.MORTAR) { if (!e.done && e.stK > .34) { e.done = true; v1.set(e.pos.x - sin(e.yaw) * .8, e.pos.y + 1.0, e.pos.z - cos(e.yaw) * .8); v2.set(e.tx, e.ty, e.tz); G.combat.enemyShot({ pos: v1, target: v2, dmg: e.dmg, kind: 'shell', splash: e.def.splash }); fx('muzzle', v1, v3.set(-sin(e.yaw) * .4, .9, -cos(e.yaw) * .4), 'enemy_mortar'); emit('enemy:shot', { enemy: e, kind: 'shell', pos: v1.clone() }); } if (over(e)) { state(e, A.MORTAR, e.def.rate * (.9 + rnd() * .2)); aimMortar(e, t, p); } return; } state(e, A.MORTAR, e.def.rate); return;
      }
      if (close || (p && e.sees && e.td < 26 && now() - e.hurtAt < 4)) return fight(e, dt, p); if (t && d < e.def.range * (.72 + e.seed * .15) && d > 12 && e.st === A.MOVE) { e.tube = true; e.crouch = 1; e.yaw = yawTo(e, t.cx, t.cz); state(e, A.DEPLOY, 1.9); emit('enemy:telegraph', { enemy: e, kind: 'mortar', time: 1.9 }); steer(e, 0, 0); return; } if (e.st === A.RELOAD && over(e)) { e.mag = e.def.mag; state(e, A.MOVE, 1); } advance(e, dt, null);
    },
  };
  function aimMortar(e, t, p) { const still = p && e.td > 14 && e.td < e.def.range && hypot(p.vel.x, p.vel.z) < 1 && rnd() < .3, a = rnd() * 6.283, r = sqrt(rnd()) * 2.4; e.tx = (still ? p.pos.x : t.cx) + cos(a) * r; e.tz = (still ? p.pos.z : t.cz) + sin(a) * r; e.ty = nav.height(e.tx, e.tz) + .1; e.yaw = yawTo(e, e.tx, e.tz); emit('enemy:telegraph', { enemy: e, kind: 'shell', time: e.sD * .34, pos: V().set(e.tx, e.ty, e.tz) }); }

  // ---- demolition charges ---------------------------------------------------------------------------------------------------
  function charge(e, t) { const x = clamp(e.pos.x, t.cx - t.w / 2, t.cx + t.w / 2), z = clamp(e.pos.z, t.cz - t.d / 2, t.cz + t.d / 2), dx = e.pos.x - x, dz = e.pos.z - z, l = hypot(dx, dz) || 1, c = { id: -(++chargeId), type: 'charge', isCharge: true, def: { name: 'Charge', score: 75, scrap: 0, hp: 20 }, pos: V().set(x + dx / l * .22, nav.height(e.pos.x, e.pos.z), z + dz / l * .22), vel: V(), yaw: atan2(-dx, -dz) + PI, hp: 20, maxHp: 20, height: .3, radius: .2, owner: e, t: e.def.fuse, dmg: e.def.charge * (e.dmg / e.def.dmg) * (t.type === 'core' ? .5 : 1), r: e.def.splash, dead: false }; charges.push(c); e.chg = c; emit('enemy:telegraph', { enemy: e, kind: 'charge', time: c.t, pos: c.pos.clone() }); }
  function defuse(c, by) { const i = charges.indexOf(c); if (i < 0) return; charges.splice(i, 1); c.dead = true; fx('sparks', c.pos, v2.set(0, 1, 0), 8); if (by !== undefined && G.auth !== false && by === (G.players.localId ?? 1)) G.streaks?.add?.(c.def.score, 'Charge defused', 'bonus'); emit('enemy:defuse', { pos: c.pos.clone(), by }); }
  function tickCharges(dt) { for (let i = charges.length - 1; i >= 0; i--) { const c = charges[i]; if (G.auth === false) { c.t = max(0, c.t - dt); continue; } if (c.owner?.dead) { defuse(c, c.owner.killedBy); continue; } if ((c.t -= dt) <= 0) { charges.splice(i, 1); c.dead = true; v1.copy(c.pos); v1.y += .3; G.combat.explode(v1.clone(), c.r, c.dmg, { src: 'enemy', kind: 'charge' }); } } }

  // ---- squads -----------------------------------------------------------------------------------------------------------------
  function makeSquad(kind, mind, o = {}) { const s = { id: ++uid, kind, mind, members: [], t: rnd() * .3, mover: null, moverT: 0, push: 0, fragAt: now() + 7 + rnd() * 6, barkAt: -9, dir: 0, camp: 0, still: null, alert: kind !== 'guard', lead: null, shaken: 0, flankAt: 0, ...o };
    squads.push(s); return s; }
  function brief(s, dt) {
    if ((s.t -= dt) > 0) return; const step = .28 - s.t; s.t = .28; for (let i = s.members.length - 1; i >= 0; i--) if (s.members[i].dead) s.members.splice(i, 1); const M = s.members; if (!M.length || M[0].vehicle) return;
    if (s.lead?.dead) { s.lead = null; if (!M.some(e => !e.irregular)) { s.shaken = now() + 9; s.push = 0; for (const e of M) { e.supp = 1; e.flank = 0; e.cvT = 0; } bark(M[0], 'down'); } } s.lead ??= M.find(e => !e.irregular && e.type === 'rifleman') ?? M.find(e => !e.irregular) ?? null; // irregulars who lose the soldier leading them go to ground for a while
    let x = 0, z = 0, contact = null; for (const e of M) { x += e.pos.x; z += e.pos.z; if (e.sees && e.tp) contact = e; } x /= M.length; z /= M.length; const p = contact?.tp ?? M[0].tp;
    if (!p || !s.alert) { s.camp = 0; return; } if (contact) for (const e of M) { if (e.tp === p) { e.lx = p.pos.x; e.lz = p.pos.z; e.contact = now(); if (now() - e.lostAt > 1 && !e.sees) e.lostAt = max(e.lostAt, now() - 2.5); } } s.dir = atan2(x - p.pos.x, z - p.pos.z);
    if (!s.still || hypot(s.still.x - p.pos.x, s.still.z - p.pos.z) > 3) { s.still = { x: p.pos.x, z: p.pos.z }; s.camp = 0; } else if (contact || s.members.some(e => now() - e.lostAt < 6)) s.camp += step;
    if (now() > s.moverT) { s.moverT = now() + 2.2 + rnd() * 1.6; const c = M.filter(e => e !== s.mover && e.st === A.MOVE); s.mover = c[rnd() * c.length | 0] ?? null; }
    if (contact && now() > s.flankAt && now() > s.shaken && M.length >= 2) { // go round the side: led by a soldier often and in strength, on their own now and then
      s.flankAt = now() + (s.lead ? 13 : 24) + rnd() * 6; for (const e of M) e.flank = 0; const c = M.filter(e => ROLE[e.type].flank > .4 && e !== s.lead).sort((a, b) => (a.irregular ? 1 : 0) - (b.irregular ? 1 : 0) || ROLE[b.type].flank - ROLE[a.type].flank), n = s.lead ? max(1, Math.round(M.length * .45)) : rnd() < .4 ? 1 : 0, side = s.side = s.side ? -s.side : rnd() < .5 ? 1 : -1; for (let i = 0; i < min(n, c.length); i++) { c[i].flank = side; c[i].lookT = 0; if (!c[i].irregular) c[i].fired = 9; } const lead = s.lead && !s.lead.flank && s.lead.job !== 'move' && s.lead.st === A.MOVE ? s.lead : null; if (n && lead && lead.td > 14 && !lead.sees) state(lead, A.SIGNAL, .9); bark(contact, 'spotted'); }
    const loading = p.local ? G.weapons?.reloading != null : p.reloading; if (loading && contact && now() > (s.pushAt ?? 0) && contact.td < 26 && wave() > 2 && now() > s.shaken) { s.push = now() + 3.2; s.pushAt = now() + 9; for (const e of M) if (e.type === 'runner' || rnd() < (e.irregular ? .25 : .55)) { e.lookT = 0; e.fired = 9; } bark(contact, 'push'); }
  }

  // ---- camp garrisons ---------------------------------------------------------------------------------------------------------
  const CREW = [null, ['rifleman', 'rifleman', 'runner', 'rifleman', 'runner'], ['rifleman', 'rifleman', 'runner', 'rifleman', 'sapper', 'runner', 'marksman'], ['rifleman', 'rifleman', 'rifleman', 'runner', 'runner', 'marksman', 'heavy', 'sapper'], ['rifleman', 'rifleman', 'rifleman', 'runner', 'runner', 'runner', 'marksman', 'heavy', 'grenadier', 'rifleman'], ['rifleman', 'rifleman', 'rifleman', 'rifleman', 'runner', 'runner', 'marksman', 'marksman', 'heavy', 'heavy', 'grenadier', 'runner']]; let campT = 0;
  const GRADE = [0, 0, 0, .45, .75, 1]; // share of soldiers by camp level
  function garrison(c) { const s = makeSquad('guard', 'guard', { campId: c.id, home: c, awayT: 0, notice: 0 }), level = clamp(Math.round(c.level ?? 1), 1, 5), crew = CREW[level], n = crew.length, [trained] = enlist([crew], Math.round(n * GRADE[level])), gone = Math.floor(n * (G.arty?.hurt(c.id) ?? 0) + .3); let talker = null; // gone: what your shells left them short of
    for (let i = 0; i < n; i++) { if (i >= n - gone) break; const a = i / n * 6.283 + rnd(), r = (c.r ?? 12) * (.25 + rnd() * .5); if (!nav.free(c.x + cos(a) * r, c.z + sin(a) * r, out)) continue; const e = X.spawn(crew[i], out.x, out.z, { rise: false, squad: s, yaw: rnd() * 6.283, irregular: !trained[i], elite: level >= 4 && i % 4 === 0 }); if (!e) continue; e.post = { x: out.x, z: out.z, yaw: a + PI }; e.calm = 1; e.duty = i % 5 === 2 || i % 5 === 4 ? 'patrol' : i % 5 === 3 ? 'squat' : 'guard'; if (i % 5 === 0) talker = e; else if (i % 5 === 1 && talker) { e.pos.x = talker.pos.x + 1.1; e.pos.z = talker.pos.z + .3; e.pos.y = nav.height(e.pos.x, e.pos.z); e.duty = talker.duty = 'talk'; e.mate = talker; talker.mate = e; X.rig.plant(e); } } park(c, s, level); flak(c, s); X.perch?.(c, s); { const e = G.arty?.place(c, () => makeSquad('motor', 'guard', { home: s.home, escort: s }), (x, z, o) => nav.free(x, z, o)); if (e) (s.flak ??= []).push(e); } camps.set(c.id, s); return s; }
  // Bigger camps keep something with an engine by the road.
  // Once you own something that flies, the bigger places get a gun for it. The same ones every time, so a map can show them.
  function flakAt(c) { if (!G.research.done.has('heli')) return 0; const l = Math.round(c.level ?? 1), h = [...String(c.id)].reduce((a, q) => (a * 31 + q.charCodeAt(0)) >>> 0, 7) % 100; return c.town === 2 ? 2 : l >= 5 ? 2 : l >= 4 ? 1 : l >= 3 ? h < 60 ? 1 : 0 : c.town && h < 50 ? 1 : 0; }
  function flak(c, s) { const n = flakAt(c), t = rnd() * 6.283; for (let k = 0; k < n; k++) for (let i = 0; i < 16; i++) { const q = t + k * PI + i * .4, r = (c.r ?? 12) * (.55 + (i % 4) * .22); if (!nav.free(c.x + cos(q) * r, c.z + sin(q) * r, out)) continue; const e = X.spawn('aagun', out.x, out.z, { rise: false, squad: makeSquad('motor', 'guard', { home: s.home, escort: s }), yaw: q, irregular: false }); if (e) (s.flak ??= []).push(e); break; } }
  function park(c, s, level) { const n = G.orders?.threat ?? G.state.wave | 0, kind = level >= 5 && n >= 14 ? 'tank' : level >= 4 && n >= 7 ? 'armcar' : level >= 3 ? 'technical' : null; if (!kind) return; const a = rnd() * 6.283; for (let i = 0; i < 14; i++) { const q = a + i * .45, r = (c.r ?? 12) * 1.15; if (!nav.free(c.x + cos(q) * r, c.z + sin(q) * r, out)) continue; const v = makeSquad('motor', 'guard', { home: s.home, escort: s }), e = X.spawn(kind, out.x, out.z, { rise: false, squad: v, yaw: q, irregular: false }); if (e) { e.post = { x: out.x, z: out.z, yaw: q }; s.car = e; } return; } }
  const gap = (p, c) => hypot(p.pos.x - c.x, p.pos.z - c.z) - (G.air?.flies(p) ? 70 : 0); // from the air you are there sooner
  function watch(dt) { // who is near which camp
    if ((campT -= dt) > 0) return; campT = .6; if (!hunting() || X.ready?.() === false) return; const near = []; for (const p of players()) if (p.alive) { const L = G.world.campsNear?.(p.pos.x, p.pos.z, G.air?.flies(p) ? 180 : 110, []) ?? G.world.camps ?? []; for (const c of L) if (!near.includes(c)) near.push(c); }
    for (const c of near) { if (cleared.has(c.id) || c.cleared || camps.has(c.id)) continue; const d = min(...players().map(p => p.alive ? gap(p, c) : 1e9)); if (d < 130) nav.prepare(c.x, c.z, (c.r ?? 12) + 30); if (d < 95 && list.length < C.WAVES.maxAlive + 14) garrison(c); }
    for (const [id, s] of camps) { const c = s.home, d = min(1e9, ...players().map(p => p.alive ? gap(p, c) : 1e9)); if (!s.members.some(e => !e.dead)) { camps.delete(id); cleared.add(id); emit('camp:clear', { id, quiet: !s.alert, level: c.level ?? 1, town: c.town, name: c.name, pos: V().set(c.x, nav.height(c.x, c.z), c.z) }); continue; } s.awayT = d > 165 ? s.awayT + .6 : 0; if (s.awayT > 10) { if (s.car && !s.car.dead) X.remove(s.car); for (const q of s.flak ?? []) if (!q.dead) X.remove(q); for (const e of [...s.members]) X.remove(e); camps.delete(id); } else if (s.alert && d > 105 && !s.members.some(e => now() - e.contact < 12)) { s.alert = false; s.notice = 0; for (const e of s.members) { e.calm = 1; e.contact = 0; } } }
  }
  // ---- dark and quiet ------------------------------------------------------------------------------------------------------------
  // How far a man sees you. At night only as far as his torch and the moon go, unless you just fired something loud or run about.
  function sight(e, p) { const N = G.night; if (!N?.dark || !e.soldier && !e.vehicle || now() - (p.loudAt ?? -99) < 2.6) return 130; return (e.vehicle ? 70 : e.sq?.home ? 36 : 62) * (p.st?.crouch ? .72 : p.st?.sprint ? 1.25 : 1); }
  // A man has gone down without a sound. Does anybody notice? Whoever stands right there, or happens to be looking. It takes him a
  // moment to believe it: get him in that moment too and nobody ever hears of it.
  function missed(e) { for (const m of e.sq.members) { if (m === e || m.dead) continue; const d = hypot(m.pos.x - e.pos.x, m.pos.z - e.pos.z); if (d < 3.2) { shocked(m); continue; } const k = (-(e.pos.x - m.pos.x) * sin(m.yaw) - (e.pos.z - m.pos.z) * cos(m.yaw)) / (d || 1); if (d < (G.night?.dark ? 11 : 22) && k > .57 && nav.sees(m.pos.x, m.pos.y + 1.55, m.pos.z, e.pos.x, e.pos.y + 1, e.pos.z)) shocked(m); } for (const m of e.sq.members) if (m !== e && !m.saw && !m.dead && hypot(m.pos.x - e.pos.x, m.pos.z - e.pos.z) < 11) { wonder(m, e.pos.x, e.pos.z, .4); break; } return false; }
  function shocked(m) { if (m.saw || m.sq.alert) return; m.saw = now() + (m.elite ? .7 : 1.05) + rnd() * .35; emit('enemy:odd', { enemy: m, id: m.id, saw: true }); }
  // He heard something. He goes and looks, and if it was you he will know soon enough.
  function wonder(e, x, z, k = .3) { if (!e.soldier || e.sq?.alert || e.dead) return; const first = !(e.odd && now() < e.odd.t); if (first && e.sq.members.filter(m => m.odd && now() < m.odd.t).length >= 2) return; e.odd = { x: x + (rnd() - .5) * 5, z: z + (rnd() - .5) * 5, t: now() + 9, at: first ? now() + .7 : e.odd.at }; e.notice = min(.75, (e.notice ?? 0) + k * .5); if (first) { emit('enemy:odd', { enemy: e, id: e.id }); if (e.duty === 'talk' || e.st === A.TALK || e.st === A.SQUAT) state(e, A.MOVE, 1); } }
  const steps = p => { const v = p.speed ?? hypot(p.vel?.x ?? 0, p.vel?.z ?? 0); return v < .6 ? 0 : (p.st?.crouch ? 2.2 : p.st?.sprint ? 15 : v > 3 ? 8 : 5) * (G.night?.dark ? 1.15 : .7); }; // metres a footfall carries
  function alarm(s, by) { if (s.alert) return; s.alert = true; s.alertT = now(); if (by) bark(by, 'spotted'); for (const e of s.members) e.alertT = now() + (e === by ? .25 : .5 + rnd() * .8); }
  function guard(e, dt, p) { // calm routine, until somebody notices something
    const s = e.sq; if (e.calling) { // on the radio for help: any hit makes him drop it
      if (now() - e.hurtAt < .2 || (e.st !== A.MOVE && e.st !== A.TALK)) { e.calling = 0; if (e.st === A.TALK) state(e, A.MOVE, 1); } else { steer(e, 0, 0); e.aim = 0; e.crouch = .55; e.lean = 0; e.fs = 0; e.calm = 0; if (e.st !== A.TALK) state(e, A.TALK, 1e9); return; } } else if (e.st === A.TALK && s.alert) state(e, A.MOVE, 1); if (s.alert && now() > (e.alertT ?? 0)) { e.calm = 0; e.flankless = true; if (e.st === A.TALK || e.st === A.SQUAT) state(e, A.MOVE, 1); if (p && e.td < 90) { const h = s.home, far = hypot(e.pos.x - h.x, e.pos.z - h.z) > (h.r ?? 12) + 38; if (!far || e.sees) return ROLES[e.type === 'grenadier' || e.type === 'sapper' ? 'rifleman' : e.type](e, dt, p, s); } travel(e, e.post.x, e.post.z, e.speed * .6); e.aim = 0; e.crouch = 0; faceMove(e, dt); return; }
    e.aim = 0; e.crouch = 0; e.lean = 0; e.sprint = false; e.fs = 0;
    if (e.saw) { if (!s.alert && now() > e.saw) { e.saw = 0; alarm(s, e); } else if (!s.alert) { steer(e, 0, 0); return; } }
    if (p && !s.alert && e.duty !== 'march' && e.td < steps(p) && !e.sees) wonder(e, p.pos.x, p.pos.z, .2); if (p && !s.alert) { const d = e.td, k = (-(p.pos.x - e.pos.x) * sin(e.yaw) - (p.pos.z - e.pos.z) * cos(e.yaw)) / (d || 1), quiet = p.st?.crouch ? .45 : p.st?.sprint ? 1.6 : 1; if (d < 3.2 * quiet || (e.sees && k > .35 && d < min(46, sight(e, p)) * (p.st?.crouch ? .6 : 1))) e.notice = (e.notice ?? 0) + dt * (d < 4 ? 4 : 1.9 - d / 32); else e.notice = max(0, (e.notice ?? 0) - dt * .4); if (e.notice > .8) alarm(s, e); }
    if (e.odd && !s.alert) { if (now() > e.odd.t) e.odd = null; else { const q = e.odd, d = hypot(q.x - e.pos.x, q.z - e.pos.z); if (now() < q.at || d < 1.6) { steer(e, 0, 0); turn(e, yawTo(e, q.x, q.z) + (d < 1.6 ? sin(now() * 1.7) * 1.1 : 0), dt, .55); } else { if (e.st !== A.MOVE) state(e, A.MOVE, 1); if (travel(e, q.x, q.z, 1.9) < 0) q.t = 0; faceMove(e, dt); } e.aim = .5; return; } }
    if (e.duty === 'march') { // in file along the road
      if (e.st !== A.MOVE) state(e, A.MOVE, 1); const d = hypot(e.post.x - e.pos.x, e.post.z - e.pos.z), run = (e.pace ?? 1.6) > 2.5; if (d < .6) { steer(e, 0, 0); return; } const sp = min(e.speed * (run ? .92 : .55), (e.pace ?? 1.6) * (d > 3.5 ? 1.4 : 1.05)); if (travel(e, e.post.x, e.post.z, sp) < 0) toward(e, e.post.x, e.post.z, sp); e.sprint = run && d > 2; faceMove(e, dt); return; }
    if (e.duty === 'patrol') { if (!e.leg || hypot(e.leg.x - e.pos.x, e.leg.z - e.pos.z) < .8 || e.legT < now()) { if ((e.pause = (e.pause ?? 0) - dt) > 0) { steer(e, 0, 0); return; } const a = rnd() * 6.283, r = (s.home.r ?? 12) * (.5 + rnd() * .7); if (nav.free(s.home.x + cos(a) * r, s.home.z + sin(a) * r, out, 4)) { e.leg = { x: out.x, z: out.z }; e.legT = now() + 25; e.pause = 2 + rnd() * 4; } } if (e.leg) { if (travel(e, e.leg.x, e.leg.z, 1.25) < 0) e.leg = null; faceMove(e, dt); } return; }
    if (hypot(e.post.x - e.pos.x, e.post.z - e.pos.z) > 1.4 && e.duty !== 'talk') { if (e.st !== A.MOVE) state(e, A.MOVE, 1); travel(e, e.post.x, e.post.z, 1.3); faceMove(e, dt); return; } steer(e, 0, 0);
    if (e.duty === 'talk') { if (e.mate && !e.mate.dead) { turn(e, yawTo(e, e.mate.pos.x, e.mate.pos.z), dt, .3); if (e.st !== A.TALK) state(e, A.TALK, 1e9); } else { e.duty = 'guard'; state(e, A.MOVE, 1); } } else if (e.duty === 'squat') { turn(e, e.post.yaw, dt, .3); if (e.st !== A.SQUAT) state(e, A.SQUAT, 1e9); } else { if ((e.pause = (e.pause ?? 0) - dt) < 0) { e.pause = 4 + rnd() * 6; e.look2 = e.post.yaw + (rnd() - .5) * 2; } turn(e, e.look2 ?? e.post.yaw, dt, .16); }
  }

  // ---- mounted gunners on the Dredge ---------------------------------------------------------------------------------------------
  function gunner(e, dt, p) {
    const { host, i } = e.mount; if (host.dead || !host.sta) return; if (e.st !== A.MOUNT) state(e, A.MOUNT, 1e9); e.pos.set(host.sta[i * 3], host.sta[i * 3 + 1], host.sta[i * 3 + 2]); e.vel.set(0, 0, 0); e.free = true; const base = host.yaw + DREDGE.stations[i][3], y = p ? yawTo(e, p.pos.x, p.pos.z) : base, arc = abs(wrap(y - base)) < 1.35; e.yaw = arc && p ? e.yaw + clamp(wrap(y - e.yaw), -1.6 * dt, 1.6 * dt) : e.yaw + clamp(wrap(base - e.yaw), -dt, dt); if (e.mag <= 0) { e.mag = 40; e.cd = 3.4; }
    if (p && arc && e.sees && e.td < 60) trigger(e, dt, p.pos.x, chestY(p), p.pos.z, p); else { e.aimP += -e.aimP * min(1, dt * 3); e.aimY = e.yaw; }
  }

  return {
    remove: e => X.remove(e), flakAt, squads, charges, camps, cleared, ROLES, brief, watch, guard, gunner, alarm, bark, sight, missed, wonder, defuse, tickCharges, makeSquad, inView, shooters, trigger, track, aimAt, turn, yawTo, follow, travel, steer, toward, reach, ease, faceMove, entY, chestY,
    pickBuilding(e, range) { let best = null, bs = 1e9; for (const t of nav.worthy) { if (t.hp <= 0 || t.def.barrier) continue; const d = hypot(t.cx - e.pos.x, t.cz - e.pos.z); if (d > range) continue; const s = d * (WANT[t.type] ?? 1) * (t === e.te ? .7 : 1); if (s < bs) { bs = s; best = t; } } return best; },
    begin() { coverBudget = 3; shooters.clear(); for (const e of list) if (e.tp && (e.fs > 0)) shooters.set(e.tp, count(e.tp) + 1); },
    prune() { for (let i = squads.length - 1; i >= 0; i--) if (!squads[i].members.length) squads.splice(i, 1); },
    reset() { squads.length = charges.length = 0; camps.clear(); cleared.clear(); shooters.clear(); barkAt = -9; }, mat4, BOSS,
  };
}
