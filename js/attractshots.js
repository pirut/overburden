// Finds the menu's camera moves for whatever base and terrain the seed produced. Each shot is
//   [positionA, positionB, lookA, lookB, seconds]   (positions' y is above the ground, as director.js expects)
// plus .tag so the scene can cue people and fights to it. The menu text covers the left of the frame, so subjects are
// framed right of centre. A camera must have air around it and see its subject at both ends of the move; a shot with no
// such place is left out.
const FOV = 42 * Math.PI / 180, TV = Math.tan(FOV / 2), TH = TV * 16 / 9, { sin, cos, hypot, atan, atan2, PI, max, min, abs } = Math;
const WEIGHT = { core: 6, furnace: 2, generator: 2, assembler: 2.4, drill: 1.6, turret: 2, tesla: 2, belt: .16, lamp: .3, pole: .15, wall: .2, chest: .5 };

export function createShotFinder(G) {
  const W = G.world, F = G.factory, at = (x, z) => F.at?.(Math.floor(x), Math.floor(z));
  // Terrain is asked about the same spots thousands of times: remember it per metre.
  const M = 80, hs = new Float32Array(M * M * 4).fill(NaN), bs = new Uint8Array(M * M * 4), cell = (x, z) => x > -M && x < M && z > -M && z < M ? (Math.floor(x) + M) * M * 2 + Math.floor(z) + M : -1;
  const H = (x, z) => { const k = cell(x, z); if (k < 0) return W.heightAt?.(x, z) ?? 0; if (hs[k] !== hs[k]) hs[k] = W.heightAt?.(x, z) ?? 0; return hs[k]; };
  const blocked = (x, z) => { const k = cell(x, z); if (k < 0) return !!W.isBlocked?.(x, z); if (!bs[k]) bs[k] = W.isBlocked?.(x, z) ? 2 : 1; return bs[k] === 2; };
  let poi = new Float32Array(0); // x y z weight tall, for everything worth seeing
  function gather() { const l = []; for (const e of F.entities.values()) { const w = WEIGHT[e.type] ?? .4, h = e.def.height ?? 1; if (w >= .2 || h > 1.5) l.push(e.cx, min(2, h * .5), e.cz, w, h > 1.5 ? 1 : 0); } poi = Float32Array.from(l); }
  const sun = sunDir(G);
  // Air around a camera: no cliff, no rock, no machine taller than it.
  function clear(p, r) {
    if (p[1] > 6) { for (let i = 0; i < 6; i++) if (H(p[0] + cos(i * 1.047) * 5, p[2] + sin(i * 1.047) * 5) > H(p[0], p[2]) + p[1] - 4) return false; return H(p[0], p[2]) < 9; }
    if (abs(H(p[0], p[2])) > 1.2) return false;
    for (let k = .5; k <= r; k += .7) for (let i = 0; i < 8; i++) { const x = p[0] + cos(i * PI / 4) * k, z = p[2] + sin(i * PI / 4) * k, e = at(x, z); if (e && (e.def.height ?? 1) > .6) return false; if (blocked(x, z)) return false; }
    return true;
  }
  // Can a camera at p see point q? Marches over terrain and machines, forgiving the last few metres.
  function sees(p, q, slack = 4) {
    const y0 = H(p[0], p[2]) + p[1], dx = q[0] - p[0], dy = q[1] - y0, dz = q[2] - p[2], L = hypot(dx, dy, dz), n = Math.ceil(L / .8);
    for (let i = 1; i < n; i++) { const k = i / n; if (L * (1 - k) < slack) break; const x = p[0] + dx * k, z = p[2] + dz * k, y = y0 + dy * k; if (H(x, z) > y - .2) return false; const e = at(x, z); if (e && (e.def.height ?? 1) > y + .1) return false; if (y < 3 && blocked(x, z) && H(x, z) < 1) return false; }
    return true;
  }
  // Where to look so that q lands at (nx, ny) in the frame, both -1..1.
  function aim(p, q, nx, ny = 0) {
    const y0 = H(p[0], p[2]) + p[1], dx = q[0] - p[0], dz = q[2] - p[2], d = hypot(dx, dz), a = atan2(dz, dx) - atan(nx * TH), pitch = atan2(q[1] - y0, d) - atan(ny * TV), l = max(8, d);
    return [p[0] + cos(a) * l, y0 + Math.tan(pitch) * l, p[2] + sin(a) * l];
  }
  // How much worth looking at falls in the clear part of the frame, less for anything big right in front of the lens.
  function rate(p, look, reach) {
    const y0 = H(p[0], p[2]) + p[1]; let fx = look[0] - p[0], fy = look[1] - y0, fz = look[2] - p[2], s = 0; const l = hypot(fx, fy, fz); fx /= l; fy /= l; fz /= l; const h = Math.sqrt(fx * fx + fz * fz), rx = -fz / h, rz = fx / h;
    for (let i = 0; i < poi.length; i += 5) {
      const dx = poi[i] - p[0], dy = poi[i + 1] - y0, dz = poi[i + 2] - p[2], g = dx * fx + dz * fz, d = g + dy * fy; if (d < .5) continue;
      const x = (dx * rx + dz * rz) / d / TH; if (x < -1.1 || x > 1.15) continue; const y = (dy * h - g / h * fy) / d / TV; if (y > 1.1 || y < -1.1) continue;
      if (d < 4.5 && poi[i + 4]) s -= 5; else s += poi[i + 3] * (x > -.15 && x < .95 ? 1 : .25) * min(1, reach / d);
    }
    return s;
  }
  const ring = (c, az, R, y) => [c[0] + cos(az) * R, y, c[2] + sin(az) * R];
  // Sweep cameras round a centre and keep the best move. light: +1 wants the sun ahead, -1 behind.
  function sweep({ centre, subject, radii, y, y2 = y, turn = .36, dolly = 2, nx, nx2 = nx, ny = 0, ny2 = ny, air = 2, light = 0, reach = 16, bias, steps = 24 }) {
    let best = null; gather();
    for (const R of radii) for (let i = 0; i < steps; i++) {
      const az = i / steps * PI * 2, A = ring(centre, az, R, y); if (!clear(A, air) || !sees(A, subject)) continue; const LA = aim(A, subject, nx, ny), ra = rate(A, LA, reach);
      for (const way of [1, -1]) {
        const B = ring(centre, az + turn * way, R - dolly, y2); if (!clear(B, air)) continue;
        let ok = true; for (const k of [.25, .5, .75]) if (!clear([A[0] + (B[0] - A[0]) * k, y + (y2 - y) * k, A[2] + (B[2] - A[2]) * k], air * .7)) { ok = false; break; } if (!ok || !sees(B, subject)) continue;
        const LB = aim(B, subject, nx2, ny2), l = hypot(subject[0] - A[0], subject[2] - A[2]), facing = ((subject[0] - A[0]) * sun.x + (subject[2] - A[2]) * sun.z) / l;
        const s = ra + rate(B, LB, reach) + facing * light * 6 + (bias ? bias(az, R, A, B) : 0); if (!best || s > best.s) best = { s, A, B, LA, LB, az, R };
      }
    }
    return best;
  }
  const shot = (tag, secs, b) => b && Object.assign([b.A, b.B, b.LA, b.LB, secs], { tag });
  return { clear, sees, aim, rate, sweep, shot, sun, ring };
}
// Horizontal direction from the ground toward the sun, whatever shape world.sun has.
export function sunDir(G) { const s = G.world.sun, p = s?.position ?? s, t = s?.target?.position; let x = (p?.x ?? -.5) - (t?.x ?? 0), z = (p?.z ?? -.8) - (t?.z ?? 0); const l = hypot(x, z) || 1; return { x: x / l, z: z / l }; }
