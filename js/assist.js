// Aiming help for thumbs. Three things, the way phone and console shooters do it: the view slows down as the sights cross
// somebody, it follows a little when he or you move, and raising the sights next to somebody brings them onto him.
// It also says when the sights are on a target, which is what automatic fire goes by. Never used with a mouse.
import * as THREE from 'three';
const { clamp } = THREE.MathUtils, PI = Math.PI, DEG = PI / 180, wrap = a => a > PI ? a - 2 * PI : a < -PI ? a + 2 * PI : a;

export function createAssist(G) {
  const eye = new THREE.Vector3(), f = new THREE.Vector3(), d = new THREE.Vector3(), out = { yaw: 0, pitch: 0 }, seen = new Map();
  let cur = null, lastYaw = 0, lastPitch = 0, snap = null, ads = false, clock = 0, rayT = 0, onT = 0, offT = 9;
  const S = { target: null, near: 1e9, on: false }; // target = who the sights are close to; on = a shot now would hit somebody
  const clear = (e, dist) => { // can he be seen from here? Asked at most eight times a second for each man
    const s = seen.get(e.id); if (s && clock - s.t < .12) return s.ok; const h = G.combat.ray(eye, d, dist + .5), ok = !h || h.kind === 'enemy' || h.dist > dist - e.radius - .6; seen.set(e.id, { t: clock, ok }); if (seen.size > 60) seen.clear(); return ok;
  };
  // Where the sights would have to turn to point at the middle of him.
  function bearing(e, o) { G.enemies.chest(e, d).sub(eye); const dist = d.length() || 1; d.multiplyScalar(1 / dist); o.dist = dist; o.yaw = Math.atan2(-d.x, -d.z); o.pitch = Math.asin(clamp(d.y, -1, 1)); o.size = Math.atan2(e.soldier ? .26 : e.radius, dist); o.tall = Math.atan2(e.soldier ? .42 : e.height * .45, dist); return o; }
  const b = {}, best = {};

  // Called once a frame before the look is applied. Scales the finger's movement in place and returns how far to turn by itself.
  S.look = (dt, P) => {
    out.yaw = out.pitch = 0; clock += dt; const k = +(G.settings.assist ?? .65), M = G.input.mouse; S.near = 1e9; if (dt <= 0 || G.build?.active || P.ride && P.seat === 0) { cur = S.target = snap = null; S.on = false; return out; }
    P.aim(eye, f); const yaw = Math.atan2(-f.x, -f.z), pitch = Math.asin(clamp(f.y, -1, 1)), w = G.cfg.WEAPONS[G.weapons.cur], aiming = P.st.ads, far = Math.min(w.range * 1.1, aiming ? 130 : 60), raised = aiming && !ads; ads = aiming;
    let pick = null, score = 1; for (const e of G.enemies.list ?? []) {
      if (e.dead) continue; bearing(e, b); if (b.dist < S.near) S.near = b.dist; if (b.dist > far) continue; const dy = wrap(b.yaw - yaw), dp = b.pitch - pitch, room = raised || snap ? 8 * DEG : (aiming ? 1.7 : 2.6) * DEG;
      const q = Math.hypot(dy / (b.size + room), dp / (b.tall + room * .8)) * (e === cur ? .8 : 1) + b.dist * .0015; if (q < score && clear(e, b.dist)) { score = q; pick = e; Object.assign(best, b, { dy, dp }); }
    }
    if (!k) { S.target = pick; watch(dt, P, w); return out; }
    if (pick) {
      const inside = clamp(1.25 - score, 0, 1), slow = 1 - (aiming ? .5 : .42) * k * inside; M.dx *= slow; M.dy *= slow;
      if (pick === cur) { // follow part of the way as he moves across, or as you do
        const vy = wrap(best.yaw - lastYaw), vp = best.pitch - lastPitch, busy = M.dx || M.dy || M.l || G.input.move?.x || G.input.move?.y; if (busy && Math.abs(vy) < .12) { out.yaw += vy * .62 * k * inside; out.pitch += vp * .5 * k * inside; }
        const over = Math.abs(best.dy) - best.size * .6, up = Math.abs(best.dp) - best.tall * (M.l ? .35 : .6), pull = (aiming ? 5 : 3.2) * k * inside * dt, rise = M.l ? 3 : 1; // while firing it also fights the climb of the gun, which a thumb on glass cannot
        if (busy && over > 0) out.yaw += Math.sign(best.dy) * Math.min(over, pull * (.4 * DEG + over)); if (busy && up > 0) out.pitch += Math.sign(best.dp) * Math.min(up, pull * rise * (.4 * DEG + up));
      }
      if (raised && !w.projectile) snap = { e: pick, t: .2 }; lastYaw = best.yaw; lastPitch = best.pitch;
    }
    cur = S.target = pick;
    if (snap) { if (snap.e !== pick || !aiming || (snap.t -= dt) <= 0) snap = null; else { const g = 1 - Math.exp(-dt * 15 * k), over = Math.max(0, Math.abs(best.dy) - best.size * .35), up = Math.max(0, Math.abs(best.dp) - best.tall * .25); out.yaw += Math.sign(best.dy) * over * g; out.pitch += Math.sign(best.dp) * up * g; } }
    watch(dt, P, w); return out;
  };
  // Is anybody in the line of fire? A moment's delay before saying yes, so sweeping past does not fire, and before saying no.
  function watch(dt, P, w) {
    if ((rayT -= dt) <= 0) { rayT = .04; const reach = w.pellets ? 13 : P.st.ads ? Math.min(w.range, 110) : Math.min(w.range, 26), h = S.target || S.near < 4 ? G.combat.ray(eye, f, reach) : null; let hit = h?.kind === 'enemy' && !h.enemy?.dead; if (!hit && S.target && best.dist < reach && !(h && h.dist < best.dist - 1.5)) hit = Math.abs(best.dy) < best.size * 1.1 + .15 * DEG && Math.abs(best.dp) < best.tall * 1.03 + .1 * DEG; S.raw = hit; }
    if (S.raw) { onT += dt; offT = 0; } else { offT += dt; onT = 0; } S.on = S.on ? offT < .2 : onT > .07;
  }
  S.reset = () => { cur = S.target = snap = null; S.on = S.raw = false; seen.clear(); };
  return S;
}
