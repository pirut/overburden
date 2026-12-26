// Spatial index of buildings: cells in 32 by 32 pages made where something is built, so it reaches as far as the world does, plus every "what is here?" query
// (ray against boxes, pushing bodies out of solid buildings, belt drag under a point).
import * as THREE from 'three';
const BIG = 1 << 20, WIDE = BIG * 2;
// How far the hit box sits inside the footprint, so a pole is not a one metre wide bullet catcher.
const INSET = { pole: .36, lamp: .36, inserter: .2, locker: .08, chest: .08 };

export function createGrid(S) {
  const pages = new Map(), DIRS = S.G.cfg.DIRS; let lk = NaN, lp = null; // the page looked at last
  const pageOf = (x, z, make) => { const k = ((x >> 5) + 32768) * 65536 + (z >> 5) + 32768; if (k === lk && (lp || !make)) return lp; let p = pages.get(k) ?? null; if (!p && make) pages.set(k, p = new Array(1024).fill(null)); lk = k; return lp = p; };
  const hit = { ent: null, dist: 0, nx: 0, ny: 0, nz: 0 };
  const Q = {
    key: (x, z) => (x + BIG) * WIDE + z + BIG, unkeyX: k => Math.floor(k / WIDE) - BIG, unkeyZ: k => k % WIDE - BIG,
    at(x, z) { const p = pageOf(x, z, false); return p ? p[(x & 31) << 5 | z & 31] : null; },
    put(e, v = e) { for (let x = e.gx; x < e.gx + e.w; x++) for (let z = e.gz; z < e.gz + e.d; z++) { const p = pageOf(x, z, !!v), i = (x & 31) << 5 | z & 31; if (p && (v || p[i] === e)) p[i] = v; } },
    clear() { pages.clear(); lk = NaN; lp = null; },
    // Fills and returns a shared record {ent, dist, nx, ny, nz}, or null. Allocation-free.
    pick(o, d, max = 200) {
      // Only the slab of air that buildings occupy matters.
      let t0 = 0, t1 = max; const top = 9.01;
      if (Math.abs(d.y) < 1e-9) { if (o.y > top || o.y < 0) return null; }
      else { const a = (top - o.y) / d.y, b = -o.y / d.y; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); if (t0 > t1) return null; }
      // Walk the grid cell by cell (DDA) and test each new building's box once.
      const px = o.x + d.x * t0, pz = o.z + d.z * t0; let x = Math.floor(px), z = Math.floor(pz);
      const sx = d.x > 0 ? 1 : -1, sz = d.z > 0 ? 1 : -1, dx = d.x ? Math.abs(1 / d.x) : Infinity, dz = d.z ? Math.abs(1 / d.z) : Infinity;
      let tx = d.x ? t0 + (d.x > 0 ? x + 1 - px : px - x) * dx : Infinity, tz = d.z ? t0 + (d.z > 0 ? z + 1 - pz : pz - z) * dz : Infinity, enter = t0, last = null, best = Infinity;
      hit.ent = null;
      for (let i = 0; i < 700 && enter <= t1 && enter <= best; i++) {
        const e = Q.at(x, z);
        if (e && e !== last && !e.ajar) { last = e; if (box(e, o, d, Math.min(best, max))) best = hit.dist; }
        if (tx < tz) { enter = tx; tx += dx; x += sx; } else { enter = tz; tz += dz; z += sz; }
      }
      return hit.ent ? hit : null;
    },
    raycast(o, d, max) { const h = Q.pick(o, d, max); return h && { ent: h.ent, dist: h.dist, point: new THREE.Vector3(o.x + d.x * h.dist, o.y + d.y * h.dist, o.z + d.z * h.dist), normal: new THREE.Vector3(h.nx, h.ny, h.nz) }; },
    // Push a standing cylinder out of solid buildings. Standing on top of one is not a collision.
    collide(pos, r, h = 1.8) {
      let touched = false;
      for (let pass = 0; pass < 2; pass++) {
        let again = false; const x0 = Math.floor(pos.x - r), x1 = Math.floor(pos.x + r), z0 = Math.floor(pos.z - r), z1 = Math.floor(pos.z + r);
        for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
          const e = Q.at(x, z); if (!e || !e.def.solid || e.ajar || pos.y >= e.def.height - .02 || pos.y + h < 0) continue;
          const qx = Math.max(e.gx, Math.min(pos.x, e.gx + e.w)), qz = Math.max(e.gz, Math.min(pos.z, e.gz + e.d)), ax = pos.x - qx, az = pos.z - qz, l2 = ax * ax + az * az;
          if (l2 >= r * r) continue;
          if (l2 > 1e-10) { const l = Math.sqrt(l2), k = (r - l) / l; pos.x += ax * k; pos.z += az * k; }
          else { // centre is inside: leave through the nearest side
            const l = pos.x - e.gx, R = e.gx + e.w - pos.x, b = pos.z - e.gz, f = e.gz + e.d - pos.z, m = Math.min(l, R, b, f);
            if (m === l) pos.x = e.gx - r; else if (m === R) pos.x = e.gx + e.w + r; else if (m === b) pos.z = e.gz - r; else pos.z = e.gz + e.d + r;
          }
          touched = again = true;
        }
        if (!again) break;
      }
      return touched;
    },
    topAt(x, z) { const e = Q.at(Math.floor(x), Math.floor(z)); return e && e.def.solid && !e.ajar ? e.def.height : 0; },
    beltPush(x, z, out) {
      const e = Q.at(Math.floor(x), Math.floor(z)); out.set(0, 0, 0);
      if (e && e.type === 'belt') { const q = DIRS[e.rot]; out.set(q[0] * e.speed, 0, q[1] * e.speed); }
      return out;
    },
  };
  function box(e, o, d, max) {
    const k = INSET[e.type] ?? 0; let a = 0, b = max, nx = 0, ny = 0, nz = 0, lo, hi, u, v;
    lo = e.gx + k; hi = e.gx + e.w - k;
    if (Math.abs(d.x) < 1e-9) { if (o.x < lo || o.x > hi) return false; } else { u = (lo - o.x) / d.x; v = (hi - o.x) / d.x; if (Math.min(u, v) > a) { a = Math.min(u, v); nx = d.x > 0 ? -1 : 1; ny = nz = 0; } b = Math.min(b, Math.max(u, v)); }
    lo = 0; hi = e.def.height;
    if (Math.abs(d.y) < 1e-9) { if (o.y < lo || o.y > hi) return false; } else { u = (lo - o.y) / d.y; v = (hi - o.y) / d.y; if (Math.min(u, v) > a) { a = Math.min(u, v); ny = d.y > 0 ? -1 : 1; nx = nz = 0; } b = Math.min(b, Math.max(u, v)); }
    lo = e.gz + k; hi = e.gz + e.d - k;
    if (Math.abs(d.z) < 1e-9) { if (o.z < lo || o.z > hi) return false; } else { u = (lo - o.z) / d.z; v = (hi - o.z) / d.z; if (Math.min(u, v) > a) { a = Math.min(u, v); nz = d.z > 0 ? -1 : 1; nx = ny = 0; } b = Math.min(b, Math.max(u, v)); }
    if (a > b || a <= 0) return false; // missed, or the ray starts inside this one
    hit.ent = e; hit.dist = a; hit.nx = nx; hit.ny = ny; hit.nz = nz; return true;
  }
  return Q;
}
