// Ground navigation for hostiles on an endless world.
//
// Terrain is sampled on demand into 32 m tiles of 1 m cells (cliff / low cover / height), a few rows per frame and only where
// somebody needs them; until a tile exists its answers come straight from the world module. On top of that sit:
//   flow fields   256 m windows that follow their goal (the core, the nearest machine, a player). Any cell knows which
//                 neighbour is closer. Buildings are not walls but expensive ground: when cutting through one is much
//                 cheaper than walking round, the field leads into it and follow() names the building in the way.
//   route()       short A* paths for moving between cover.
//   sees(), slide(), free()   line of sight, collision and free ground.
// Everything runs in small slices inside a per-frame budget.
import { TILE as LAND } from './worldgen.js';

const INF = 0x3fffffff, NB = 1024, BM = NB - 1, T = 32, W = 256, WN = W * W, H2 = W / 2;
// Neighbours in order so that the opposite of k is (k + 4) & 7. Even = straight, odd = diagonal.
const DX = [1, 1, 0, -1, -1, -1, 0, 1], DZ = [0, 1, 1, 1, 0, -1, -1, -1], OFF = DX.map((x, i) => DZ[i] * W + x);
const LOW = new Set(['belt', 'splitter', 'tunnel', 'inserter', 'pole', 'lamp', 'track']); // walked over, not worth a detour
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, fl = Math.floor;

