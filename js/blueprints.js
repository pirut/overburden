// Lays out a complete working base around the core from what the map offers. Nothing here assumes where ore, cliffs or
// roads are: it looks for patches, puts mines on them, finds room for furnace and generator banks, picks the side with
// the best ground for a gun line, and routes belts between them. Whatever does not fit is left out.
//
//   const P = createPlanner(G)   P.chooseFront() → {r, dist, half}   P.defence(...)   P.works(patch, drills, type, n)
//   P.shop(face, off, type, recipe)   P.route(from, goal, x, z, item)   P.toCore(from, item)   P.wireUp()   P.prime()
// Everything is placed with { free, silent }. Rules used (see factory.js): machines hand their product out of their front,
// loader arms take from the cell behind them (belt, machine or core) and give to the cell in front.
const N = 104, H = N / 2, idx = (x, z) => (x + H) * N + z + H, inside = (x, z) => x >= -H && x < H && z >= -H && z < H;

export function createPlanner(G) {
  const F = G.factory, W = G.world, { DIRS, BUILDINGS } = G.cfg, ents = [], fills = [], state = new Uint8Array(N * N); // 0 unknown 1 free 2 no
  const low = new Uint8Array(N * N); // cells where only belts may go (camera paths)
  const size = type => BUILDINGS[type].size;
  function free(x, z, tall = true) {
    if (!inside(x, z)) return false; const k = idx(x, z); if (tall && low[k]) return false; if (state[k] === 0) state[k] = W.isBuildable(x, z) && !(x >= -2 && x <= 2 && z >= -2 && z <= 2) ? 1 : 2;
    return state[k] === 1;
  }
  const ore = (x, z) => W.oreAt(x, z), take = (x, z) => { if (inside(x, z)) state[idx(x, z)] = 2; };
  function put(type, gx, gz, rot = 0, opts = {}) {
    const [w, d] = size(type); for (let x = gx; x < gx + w; x++) for (let z = gz; z < gz + d; z++) if (!free(x, z, type !== 'belt' && type !== 'tunnel')) return null;
    const e = F.place(type, gx, gz, rot & 3, { free: true, silent: true, ...opts }); if (!e) return null;
    for (let x = gx; x < gx + w; x++) for (let z = gz; z < gz + d; z++) take(x, z); ents.push(e); return e;
  }

  // ---- local frames: a runs along direction r, b to its right ------------------------------------------------------------
  function frame(ox, oz, r) {
    const u = DIRS[r & 3], v = DIRS[(r + 1) & 3];
    return { r, cell: (a, b) => [ox + u[0] * a + v[0] * b, oz + u[1] * a + v[1] * b], rot: q => (r + q) & 3,
      put(type, a, b, q, opts) { const s = size(type)[0], [x0, z0] = this.cell(a, b), [x1, z1] = this.cell(a + s - 1, b + s - 1); return put(type, Math.min(x0, x1), Math.min(z0, z1), r + q, opts); },
      open(a0, a1, b0, b1, noOre = true) { for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) { const [x, z] = this.cell(a, b); if (!free(x, z) || (noOre && ore(x, z))) return false; } return true; } };
  }

  // ---- belts: shortest path with few corners, ducking under things when it must ---------------------------------------------
  // from = {x, z, rot} of a belt already placed. goal(x, z) says whether a cell is a place to deliver to.
  const cost = new Float32Array(N * N * 4), prev = new Int32Array(N * N * 4), heap = [], hk = [];
  const push = (s, k) => { let i = heap.length; heap.push(s); hk.push(k); while (i) { const p = (i - 1) >> 1; if (hk[p] <= hk[i]) break; swap(i, p); i = p; } };
  const swap = (i, j) => { let t = heap[i]; heap[i] = heap[j]; heap[j] = t; t = hk[i]; hk[i] = hk[j]; hk[j] = t; };
  const pop = () => { const s = heap[0], a = heap.pop(), b = hk.pop(); if (heap.length) { heap[0] = a; hk[0] = b; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && hk[l] < hk[m]) m = l; if (r < heap.length && hk[r] < hk[m]) m = r; if (m === i) break; swap(i, m); i = m; } } return s; };
  function route(from, goal, tx, tz, item, limit = 9000) {
    cost.fill(1e9); prev.fill(-1); heap.length = hk.length = 0; const est = (x, z) => Math.max(0, Math.abs(x - tx) + Math.abs(z - tz) - 3), s0 = idx(from.x, from.z) * 4 + from.rot; cost[s0] = 0; push(s0, est(from.x, from.z)); let end = -1;
    while (heap.length && limit--) {
      const s = pop(), d = s & 3, k = s >> 2, x = (k / N | 0) - H, z = k % N - H, c = cost[s], [dx, dz] = DIRS[d], nx = x + dx, nz = z + dz;
      if (goal(nx, nz)) { end = s; break; } if (!inside(nx, nz)) continue;
      if (free(nx, nz, false)) for (let q = 0; q < 4; q++) { if (q === ((d + 2) & 3)) continue; const t = idx(nx, nz) * 4 + q, w = c + 1 + (q === d ? 0 : 1.6) + (ore(nx, nz) ? 2 : 0); if (w < cost[t]) { cost[t] = w; prev[t] = s; push(t, w + est(nx, nz)); } }
      if (free(nx, nz, false)) for (let n = 2; n <= BUILDINGS.tunnel.reach; n++) { const ex = nx + dx * n, ez = nz + dz * n; if (!inside(ex, ez) || !free(ex, ez, false)) continue; const t = idx(ex, ez) * 4 + d, w = c + 7 + n; if (w < cost[t]) { cost[t] = w; prev[t] = s; push(t, w + est(ex, ez)); } }
    }
    if (end < 0) return null; const path = []; for (let s = end; s !== s0; s = prev[s]) path.push(s); path.reverse(); const line = []; let px = from.x, pz = from.z;
    for (const s of path) {
      const d = s & 3, k = s >> 2, x = (k / N | 0) - H, z = k % N - H, hop = Math.abs(x - px) + Math.abs(z - pz) > 1;
      if (hop) { const [dx, dz] = DIRS[d], a = put('tunnel', px + dx, pz + dz, d), b = put('tunnel', x, z, d); if (a) line.push(a); if (b) line.push(b); } else { const e = put('belt', x, z, d); if (e) line.push(e); }
      px = x; pz = z;
    }
    if (item) fills.push([line, item]); return line;
  }
  const toCore = (from, item) => route(from, (x, z) => x >= -2 && x <= 2 && z >= -2 && z <= 2, 0, 0, item);
  // A lane that found no way home stops short, so it can't spill onto whatever lies ahead.
  function cap(lane) { const e = lane.pop(), i = ents.indexOf(e); if (!e) return; if (i >= 0) ents.splice(i, 1); F.dropEnt ? F.dropEnt(e.id, true) : F.remove(e, { refund: false, silent: true }); state[idx(e.gx, e.gz)] = 2; }
  const tip = e => ({ x: e.gx, z: e.gz, rot: e.rot });

  // ---- a mine: one belt through the patch, drills on both sides facing it -----------------------------------------------------
  function mine(p, want, least = 1) {
    const R = Math.ceil(p.r) + 1, cx = Math.round(p.x), cz = Math.round(p.z); let best = null;
    for (let r = 0; r < 4; r++) {
      const u = DIRS[r], toward = -(p.x * u[0] + p.z * u[1]); if (toward < 2) continue; // must head for the core
      for (let off = -3; off <= 3; off++) for (let phase = 0; phase < 2; phase++) {
        const f = frame(cx, cz, r), spots = [];
        for (let a = R + phase; a >= -R - 2; a -= 2) for (const side of [1, -1]) { // nearest the core first
          let n = 0, ok = true; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const [x, z] = f.cell(a + i, off + side * (1 + j)); if (!free(x, z)) ok = false; else if (ore(x, z)?.item === p.item) n++; } if (ok && n >= 2) spots.push({ a, side, n });
        }
        // take the best run
        spots.sort((s, t) => t.n - s.n || t.a - s.a); const use = spots.slice(0, want); if (use.length < least) continue; const a0 = Math.min(...use.map(s => s.a)), a1 = Math.max(...use.map(s => s.a)) + 1; let ok = true; for (let a = a0; a <= a1 + 1; a++) { const [x, z] = f.cell(a, off); if (!free(x, z, false)) ok = false; } if (!ok) continue;
        const score = use.reduce((s, q) => s + q.n, 0) * 2 - (a1 - a0) * .6 + toward * .15; if (!best || score > best.score) best = { score, r, off, use, a0, a1 };
      }
    }
    if (!best) return null; const f = frame(cx, cz, best.r), line = [], drills = [];
    for (let a = best.a0; a <= best.a1 + 1; a++) { const e = f.put('belt', a, best.off, 0); if (e) line.push(e); }
    for (const s of best.use) { const d = f.put('drill', s.a, s.side > 0 ? best.off + 1 : best.off - 2, s.side > 0 ? 3 : 1); if (d) drills.push(d); }
    fills.push([line, p.item]); return line.length ? { line, drills, end: tip(line.at(-1)), item: p.item } : null;
  }

  // ---- a bank: a feed belt with loader arms and machines on one or both sides, and product belts outside ---------------------------
  // Finds its own spot between the mine and the core. Returns the feed's first cell and the ends of the product belts.
  function bank(type, n, from, { sides = [1, -1], out = true, near = [0, 0], score: extra } = {}) {
    const wide = out ? 4 : 3, len = n * 2, b0 = sides.includes(-1) ? -wide : 0, b1 = sides.includes(1) ? wide : 0; let best = null;
    const mx = from.x * .55 + near[0] * .45, mz = from.z * .55 + near[1] * .45;
    for (let r = 0; r < 4; r++) for (let dx = -13; dx <= 13; dx++) for (let dz = -13; dz <= 13; dz++) {
      const ox = Math.round(mx) + dx, oz = Math.round(mz) + dz, f = frame(ox, oz, r); if (!free(ox, oz)) continue;
      const [ex, ez] = f.cell(len, 0), back = f.cell(-1, 0); if (!free(back[0], back[1], false)) continue;
      const s = Math.abs(ox - from.x) + Math.abs(oz - from.z) + (Math.abs(ex - near[0]) + Math.abs(ez - near[1])) * .9 + (r === from.rot ? 0 : 3) + (extra ? extra(...f.cell(len / 2, 0)) : 0); if (best && s >= best.s) continue;
      if (f.open(-1, len + 2, b0, b1)) best = { s, f }; // room to turn at the far end: a lane must never face another line
    }
    if (!best) return null; const f = best.f, feed = [], machines = [], ends = [];
    for (let a = 0; a < len; a++) { const e = f.put('belt', a, 0, 0); if (e) feed.push(e); }
    for (const s of sides) {
      for (let i = 0; i < n; i++) { f.put('inserter', i * 2, s, s > 0 ? 1 : 3); const m = f.put(type, i * 2, s > 0 ? 2 : -3, s > 0 ? 1 : 3); if (m) machines.push(m); }
      if (out) { const lane = []; for (let a = 0; a <= len; a++) { const e = f.put('belt', a, s * 4, 0); if (e) lane.push(e); } if (lane.length) ends.push({ ...tip(lane.at(-1)), lane }); }
    }
    return { f, feed, machines, ends, first: [feed[0].gx, feed[0].gz], len };
  }
  // Mine → bank, joined.
  function works(patch, drills, type, n, opts) {
    const m = mine(patch, drills); if (!m) return null; let b = null; for (let k = n; k > 0 && !b; k--) b = bank(type, k, m.end, k > 1 ? opts : { ...opts, sides: [1] }); if (!b) { const l = toCore(m.end, patch.item); return { mine: m, bank: null, line: l }; }
    const [x, z] = b.first; const ok = route(m.end, (a, c) => a === x && c === z, x, z, patch.item); fills.push([b.feed, patch.item, ok ? 1 : 0]); return { mine: m, bank: b, line: ok };
  }

  // ---- where to make a stand: the side of the core with open ground, no ore under the guns, and a road to watch ----------------------
  function chooseFront(sun) {
    let best = null; const open = (x, z) => inside(x, z) && free(x, z);
    for (let r = 0; r < 4; r++) for (const [dist, half] of [[17, 13], [14, 13], [16, 9], [12, 9]]) {
      const u = DIRS[r], face = r < 2 ? 2 : -2, f = frame(u[0] ? face : 0, u[1] ? face : 0, r); let trunk = 0, row = 0, rows = 0, field = 0, fields = 0;
      for (let a = 1; a <= dist; a++) for (let b = -1; b <= 1; b++) { const [x, z] = f.cell(a, b); if (open(x, z) && !ore(x, z)) trunk++; } if (trunk < dist * 3) continue;
      for (let a = dist; a <= dist + 7; a++) for (let b = -half - 4; b <= half + 4; b++) { const [x, z] = f.cell(a, b); rows++; if (open(x, z) && !ore(x, z)) row++; }
      for (let a = dist + 8; a <= dist + 26; a += 2) for (let b = -10; b <= 14; b += 2) { const [x, z] = f.cell(a, b); fields++; if (!W.isBlocked?.(x + .5, z + .5) && Math.abs(W.heightAt?.(x + .5, z + .5) ?? 0) < 1.5) field++; }
      let road = 0; for (const g of W.gates ?? []) { const l = Math.hypot(g.x, g.z) || 1; road = Math.max(road, (g.x * u[0] + g.z * u[1]) / l); }
      const s = row / rows * 14 + field / fields * 7 + road * 2 + half * .12 + (sun ? (sun.x * u[0] + sun.z * u[1]) * 2.2 : 0); if (row / rows > .7 && field / fields > .4 && (!best || s > best.s)) best = { s, r, dist, half };
    }
    return best;
  }

  // ---- defence: an assembler on a core face makes rounds, a belt takes them to a row of guns --------------------------------------
  function defence(r, dist, half = 13, gap = () => false) {
    const face = r === 0 || r === 1 ? 2 : -2, u = DIRS[r], f = frame(u[0] ? face : 0, u[1] ? face : 0, r), turrets = [], ammo = [];
    f.put('inserter', 1, 0, 0); const maker = f.put('assembler', 2, -1, 0, { recipe: 'rounds' });
    for (let a = 5; a < dist; a++) { const e = f.put('belt', a, 0, 0); if (e) ammo.push(e); }
    f.put('splitter', dist, 0, 0); const mid = f.put('turret', dist + 1, 0, 0) ; if (mid) turrets.push(mid);
    for (const s of [1, -1]) {
      const guns = [4, 9, 13].filter(b => b <= half + 1), row = []; const last = guns.at(-1);
      for (let b = 1; b <= last; b++) { const e = f.put('belt', dist, s * b, s > 0 ? 1 : 3); if (!e) break; row.push(e); }
      guns.forEach((b, i) => { if (row.length < b) return; if (i === 1) { const t = f.put('tesla', dist + 2, s > 0 ? b : -b - 1, 0); if (t) turrets.push(t); return; } f.put('inserter', dist + 1, s * b, 0); const t = f.put('turret', dist + 2, s > 0 ? b : -b - 1, 0); if (t) turrets.push(t); });
      ammo.push(...row);
    }
    fills.push([ammo, 'rounds', .55]);
    // blast walls out front, in short runs with gaps to walk through
    for (let b = -half - 3; b <= half + 3; b++) { if (((b + 60) % 8) > 5 || gap(b)) continue; f.put('wall', dist + 7, b, 0); } for (const s of [1, -1]) for (let a = 4; a < 7; a++) f.put('wall', dist + a, s * (half + 4), 0);
    for (const b of [-7, 7]) f.put('lamp', dist + 4, b, 0);
    return { f, r, dist, turrets, maker, ammo, front: f.cell(dist + 7, 0) };
  }

  // A machine fed straight from the core, its product looping back in.
  function shop(face, off, type, recipe) {
    const u = DIRS[face], e = face < 2 ? 2 : -2, f = frame(u[0] ? e : 0, u[1] ? e : 0, face);
    if (!f.open(1, 4, off - 1, off + 3)) return null; const arm = f.put('inserter', 1, off, 0), m = f.put(type, 2, off - 1, 1, { recipe }); if (!m) return null;
    const line = [f.put('belt', 3, off + 2, 2), f.put('belt', 2, off + 2, 2), f.put('belt', 1, off + 2, 2)].filter(Boolean); fills.push([line, recipe, .7]); return { m, arm, line };
  }

  // ---- power: greedy cover. Each pole goes where it reaches the most machines still in the dark, linked to the rest --------------------
  function wireUp() {
    const need = ents.filter(e => e.def.power && e.type !== 'pole'), poles = [], R = BUILDINGS.pole.supply, LINK = BUILDINGS.pole.link, dark = new Set(need), S0 = BUILDINGS.core.supply;
    const covered = (e, x, z, r) => x + r >= e.gx && x - r <= e.gx + e.w - 1 && z + r >= e.gz && z - r <= e.gz + e.d - 1;
    for (const e of need) if (covered(e, 0, 0, S0)) dark.delete(e);
    const linked = (x, z) => { const qx = Math.max(0, Math.abs(x) - 2.5), qz = Math.max(0, Math.abs(z) - 2.5); if (Math.hypot(qx, qz) <= LINK) return true; for (const p of poles) if (Math.hypot(p.gx - x, p.gz - z) <= LINK) return true; return false; };
    for (let guard = 0; dark.size && guard < 60; guard++) {
      let best = null, bs = 0; const seen = new Set(); // candidates: free cells around machines still in the dark
      for (const e of dark) for (let x = e.gx - R; x < e.gx + e.w + R; x++) for (let z = e.gz - R; z < e.gz + e.d + R; z++) {
        const k = x * 1000 + z; if (seen.has(k)) continue; seen.add(k); if (!free(x, z) || ore(x, z) || !linked(x, z)) continue; let s = 0; for (const q of dark) if (covered(q, x, z, R)) s += 1; s -= Math.hypot(x, z) * .002; if (s > bs) { bs = s; best = [x, z]; }
      }
      if (!best) { // nothing in reach yet: step toward the nearest machine in the dark
        let nd = 1e9; for (const e of dark) { const src = [[0, 0, 13], ...poles.map(p => [p.gx, p.gz, LINK])]; for (const [sx, sz, reach] of src) { const d = Math.hypot(e.cx - sx, e.cz - sz); if (d >= nd) continue; for (let l = Math.min(reach, d) - .5; l > 3; l -= 1) { const x = Math.round(sx + (e.cx - sx) / d * l), z = Math.round(sz + (e.cz - sz) / d * l); if (free(x, z) && linked(x, z)) { nd = d; best = [x, z]; break; } } } } if (!best) break;
      }
      const p = put('pole', best[0], best[1]); if (!p) { take(best[0], best[1]); continue; } poles.push(p); for (const e of [...dark]) if (covered(e, p.gx, p.gz, R)) dark.delete(e);
    }
    return { poles, dark: dark.size };
  }

  // ---- fill belts and machines so the base looks like it has been running for an hour --------------------------------------------------
  function prime() {
    F.flush?.(); let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; const f0 = { back: 0, left: 1, right: 2 };
    for (const [line, item, dense = .85] of fills) for (const e of line ?? []) {
      if (e.type !== 'belt' || (F.entities.get && F.entities.get(e.id) !== e)) continue; const it = []; for (let i = 2; i >= 0; i--) if (rnd() < dense) it.push(item, i / 3 + .04, f0[e.from] ?? 0, -1);
      if (F.applyEnt && F.packEnt) F.applyEnt({ ...F.packEnt(e), it }, true); else for (let i = 0; i < it.length; i += 4) e.items.push({ id: it[i], t: it[i + 1] });
    }
  }
  // Machines no pole could reach would stand there dead: take them away again.
  function dropDark() { for (let i = ents.length - 1; i >= 0; i--) { const e = ents[i]; if (e.def.power > 0 && !e.net) { ents.splice(i, 1); F.dropEnt ? F.dropEnt(e.id, true) : F.remove(e, { refund: false, silent: true }); } } }
  return { put, free, frame, chooseFront, dropDark, route, toCore, cap, mine, bank, works, defence, shop, wireUp, prime, ents, fills, take, ore,
    reserve(x, z, r) { for (let a = Math.floor(x - r); a <= x + r; a++) for (let b = Math.floor(z - r); b <= z + r; b++) if (inside(a, b) && Math.hypot(a + .5 - x, b + .5 - z) <= r) low[idx(a, b)] = 1; } };
}
