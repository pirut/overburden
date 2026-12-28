// The enemy above ground level. Everybody else walks a flat map (nav.js); a few of them need floors: guards posted at windows and on
// roofs when a town is still his, and men who come up after you when you will not come down. In here they climb real stairs, stand on
// real floors and bump into real walls, the same ones that stop you.
//
//   U.take(e, dt, p)   does his thinking for him if he is up there or on his way; true when it did
//   U.walk(e, dt)      legs, on whatever floor he is on       U.floor(e, x, z)   what is under his feet
//   U.perch(camp, squad)   puts some of a town's garrison at windows and on roofs
//   U.where(p)         {h, f}: the house a player is up in and the floor, 1 or 2; h is null for everybody else
// e.up = {h: house, path, i, perch, out, lift}. A block of flats has no inside: whoever takes its stairs is gone for a few seconds
// and comes out at the other end. Houses come from G.world.houses().
import { OPEN, PALACE } from './propdefs.js';
const { min, max, hypot, atan2, abs } = Math;

export const toWorld = (h, x, z) => [h.x + x * h.C + z * h.S, h.z - x * h.S + z * h.C], toLocal = (h, x, z) => { const a = x - h.x, b = z - h.z; return [a * h.C - b * h.S, a * h.S + b * h.C]; };
export function createUpstairs(X) {
  const { G, nav, list, now, rnd, state, over, Q, rig, A } = X, spots = new Map(), near = [], CLIMB = { runner: 1, rifleman: 1, sapper: 1, heavy: .5 };
  const level = (y, h) => h?.palace ? y < 7 ? 1 : 2 : y < 2.4 ? 0 : y < 5.7 ? 1 : 2, yawOf = (h, x, z) => atan2(-(x * h.C + z * h.S), -(-x * h.S + z * h.C)); // which way a direction in the house faces outside
  const reset = e => { e.up = null; e.go = null; e.cv = null; e.job = 'go'; e.navT = e.rT = 0; e.route = null; };

  function where(p) {
    let w = spots.get(p); if (w && now() - w.t < .3 && now() >= w.t) return w; if (!w) spots.set(p, w = { since: 0, h: null, f: 0 }); w.t = now(); let h = null, f = 0;
    if (!p.ride && p.pos.y > G.world.heightAt(p.pos.x, p.pos.z) + 1.6) { near.length = 0; for (const q of G.world.houses?.(p.pos.x, p.pos.z, 15, near) ?? near) { const [x, z] = toLocal(q, p.pos.x, p.pos.z), y = p.pos.y - q.y; if (q.palace ? abs(x) < PALACE.hw && abs(z) < PALACE.hd && y > 1.8 : q.open ? abs(x) < 3.9 && abs(z) < 5.1 && y > 2 : abs(x) < q.flat.hw && abs(z) < q.flat.hd && y > q.flat.y - 2) { h = q; f = q.palace ? level(y, q) : q.open ? max(1, level(y)) : 2; break; } } }
    if (h !== w.h) { w.h = h; w.since = now(); } w.f = f; return w;
  }
  // The way from one floor to another, as points to walk to. From the street when a is 0, out to it when b is 0.
  function way(h, a, b, e) {
    if (h.palace) { const [x, z] = e ? toLocal(h, e.pos.x, e.pos.z) : [4, 1], y = e ? e.pos.y - h.y : 2.4, L = PALACE.way(z < 0 ? -1 : 1), P = b > a ? L : L.reverse(); let i = 0, bd = 1e9; P.forEach((q, k) => { const d = hypot(q[0] - x, q[1] - z) + abs(q[2] - y) * 4; if (d < bd) { bd = d; i = k; } }); return P.slice(i).map(([X, Z, Y]) => { const q = toWorld(h, X, Z); return [q[0], h.y + Y, q[1]]; }); }
    const W = OPEN.way, R = OPEN.roof; let L; if (a === 0) L = b === 1 ? W : [...W.slice(0, 8), ...R.slice(1)]; else if (a === 1) L = b === 2 ? [W[9], ...W.slice(8, 9), ...R] : [...W].reverse(); else { L = [...R].reverse(); if (e && toLocal(h, e.pos.x, e.pos.z)[0] > 2.2) L.shift(); L = b === 1 ? [...L, W[8], W[9]] : [...L.slice(0, -1), ...W.slice(0, 7).reverse()]; }
    if (e && a === 1) { const [x, z] = toLocal(h, e.pos.x, e.pos.z); if (z > 2.4) L = L.slice(2); else if (hypot(x - W[9][0], z - W[9][1]) < 1.5 || x < -1.5) L = L.slice(1); } // already past the first corners
    return L.map(([x, z, y]) => { const q = toWorld(h, x, z); return [q[0], h.y + y, q[1]]; });
  }
  const sendTo = (e, f) => { const U = e.up, h = U.h; if (h.palace && !f) return; U.perch = false; U.i = 0; U.at = now(); if (h.open || h.palace) { const a = level(e.pos.y - h.y, h); U.path = a === f ? null : way(h, a, f, e); } else if (f === 0) { const q = toWorld(h, 1.5, h.flat.doors[door(h, e)]); U.path = [[q[0], h.y + h.flat.y, q[1]]]; } U.out = f === 0; };
  const door = (h, e) => { const z = toLocal(h, e.pos.x, e.pos.z)[1]; let b = 0; h.flat.doors.forEach((d, i) => { if (abs(d - z) < abs(h.flat.doors[b] - z)) b = i; }); return b; };

  // ---- on the way in -------------------------------------------------------------------------------------------------------------
  function take(e, dt, p) {
    if (e.up) { live(e, dt, p); return true; } if (!e.soldier || !p || e.st !== A.MOVE || e.tube || !CLIMB[e.type] || e.sq?.home && !e.sq.free && !e.sq.alert) { e.go = null; return false; }
    const w = where(p), h = w.h; if (!h) { e.go = null; return false; } if (h.palace) { e.go = null; return !e.sees && standOff(e, dt, p, h); }
    if (now() > (e.upT ?? 0)) { e.upT = now() + 1.2 + rnd(); const d = hypot(h.x - e.pos.x, h.z - e.pos.z), n = list.filter(q => q !== e && (q.go === h || q.up?.h === h && !q.up.perch)).length, was = e.go === h; e.go = d < 46 && n < 3 && now() - w.since > (h.open ? 4 : 8) && (was || rnd() < .5 * CLIMB[e.type]) ? h : null; if (e.go && !was) { e.goT = now(); e.goD = null; } }
    if (e.go !== h) { e.go = null; return !e.sees && standOff(e, dt, p, h); } // the others find somewhere to shoot from
    if (!e.goD || e.goD.h !== h) { // the way round to the door, looked up once: it can be on the far side of a big house
      const D = h.open ? OPEN.way[0] : [h.flat.hw + .95, h.flat.doors[door(h, e)]], [x, z] = toWorld(h, D[0], D[1]), r = nav.route(e.pos.x, e.pos.z, x, z, 2600); if (r === undefined) return false; if (r === null) { e.go = null; e.upT = now() + 9; return false; }
      e.goD = { h, x, z }; if (r) { e.route = r; e.ri = 0; e.rx = x; e.rz = z; e.rT = now() + 40; }
    }
    const left = Q.travel(e, e.goD.x, e.goD.z, e.speed * .95);
    if (left < 0 || now() - e.goT > 50) { e.go = null; e.upT = now() + 9; return false; } e.fs = 0; e.cv = null; e.job = 'go'; e.lean = 0; e.crouch = 0; e.sprint = left > 4 && e.type !== 'heavy'; Q.ease(e, 'aim', 0, dt, 5); Q.faceMove(e, dt);
    const [x, z] = toLocal(h, e.pos.x, e.pos.z); if (left < 1.1 || h.open && abs(x) < 3.4 && abs(z) < 4.6) { e.go = null; e.up = { h, path: null, i: 0, at: now(), gone: 0 }; if (h.open) { const L = way(h, 0, w.f); let i = 0, b = 1e9; L.slice(0, 5).forEach((q, k) => { const l = hypot(q[0] - e.pos.x, q[2] - e.pos.z); if (l < b) { b = l; i = k; } }); e.up.path = L; e.up.i = i; } else ride(e, 1); } return true;
  }
  // He is up there and cannot be seen from here: back off to where he can be.
  function standOff(e, dt, p, h) {
    if (now() > (e.offT ?? 0)) { e.offT = now() + 5 + rnd() * 3; e.off = null; const a0 = atan2(e.pos.x - h.x, e.pos.z - h.z), o = { x: 0, z: 0 }; for (let i = 0; i < 7; i++) { const a = a0 + (rnd() - .5) * (1 + i * .7), r = 13 + rnd() * 9 + (h.palace ? 20 : h.open ? 0 : 7); if (!nav.free(h.x + Math.sin(a) * r, h.z + Math.cos(a) * r, o, 4)) continue; e.off ??= { x: o.x, z: o.z }; if (nav.sees(o.x, nav.height(o.x, o.z) + 1.5, o.z, p.pos.x, Q.chestY(p), p.pos.z)) { e.off = { x: o.x, z: o.z }; break; } } }
    if (!e.off || hypot(h.x - e.pos.x, h.z - e.pos.z) > (h.palace ? 60 : 40)) return false; const left = Q.travel(e, e.off.x, e.off.z, e.speed * .85); if (left < 0) { e.off = null; return false; } e.fs = 0; e.cv = null; e.job = 'go'; e.lean = 0; if (left > .8) { e.crouch = 0; e.sprint = left > 5 && e.type !== 'heavy'; Q.ease(e, 'aim', 0, dt, 5); Q.faceMove(e, dt); } else { Q.steer(e, 0, 0); e.sprint = false; e.crouch = 1; e.aim = 1; Q.turn(e, Q.yawTo(e, p.pos.x, p.pos.z), dt); Q.track(e, p.pos.x, Q.chestY(p), p.pos.z, 6, dt); } return true;
  }
  // The stairs of a block of flats: out of sight for as long as they take.
  function ride(e, dir) { const U = e.up, h = U.h; U.door = door(h, e); U.lift = now() + h.flat.y / 2.7; U.dir = dir; U.path = null; Q.steer(e, 0, 0); e.vel.set(0, 0, 0); e.fs = 0; e.scope = 0; G.audio?.play?.('lid', { pos: e.pos.clone(), vol: .5 }); }

  // ---- in the house ---------------------------------------------------------------------------------------------------------------
  function live(e, dt, p) {
    const U = e.up, h = U.h, sq = e.sq;
    if (U.lift) {
      e.free = true; e.sees = false; e.fs = 0; e.vel.set(0, 0, 0); e.pos.y = -60; if (now() < U.lift) return; const [x, z] = U.dir > 0 ? toWorld(h, 1.5, h.flat.doors[U.door]) : toWorld(h, h.flat.hw + 1, h.flat.doors[U.door]), y = U.dir > 0 ? h.y + h.flat.y : nav.height(x, z);
      if (G.players.list.some(q => q.alive && hypot(q.pos.x - x, q.pos.z - z) < 1.8 && abs(q.pos.y - y) < 2) && (U.held = (U.held ?? 0) + 1) < 5) { U.lift = now() + .7; return; } e.pos.set(x, y, z); e.yaw = e.aimY = yawOf(h, 1, 0); rig.plant(e); state(e, A.MOVE, 1); G.audio?.play?.('lid', { pos: e.pos.clone(), vol: .7 }); if (U.dir > 0) { U.lift = 0; U.gone = 0; } else reset(e); return;
    }
    if (sq?.home && !sq.free && !(sq.alert && now() > (e.alertT ?? 0))) { Q.guard(e, dt, p); Q.steer(e, 0, 0); return; } e.calm = 0; if (e.st === A.TALK || e.st === A.SQUAT) state(e, A.MOVE, 1);
    if (e.st === A.RELOAD) { Q.steer(e, 0, 0); e.aim = 0; e.crouch = 1; if (over(e)) { e.mag = e.def.mag; state(e, A.MOVE, 1); } return; } if (e.st !== A.MOVE) return; if (e.mag <= 0) { state(e, A.RELOAD, e.def.reload ?? 2.2); e.fs = 0; return; }
    const w = p ? where(p) : null, here = w?.h === h, same = here && abs(p.pos.y - e.pos.y) < 1.7, sp = e.speed; e.lean = 0; e.sprint = false;
    if (U.out && h.open && level(e.pos.y - h.y) === 0 && !here && e.sees) { reset(e); return; } // down again, and there you are
    if (p && e.sees && !(U.path && (here || e.td > 16))) { // he can see you: that will do
      U.seen = now(); const d = hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z, p.pos.y - e.pos.y); Q.turn(e, Q.yawTo(e, p.pos.x, p.pos.z), dt, 1.3); e.aim = 1; if ((e.sideT -= dt) < 0 || e.touch) { e.sideT = .9 + rnd() * 1.3; e.side *= -1; }
      if (!U.perch && !U.path) { const ux = (p.pos.x - e.pos.x) / (d || 1), uz = (p.pos.z - e.pos.z) / (d || 1), k = d > 8 ? .7 : d < 2.6 ? -.8 : 0; Q.steer(e, (ux * k - uz * e.side * .5) * sp * .42, (uz * k + ux * e.side * .5) * sp * .42); }
      e.crouch = U.perch && (e.supp > .45 || e.fs === 0 && e.cd > .35) ? 1 : 0; Q.trigger(e, dt, p.pos.x, Q.chestY(p), p.pos.z, p); return;
    }
    const at = U.path && same && e.sees; if (!at) { Q.ease(e, 'aim', e.contact && now() - e.contact < 8 ? .7 : 0, dt, 4); e.fs = 0; } e.scope = 0; e.crouch = 0; e.expo *= .98;
    if (U.perch) { if (e.contact) Q.turn(e, Q.yawTo(e, e.lx, e.lz), dt, .8); U.seen ??= now(); if (h.palace) { if (U.hunt && here && !same && now() - w.since > U.hunt) sendTo(e, w.f); return; } if (sq?.alert && now() - U.seen > 20 && p && e.td < 70 || here && !same) sendTo(e, here ? w.f : 0); return; } // nothing to shoot at from here any more: come down and look
    if (U.path) {
      const q = U.path[U.i], l = hypot(q[0] - e.pos.x, q[2] - e.pos.z); if (l < .38 && abs(q[1] - e.pos.y) < .9) { U.at = now(); if (++U.i >= U.path.length) { U.path = null; if (U.out) { if (h.open) reset(e); else ride(e, -1); } } return; } // the last corner turned
      if (now() - U.at > 5) { U.at = now(); e.pos.set(q[0], q[1], q[2]); rig.plant(e); return; } const push = same && e.sees; Q.toward(e, q[0], q[2], sp * (push ? .42 : e.type === 'heavy' ? .5 : .68)); if (push) { e.aim = 1; Q.turn(e, Q.yawTo(e, p.pos.x, p.pos.z), dt, 1.3); Q.trigger(e, dt, p.pos.x, Q.chestY(p), p.pos.z, p); } else Q.faceMove(e, dt); return; // firing as he comes, but nobody stops on the stairs
    }
    if (same) { U.gone = 0; Q.toward(e, p.pos.x, p.pos.z, sp * .5); Q.faceMove(e, dt); return; } if (here) { U.gone = 0; sendTo(e, w.f); return; } // another floor
    Q.steer(e, 0, 0); if (h.palace) return; U.gone ||= now(); if (now() - U.gone > 2.2) sendTo(e, 0); // gone: after him, by the stairs
  }
  function walk(e, dt) {
    if (dt <= 0 || e.up.lift) return; const k = min(1, dt * 10), P = e.pos; e.vel.x += (e.wx - e.vel.x) * k; e.vel.z += (e.wz - e.vel.z) * k; P.x += (e.vel.x + e.px) * dt; P.z += (e.vel.z + e.pz) * dt; e.touch = G.world.collide?.(P, .3, 1.7) ? true : null;
    const g = floor(e, P.x, P.z); if (g < P.y - .8) { e.fall = (e.fall ?? 0) - 18 * dt; P.y = max(g, P.y + e.fall * dt); } else { e.fall = 0; P.y += (g - P.y) * min(1, dt * 16); }
    if (!e.up.path) { const [x, z] = toLocal(e.up.h, P.x, P.z), h = e.up.h; if (P.y < h.y + 1.2 && (abs(x) > (h.palace ? 15 : h.open ? 4.1 : h.flat.hw + .3) || abs(z) > (h.palace ? 13 : h.open ? 5.3 : h.flat.hd + .3))) reset(e); } // off the edge, and no worse for it
  }
  const floor = (e, x, z) => G.world.groundAt(x, z, e.pos.y + .1);

  // A man at a post of the palace: w is one of the places in PALACE. hunt: he leaves it after that many seconds to come for you
  function post(h, w, type, squad, o = {}) {
    const [X_, Z_] = toWorld(h, w[0], w[1]), D = [[1, 0], [0, 1], [-1, 0], [0, -1]][w[3]], yaw = yawOf(h, D[0], D[1]), e = X.spawn(type, X_, Z_, { rise: false, squad, yaw, irregular: false, elite: !!o.elite }); if (!e) return null;
    e.pos.set(X_, h.y + w[2], Z_); e.up = { h, perch: true, path: null, i: 0, at: now(), gone: 0, hunt: o.hunt ? 4 + rnd() * 9 : 0 }; e.post = { x: X_, z: Z_, yaw }; rig.plant(e); return e;
  }

  // ---- a town that is still his ------------------------------------------------------------------------------------------------------
  function perch(c, s) {
    if (!c.town || !G.world.houses) return; const L = G.world.houses(c.x, c.z, 66, []).filter(h => !h.palace).map(h => [rnd() + hypot(h.x - c.x, h.z - c.z) * .012, h]).sort((a, b) => a[0] - b[0]).map(q => q[1]), most = c.town === 2 ? 6 : 3; let n = 0, high = 0;
    for (const h of L) {
      if (n >= most || list.length > G.cfg.WAVES.maxAlive + 10) break; const [cx, cz] = toLocal(h, c.x, c.z), l = hypot(cx, cz) || 1, face = (x, z) => (x * cx + z * cz) / l; let x, y, z, dx, dz, type;
      if (h.open) { const D = [[1, 0], [0, 1], [-1, 0], [0, -1]], up = rnd() < .45, best = OPEN.posts.filter(q => (q[2] === OPEN.Y2) === up).sort((a, b) => face(...D[b[3]]) - face(...D[a[3]]))[0]; [x, z, y] = best; [dx, dz] = D[best[3]]; type = up && high < (c.town === 2 ? 3 : 1) ? 'marksman' : 'rifleman'; }
      else { if (high >= (c.town === 2 ? 3 : 1)) continue; const S = [[1, 0, h.flat.hw - .85, cz], [-1, 0, .85 - h.flat.hw, cz], [0, 1, cx, h.flat.hd - .85], [0, -1, cx, .85 - h.flat.hd]].sort((a, b) => face(b[0], b[1]) - face(a[0], a[1]))[0]; [dx, dz] = S; x = max(-h.flat.hw + .85, min(h.flat.hw - .85, S[2])); z = max(-h.flat.hd + .85, min(h.flat.hd - .85, S[3])); y = h.flat.y; type = 'marksman'; }
      const [X_, Z_] = toWorld(h, x, z), yaw = yawOf(h, dx, dz), e = X.spawn(type, X_, Z_, { rise: false, squad: s, yaw, irregular: rnd() < .6 }); if (!e) continue; e.pos.set(X_, h.y + y, Z_); e.up = { h, perch: true, path: null, i: 0, at: now(), gone: 0 }; e.post = { x: X_, z: Z_, yaw }; e.calm = 1; e.duty = 'guard'; rig.plant(e); if (type === 'marksman') high++; n++;
    }
  }
  return { take, walk, floor, perch, post, where, reset() { spots.clear(); } };
}