export function createNav(G) {
  // ---- tiles ----------------------------------------------------------------------------------
  const tiles = new Map(), queue = new Map(), key = (tx, tz) => (tx + 32768) * 65536 + tz + 32768; let lastK = -1, lastT = null, version = 1, worldKey = null, built = 0, clock = 0;
  const get = (tx, tz) => { const k = key(tx, tz); if (k !== lastK) { lastK = k; lastT = tiles.get(k) ?? null; } return lastT; };
  const sample = (x, z, gy) => { const w = G.world; if (!w.isBlocked?.(x, z)) return 0; const h = (w.groundAt?.(x, z) ?? gy) - gy; return h > .35 && h < 1.25 ? 2 : 1; }; // 2 = low cover, can be vaulted
  // Sampling goes row by row, so a tile can take several frames: 33 rows of heights, then 32 of cells.
  const begun = (tx, tz) => ({ tx, tz, stat: new Uint8Array(T * T), hgt: new Float32Array((T + 1) * (T + 1)), solid: null, cut: null, top: null, used: clock, row: 0 });
  function rows(t, until) { // true when the tile is finished
    const w = G.world, x0 = t.tx * T, z0 = t.tz * T, h = t.hgt, S = T + 1;
    while (t.row < S + T) { const z = t.row++; if (z < S) for (let x = 0; x < S; x++) h[z * S + x] = w.heightAt?.(x0 + x, z0 + z) || 0; else { const r = z - S; for (let x = 0; x < T; x++) t.stat[r * T + x] = sample(x0 + x + .5, z0 + r + .5, (h[r * S + x] + h[(r + 1) * S + x + 1]) / 2); } if (t.row < S + T && performance.now() >= until) return false; }
    return true;
  }
  const keep = t => { tiles.set(key(t.tx, t.tz), t); lastK = -1; built++; version++; if (waitStamp) dirty = true; };
  const want = (tx, tz, pri) => { const k = key(tx, tz); if (!tiles.has(k)) { const q = queue.get(k); if (!q || q[2] > pri) queue.set(k, [tx, tz, pri]); } };
  // The world makes its land in tiles of its own, on the spot if somebody asks too early, and that takes 10 to 100 ms. So never ask
  // early: sample only land that exists, wait for what the world has on its list, and make the rest here, in slices.
  // Uses world.store { peek(tx, tz), tileGen(tx, tz), add(key, tile), jobs, cur }; without them the world is simply asked.
  let making = null, half = null;
  function land(tx, tz) { // null when all of it exists, else the first missing world tile
    const st = G.world?.store; if (!st?.peek || !st.tileGen) return null; for (let z = fl(tz * T / LAND); z <= fl((tz * T + T) / LAND); z++) for (let x = fl(tx * T / LAND); x <= fl((tx * T + T) / LAND); x++) if (!st.peek(x, z)) return [x, z]; return null;
  }
  function make(m, until) { // one missing world tile, a slice at a time; true when it is there
    const st = G.world.store, k = (m[0] + 32768) * 65536 + m[1] + 32768; if (making && (making.st !== st || making.k !== k)) making = null; if (!making) { if (st.cur?.key === k || st.jobs?.some(j => j.key === k)) return false; making = { st, k, it: st.tileGen(m[0], m[1]) }; }
    do { const r = making.it.next(); if (r.done) { st.add(k, r.value); making = null; return true; } } while (performance.now() < until); return false;
  }
  function stream(until) { // nearest-wanted first
    while (queue.size || half) {
      if (half) { if (!rows(half, until)) return; if (!tiles.has(key(half.tx, half.tz))) keep(half); half = null; if (performance.now() >= until) break; continue; }
      let bk, b = null, mb = null, miss = null; for (const [k, q] of queue) { if (b && q[2] >= b[2]) continue; const m = until === Infinity ? null : q[3] && G.world.store?.peek(q[3][0], q[3][1]) === undefined ? q[3] : land(q[0], q[1]); q[3] = m; if (m) { if (!mb || q[2] < mb[2]) { mb = q; miss = m; } } else { b = q; bk = k; } }
      if (b) { queue.delete(bk); if (!tiles.has(bk)) half = begun(b[0], b[1]); } else if (!miss || !make(miss, until)) break; if (performance.now() >= until) break;
    }
    if (tiles.size > 700) for (const [k, t] of tiles) if (clock - t.used > 60 && !t.solid) { tiles.delete(k); lastK = -1; if (tiles.size < 500) break; }
  }
  const stat = (cx, cz) => { const t = get(cx >> 5, cz >> 5); return t ? t.stat[(cz & 31) * T + (cx & 31)] : 0; };
  const solid = (cx, cz) => { const t = get(cx >> 5, cz >> 5); return t?.solid ? t.solid[(cz & 31) * T + (cx & 31)] : 0; };
  const topOf = (cx, cz) => { const t = get(cx >> 5, cz >> 5); return t?.solid ? t.top[(cz & 31) * T + (cx & 31)] : 0; };
  const wall = (cx, cz, x, z) => { const t = get(cx >> 5, cz >> 5); return t ? t.stat[(cz & 31) * T + (cx & 31)] === 1 : !!G.world.isBlocked?.(x, z); };

  // ---- buildings --------------------------------------------------------------------------------
  let dirty = true, waitStamp = false, tScan = 0, sig = 0, stamped = []; const worthy = [];
  function stamp() {
    for (const t of stamped) t.solid = t.cut = t.top = null; stamped = []; worthy.length = 0; waitStamp = false; let s = 17; const ents = G.factory?.entities; if (!ents?.values) return;
    for (const e of ents.values()) {
      if (!e.def || e.hp <= 0) continue; const low = LOW.has(e.type) || !e.def.solid; if (!low) { worthy.push(e); s = (s * 31 + e.id * 7 + e.gx * 3 + e.gz) | 0; } const per = low ? (e.def.slow ? 34 : 4) : e.def.vault ? 16 : clamp(Math.round((40 + e.hp * .36) / Math.min(e.w, e.d, 3)), 30, 420);
      for (let z = e.gz; z < e.gz + e.d; z++) for (let x = e.gx; x < e.gx + e.w; x++) { let t = get(x >> 5, z >> 5); if (!t) { want(x >> 5, z >> 5, 0); waitStamp = true; continue; } if (!t.solid) { t.solid = new Int32Array(T * T); t.cut = new Uint16Array(T * T); t.top = new Float32Array(T * T); stamped.push(t); } const i = (z & 31) * T + (x & 31); if (low) { t.cut[i] = Math.max(t.cut[i], per); continue; } t.solid[i] = e.id; t.cut[i] = per; t.top[i] = e.def.height ?? 2; }
    }
    if (s !== sig) { sig = s; version++; }
  }

  // ---- flow fields --------------------------------------------------------------------------------
  const mk = () => ({ cost: new Int32Array(WN).fill(INF), dir: new Uint8Array(WN).fill(255) }), fields = new Map();
  const head = new Int32Array(NB).fill(-1), next = new Int32Array(WN), prev = new Int32Array(WN), wS = new Uint8Array(WN), wB = new Uint8Array(WN), wC = new Uint16Array(WN), wE = new Uint8Array(WN), need = new Uint8Array(WN), marked = [];
  let back = mk(), job = null, cur = 0, left = 0, wanted = 0, stopAt = 0, walkers = null;
  const push = (i, c) => { const b = c & BM; prev[i] = -1; next[i] = head[b]; if (head[b] >= 0) prev[head[b]] = i; head[b] = i; left++; };
  const pull = (i, c) => { const b = c & BM; if (prev[i] >= 0) next[prev[i]] = next[i]; else head[b] = next[i]; if (next[i] >= 0) prev[next[i]] = prev[i]; left--; };
  const seed = (cx, cz, c) => { const x = cx - job.nx, z = cz - job.nz; if (x < 1 || z < 1 || x >= W - 1 || z >= W - 1) return; const i = z * W + x; if (back.cost[i] <= c) return; if (back.cost[i] < INF) pull(i, back.cost[i]); back.cost[i] = c; back.dir[i] = 254; push(i, c); };
  function begin(f) {
    let gx = 0, gz = 0, p = null; const core = G.factory?.core; if (f.pid !== undefined) { p = G.players.byId(f.pid); if (!p) { fields.delete(f.key); return; } gx = p.pos.x; gz = p.pos.z; f.sx = gx; f.sz = gz; } else if (core) { gx = core.cx; gz = core.cz; }
    f.nx = (fl(gx) - H2) & ~15; f.nz = (fl(gz) - H2) & ~15; f.at = G.time.now; f.ver = version; f.holes = 0; job = f;
    // copy the window out of the tiles; what is missing counts as cliff and is queued, closest first
    for (let tz = f.nz >> 5; tz <= (f.nz + W - 1) >> 5; tz++) for (let tx = f.nx >> 5; tx <= (f.nx + W - 1) >> 5; tx++) {
      const t = get(tx, tz), x0 = Math.max(f.nx, tx * T), x1 = Math.min(f.nx + W, tx * T + T), z0 = Math.max(f.nz, tz * T), z1 = Math.min(f.nz + W, tz * T + T); if (t) t.used = clock; else { f.holes++; want(tx, tz, Math.hypot(tx * T + 16 - gx, tz * T + 16 - gz)); }
      for (let z = z0; z < z1; z++) { const o = (z - f.nz) * W + x0 - f.nx, s = (z & 31) * T + (x0 & 31), n = x1 - x0; if (t) { for (let i = 0; i < n; i++) { wS[o + i] = t.stat[s + i]; } if (t.solid) for (let i = 0; i < n; i++) { wB[o + i] = t.solid[s + i] ? 1 : 0; wC[o + i] = t.cut[s + i]; } else { wB.fill(0, o, o + n); wC.fill(0, o, o + n); } } else { wS.fill(1, o, o + n); wB.fill(0, o, o + n); wC.fill(0, o, o + n); } }
    }
    for (let i = 0; i < W; i++) wS[i] = wS[WN - 1 - i] = wS[i * W] = wS[i * W + W - 1] = 1;
    for (let i = W + 1; i < WN - W - 1; i++) wE[i] = wS[i] !== 1 && (wS[i + 1] === 1 || wS[i - 1] === 1 || wS[i + W] === 1 || wS[i - W] === 1 || wS[i + W + 1] === 1 || wS[i - W - 1] === 1 || wS[i + W - 1] === 1 || wS[i - W + 1] === 1) ? 14 : 0;
    for (const i of marked) need[i] = 0; marked.length = 0; wanted = stopAt = 0; walkers?.(f, (x, z) => { const cx = fl(x) - f.nx, cz = fl(z) - f.nz; if (cx < 0 || cz < 0 || cx >= W || cz >= W) return; const i = cz * W + cx; if (!need[i] && wS[i] !== 1) { need[i] = 1; marked.push(i); wanted++; } });
    back.cost.fill(INF); back.dir.fill(255); head.fill(-1); left = 0; cur = 0; const box = (e, c) => { for (let z = 0; z < e.d; z++) for (let x = 0; x < e.w; x++) seed(e.gx + x, e.gz + z, c); };
    if (p) { const cx = fl(gx), cz = fl(gz); seed(cx, cz, 0); if (stat(cx, cz) === 1) for (let k = 0; k < 8; k++) seed(cx + DX[k], cz + DZ[k], 10); }
    else if (f.key === 'core') { const air = G.finale?.on ? G.finale.ent : null; if (air) box(air, 0); core ? box(core, air ? 900 : 0) : seed(0, 0, 0); } // on the air, the transmitter is what they are after
    else { let n = 0; for (const e of worthy) if (e.hp > 0 && (f.key === 'any' || !e.def.barrier)) { box(e, e.type === 'core' ? 280 : 0); n++; } if (!n) seed(0, 0, 0); }
  }
  function flood(max) { // settle up to max cells; true when complete, or when everyone who walks here is covered
    const { cost, dir } = back; let n = 0;
    while (left > 0) {
      const i = head[cur & BM]; if (i < 0) { cur++; continue; } if (stopAt && cur > stopAt) { head.fill(-1); left = 0; return true; } if (n++ >= max) return false;
      if (need[i]) { need[i] = 0; if (--wanted <= 0 && !stopAt) stopAt = cur + 250; }
      head[cur & BM] = next[i]; if (next[i] >= 0) prev[next[i]] = -1; left--; const base = cur + (dir[i] === 254 ? 0 : wC[i]) + wE[i];
      for (let k = 0; k < 8; k++) {
        const j = i + OFF[k], s = wS[j]; if (s === 1) continue; if (k & 1) { const a = i + OFF[k - 1], b = i + OFF[(k + 1) & 7]; if (wS[a] || wS[b] || wB[a] || wB[b] || s || wS[i]) continue; }
        const c = base + (k & 1 ? 14 : 10) + (s === 2 ? 35 : 0), o = cost[j]; if (c >= o) continue; if (o < INF) pull(j, o); cost[j] = c; dir[j] = (k + 4) & 7; push(j, c);
      }
    }
    return true;
  }
  const finish = () => { const f = job, c = f.cost, d = f.dir; f.cost = back.cost; f.dir = back.dir; f.ox = f.nx; f.oz = f.nz; back.cost = c; back.dir = d; f.ok = true; job = null; };
  function choose() { // most overdue field that something is using
    const now = G.time.now; let best = null, bs = 0;
    for (const f of fields.values()) {
      if (now - f.used > 3) continue; const age = now - f.at; let s = 0;
      if (!f.ok) s = 100; else if (f.pid !== undefined) { const p = G.players.byId(f.pid); if (!p) { fields.delete(f.key); continue; } const m = Math.hypot(p.pos.x - f.sx, p.pos.z - f.sz); if ((m > 1.2 || f.ver !== version) && age > .4) s = age + m; } else if (f.ver !== version && age > (f.holes ? .5 : 1)) s = age;
      if (s > bs) { bs = s; best = f; }
    }
    return best;
  }

  // ---- queries --------------------------------------------------------------------------------------
  const inside = (f, cx, cz) => { const x = cx - f.ox, z = cz - f.oz; return x < 0 || z < 0 || x >= W || z >= W ? -1 : z * W + x; };
  const open = (x0, z0, x1, z1) => { // can a body walk this line without touching a cliff, cover or building?
    const dx = x1 - x0, dz = z1 - z0, n = Math.ceil(Math.hypot(dx, dz) / .45); for (let s = 1; s <= n; s++) { const x = x0 + dx * s / n, z = z0 + dz * s / n, cx = fl(x), cz = fl(z), t = get(cx >> 5, cz >> 5); if (!t) { if (G.world.isBlocked?.(x, z)) return false; continue; } const i = (cz & 31) * T + (cx & 31); if (t.stat[i] || (t.solid && t.solid[i])) return false; } return true;
  };
  const RN = 160, rG = new Float32Array(RN * RN), rS = new Int32Array(RN * RN), rF = new Int32Array(RN * RN), hI = new Int32Array(8192), hF = new Float32Array(8192); let rId = 0, hN = 0, routes = 0;
  const hpush = (i, f) => { if (hN >= 8191) return; let n = hN++; while (n > 0) { const p = (n - 1) >> 1; if (hF[p] <= f) break; hF[n] = hF[p]; hI[n] = hI[p]; n = p; } hF[n] = f; hI[n] = i; };
  const hpop = () => { const r = hI[0], f = hF[--hN], i = hI[hN]; let n = 0; for (;;) { let c = n * 2 + 1; if (c >= hN) break; if (c + 1 < hN && hF[c + 1] < hF[c]) c++; if (hF[c] >= f) break; hF[n] = hF[c]; hI[n] = hI[c]; n = c; } hF[n] = f; hI[n] = i; return r; };

  const A = {
    bump() { version++; }, worthy, fields, open, get ready() { return built > 0 && queue.size < 8; }, has: (x, z) => !!get(fl(x) >> 5, fl(z) >> 5), get version() { return version; }, get tiles() { return tiles.size; }, get waiting() { return queue.size; }, ms: 0,
    set walkers(fn) { walkers = fn; }, // enemies.js: (field, add) => call add(x, z) for everyone who follows this field
    height(x, z) { const cx = fl(x), cz = fl(z), t = get(cx >> 5, cz >> 5); if (!t) return G.world.heightAt?.(x, z) || 0; const u = x - cx, v = z - cz, i = (cz & 31) * (T + 1) + (cx & 31), h = t.hgt; return (h[i] * (1 - u) + h[i + 1] * u) * (1 - v) + (h[i + T + 1] * (1 - u) + h[i + T + 2] * u) * v; },
    blocked(x, z) { const cx = fl(x), cz = fl(z), t = get(cx >> 5, cz >> 5); return t ? t.stat[(cz & 31) * T + (cx & 31)] > 0 : !!G.world.isBlocked?.(x, z); },
    low: (x, z) => stat(fl(x), fl(z)) === 2,
    entAt(x, z) { const id = solid(fl(x), fl(z)); return id ? G.factory.entities.get(id) ?? null : null; }, topAt: (x, z) => topOf(fl(x), fl(z)),
    // Ask for the field leading to 'core', 'site' (nearest machine), 'any' (machines and walls) or a player object.
    use(goal) { const s = typeof goal === 'string', k = s ? goal : 'p' + goal.id; let f = fields.get(k); if (!f) { f = { key: k, ...mk(), ox: 0, oz: 0, nx: 0, nz: 0, at: -99, ver: 0, used: 0, holes: 0, sx: 1e9, sz: 1e9, ok: false }; if (!s) f.pid = goal.id; fields.set(k, f); } f.used = G.time.now; return f; },
    cost(f, x, z) { const i = f.ok ? inside(f, fl(x), fl(z)) : -1; return i < 0 ? INF : f.cost[i]; },
    // Follow a field from (x,z). out = { x, z } point to walk to, { ent } building in the way, { vault } low cover next, { ok }.
    follow(f, x, z, out) {
      out.ent = null; out.ok = out.vault = false; let cx = fl(x), cz = fl(z), i = f.ok ? inside(f, cx, cz) : -1; if (i < 0) return out; const here = stat(cx, cz); if (f.cost[i] >= INF && here !== 1) return out;
      if (here === 1 || f.dir[i] === 255) { for (let k = 0; k < 8; k++) { const j = inside(f, cx + DX[k], cz + DZ[k]); if (j >= 0 && stat(cx + DX[k], cz + DZ[k]) !== 1 && f.cost[j] < INF) { out.x = cx + DX[k] + .5; out.z = cz + DZ[k] + .5; out.ok = true; return out; } } return out; }
      let bx = x, bz = z; const own = solid(cx, cz);
      for (let s = 0; s < 7; s++) {
        const d = f.dir[i]; if (d > 7) { if (!s) { out.x = x; out.z = z; out.ok = true; return out; } break; } const nx = cx + DX[d], nz = cz + DZ[d], px = nx + .5, pz = nz + .5, b = solid(nx, nz);
        if (b && b !== own) { if (s < 3) out.ent = G.factory.entities.get(b) ?? null; if (!s) { bx = px; bz = pz; } break; }
        if (stat(nx, nz) === 2) { out.vault = s < 2; if (!s) { bx = px; bz = pz; } else if (open(x, z, cx + .5, cz + .5)) { bx = cx + .5; bz = cz + .5; } break; }
        if (s && !open(x, z, px, pz)) break; bx = px; bz = pz; cx = nx; cz = nz; i = inside(f, cx, cz); if (i < 0) break;
      }
      out.x = bx; out.z = bz; out.ok = true; return out;
    },
    // Short route between two points, straightened: [x, z, x, z, ...], or null when there is none within reach.
    // At most two searches a frame: the third caller gets undefined and should ask again.
    route(x0, z0, x1, z1, limit = 1300) {
      if (open(x0, z0, x1, z1)) return [x1, z1]; if (routes >= 2) return undefined; const ox = fl((x0 + x1) / 2) - RN / 2, oz = fl((z0 + z1) / 2) - RN / 2, at = (x, z) => { const a = fl(x) - ox, b = fl(z) - oz; return a < 1 || b < 1 || a >= RN - 1 || b >= RN - 1 ? -1 : b * RN + a; }, a = at(x0, z0), b = at(x1, z1); if (a < 0 || b < 0) return null; routes++;
      const ax = b % RN, az = b / RN | 0; if (stat(ax + ox, az + oz) === 1 || solid(ax + ox, az + oz)) return null; const id = ++rId; hN = 0; rS[a] = id; rG[a] = 0; rF[a] = -1; hpush(a, 0); let n = 0, hit = false;
      const block = (x, z) => stat(x, z) || solid(x, z);
      while (hN && n++ < limit) {
        const i = hpop(); if (i === b) { hit = true; break; } const g = rG[i], ix = i % RN, iz = i / RN | 0; if (ix < 1 || iz < 1 || ix >= RN - 1 || iz >= RN - 1) continue; const wx = ix + ox, wz = iz + oz, si = stat(wx, wz);
        for (let k = 0; k < 8; k++) { const nx = wx + DX[k], nz = wz + DZ[k], s = stat(nx, nz); if (s === 1 || solid(nx, nz)) continue; if (k & 1 && (s || si || block(wx + DX[k - 1], wz + DZ[k - 1]) || block(wx + DX[(k + 1) & 7], wz + DZ[(k + 1) & 7]))) continue; const j = i + DZ[k] * RN + DX[k], c = g + (k & 1 ? 1.414 : 1) + (s === 2 ? 4 : 0); if (rS[j] === id && rG[j] <= c) continue; rS[j] = id; rG[j] = c; rF[j] = i; const dx = Math.abs(j % RN - ax), dz = Math.abs((j / RN | 0) - az); hpush(j, c + Math.max(dx, dz) + .414 * Math.min(dx, dz)); }
      }
      if (!hit) return null; const cells = []; for (let i = b; i >= 0; i = rF[i]) cells.push(i); cells.reverse(); const res = [], X = c => c % RN + ox + .5, Z = c => (c / RN | 0) + oz + .5; let px = x0, pz = z0;
      for (let i = 1; i < cells.length; i++) { if (i === cells.length - 1) res.push(x1, z1); else if (!open(px, pz, X(cells[i + 1]), Z(cells[i + 1]))) { px = X(cells[i]); pz = Z(cells[i]); res.push(px, pz); } }
      return res;
    },
    // Push a circle out of cliffs and buildings. Returns the building touched, true for rock, or null.
    slide(pos, r, through, over) {
      let hit = null; const R = Math.ceil(r), cx = fl(pos.x), cz = fl(pos.z);
      for (let z = cz - R; z <= cz + R; z++) for (let x = cx - R; x <= cx + R; x++) {
        const t = get(x >> 5, z >> 5); if (!t) continue; const i = (z & 31) * T + (x & 31), s = t.stat[i], b = t.solid ? t.solid[i] : 0; if ((!s || (over && s === 2)) && (!b || through)) continue;
        const nx = clamp(pos.x, x, x + 1), nz = clamp(pos.z, z, z + 1); let dx = pos.x - nx, dz = pos.z - nz, d = dx * dx + dz * dz; if (d >= r * r) continue;
        if (d < 1e-6) { dx = pos.x - x - .5; dz = pos.z - z - .5; if (Math.abs(dx) > Math.abs(dz)) pos.x += Math.sign(dx || 1) * .12; else pos.z += Math.sign(dz || 1) * .12; } else { d = Math.sqrt(d); const k = (r - d) / d; pos.x += dx * k; pos.z += dz * k; }
        hit = s ? hit ?? true : G.factory.entities.get(b) ?? hit;
      }
      return hit;
    },
    // Straight line of sight past terrain, cover and buildings. ignore = a building id that does not count.
    sees(ax, ay, az, bx, by, bz, ignore = 0) {
      const dx = bx - ax, dy = by - ay, dz = bz - az, n = Math.ceil(Math.hypot(dx, dz) / .7); let look = Math.abs(dy) > 1.6; // something of the world's stands in between, or there may be a floor: a ray has to say
      for (let s = 1; s < n; s++) { const k = s / n, x = ax + dx * k, y = ay + dy * k, z = az + dz * k, cx = fl(x), cz = fl(z), t = get(cx >> 5, cz >> 5); if (!t) { if ((G.world.heightAt?.(x, z) ?? 0) > y) return false; continue; } const i = (cz & 31) * T + (cx & 31); if (t.solid && t.solid[i] && t.solid[i] !== ignore && t.top[i] > y - t.hgt[(cz & 31) * (T + 1) + (cx & 31)]) return false; if (t.stat[i]) look = true; else if (t.hgt[(cz & 31) * (T + 1) + (cx & 31)] > y) return false; }
      if (!look || !G.world.raycast) return true; const l = Math.hypot(dx, dy, dz) || 1; return !G.world.raycast({ x: ax, y: ay, z: az }, { x: dx / l, y: dy / l, z: dz / l }, l - .25);
    },
    // Nearest free ground to a point, for spawns and rescues.
    free(x, z, out, max = 12) { for (let r = 0; r < max; r++) for (let k = 0; k < 8 * Math.max(1, r); k++) { const a = k / (8 * Math.max(1, r)) * 6.283, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, cx = fl(px), cz = fl(pz); if (!wall(cx, cz, px, pz) && stat(cx, cz) !== 2 && !solid(cx, cz)) { out.x = px; out.z = pz; return true; } } return false; },
    distTo(e, x, z) { const dx = Math.max(Math.abs(e.cx - x) - e.w / 2, 0), dz = Math.max(Math.abs(e.cz - z) - e.d / 2, 0); return Math.hypot(dx, dz); },
    // Have the ground ready around a place somebody is about to be.
    prepare(x, z, r = 40) { for (let tz = fl(z - r) >> 5; tz <= fl(z + r) >> 5; tz++) for (let tx = fl(x - r) >> 5; tx <= fl(x + r) >> 5; tx++) want(tx, tz, Math.hypot(tx * T + 16 - x, tz * T + 16 - z)); },
    touch() { dirty = true; },
    // Something was built or torn down out there: look at that ground again.
    forget(x, z, r) { for (const [k, t] of tiles) if (t.tx * T < x + r && t.tx * T + T > x - r && t.tz * T < z + r && t.tz * T + T > z - r) { tiles.delete(k); want(t.tx, t.tz, 40); } lastK = -1; version++; dirty = true; },
    update(active, budget = .8) {
      const t0 = performance.now(); clock += G.time.dt; routes = 0; if (G.world?.gates !== worldKey) { worldKey = G.world?.gates; tiles.clear(); queue.clear(); half = making = null; stamped = []; lastK = -1; built = 0; version++; job = null; dirty = true; for (const f of fields.values()) f.ok = false; A.prepare(0, 0, 100); } // new seed, new world
      if (queue.size) stream(t0 + (active ? 1.1 : 2)); tScan -= G.time.dt; if (dirty || tScan <= 0) { dirty = false; tScan = 1.5; stamp(); }
      if (active) while (performance.now() - t0 < budget) { if (!job) { const f = choose(); if (!f) break; begin(f); if (!job) continue; } if (flood(384)) finish(); } A.ms = performance.now() - t0;
    },
    // Tests and loading screens: do everything now.
    settle() { A.update(false); stream(Infinity); stamp(); stream(Infinity); stamp(); for (let n = 0; n < 2; n++) { for (const f of fields.values()) { begin(f); if (job) { flood(INF); finish(); } } stream(Infinity); } },
    reset() { fields.clear(); job = null; dirty = true; },
  };
  for (const ev of ['place', 'remove', 'ent:die']) G.bus.on(ev, () => { dirty = true; });
  return A;
}
