// The endless world as pure functions of (seed, x, z). No THREE, no DOM, no state that depends on visiting order.
//
// Layers, each built only from the ones before it:
//   biome sites   a 620 m jittered lattice; neighbours always differ; borders blend over about 90 m
//   regions       a 260 m jittered lattice of flat basins; every region has a road one step nearer home, plus loops
//   fields        per grid vertex: D (signed distance to basins and roads), smooth height, terraces, biome weights
//   contents      per region: ore, camp, landmark, plant (uses fields)
//   objects       per 120 m tile: rock columns, boulders, vegetation, walk/build masks (uses fields and contents)
//
// D holds the land together. Inside a basin or road D < 0 and the ground is flat or a gentle grade; outside, each biome
// shapes the ground as D grows: terraces in the quarry, set-back mesas in the canyon, open hills in the forest, and so on.
//
// Determinism: decisions use only + - * / sqrt floor and integer hashes. Browsers disagree in the last bit of Math.sin,
// so sin/cos/atan2 here are local polynomials.
const { floor, sqrt, abs, min, max, PI, imul, round } = Math, TAU = PI * 2;
export const TILE = 120, CELL = 1.875, REGION = 260, SITE = 620, CH = 12, REACH = 60;
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const smooth = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapA = a => a - TAU * floor(a / TAU + .5);
export const hypot = (x, z) => sqrt(x * x + z * z);
export function dsin(x) { x = wrapA(x); if (x > PI / 2) x = PI - x; else if (x < -PI / 2) x = -PI - x; const q = x * x; return x * (1 + q * (-1 / 6 + q * (1 / 120 + q * (-1 / 5040 + q * (1 / 362880 - q / 39916800))))); }
export const dcos = x => dsin(x + PI / 2);
export function datan2(y, x) { const ax = abs(x), ay = abs(y), z = min(ax, ay) / (max(ax, ay) || 1), q = z * z; let a = z * (.9998660 + q * (-.3302995 + q * (.1801410 + q * (-.0851330 + q * .0208351)))); if (ay > ax) a = PI / 2 - a; if (x < 0) a = PI - a; return y < 0 ? -a : a; }
export const mix = (a, b) => { let h = imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ imul(b + 0x7F4A7C15 | 0, 0xC2B2AE35); h = imul(h ^ h >>> 15, 0x2545F491); return (h ^ h >>> 13) >>> 0; };
export const hash2 = (s, i, j) => mix(mix(s, i), j);
export function seeded(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = imul(s ^ s >>> 15, 1 | s); t = t + imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const _rv = seeded(11), VAL = new Float32Array(65536).map(() => _rv());
export function noise2(x, y) {
  const xi = floor(x), yi = floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), a = (yi & 255) << 8, b = (yi + 1 & 255) << 8, c = xi & 255, d = xi + 1 & 255, p = VAL[a | c], q = VAL[b | c];
  return (p + (VAL[a | d] - p) * u) * (1 - v) + (q + (VAL[b | d] - q) * u) * v;
}

// ---------------------------------------------------------------- biomes
export const BIOMES = ['frost', 'canyon', 'forest', 'dunes', 'steppe', 'slate', 'ash'], NB = 7;
export const BIOME_NAME = { frost: 'Frozen quarry', canyon: 'Red canyon', forest: 'Pine forest', dunes: 'Pale dunes', steppe: 'Windswept steppe', slate: 'Rain highland', ash: 'Ash field' };
export const SURFACE = { frost: 'snow', canyon: 'sand', forest: 'dirt', dunes: 'sand', steppe: 'grass', slate: 'mud', ash: 'ash' };
const CYCLE = [0, 5, 2, 4, 3, 1]; // frost, slate, forest, steppe, dunes, canyon: neighbours that make sense together
// Rock dressing per terraced biome: r size, loose position scatter, turn yaw scatter, lean, gap missing fronts, slab squash
export const TIERS = {
  0: [{ r: .66, loose: .14, turn: .5, lean: .035, gap: .3 }, { r: 1.3, loose: .4, turn: 3, lean: .10, gap: .3 }, { r: 1.0, loose: .16, turn: .5, lean: .035, gap: .35 }, { r: 1.95, loose: .5, turn: 3, lean: .10, gap: .3 }],
  1: [{ r: 1.35, loose: .6, turn: 3, lean: .05, gap: .45 }, { r: 1.75, loose: .6, turn: 3, lean: .05, gap: .45 }, { r: 1.9, loose: .6, turn: 3, lean: .06, gap: .4 }, null],
  5: [{ r: 1.25, loose: .45, turn: .4, lean: .09, gap: .5, slab: 1 }, { r: 1.5, loose: .5, turn: .4, lean: .10, gap: .4, slab: 1 }, { r: 1.7, loose: .5, turn: .4, lean: .10, gap: .4, slab: 1 }, null],
  6: [{ r: 1.05, loose: .7, turn: 3, lean: .5, gap: .35 }, null, null, null],
};

// ---------------------------------------------------------------- the world object: seeded constants and memoised lattices
// Three to five of the eight neighbours, unevenly: never all on one side, never a perfect cross.
function pickGates(rnd) { for (;;) { const g = [], n = rnd() < .36 ? 3 : rnd() < .88 ? 4 : 5; while (g.length < n) { const k = rnd() * 8 | 0; if (!g.includes(k)) g.push(k); } g.sort((a, b) => a - b); const gaps = g.map((k, i) => (g[(i + 1) % n] - k + 8) % 8); if (Math.max(...gaps) > 4 || gaps.filter(v => v === 1).length > n - 3 || gaps.every(v => v === 2)) continue; return g; } }
export function makeWorld(seed, salt = 0, gen = 4, cap = null, busy = []) { // gen 1: worlds saved before roads learned to wander; 2: before the factory needed the room; 3: before anybody lived here
  const s = mix(seed, salt * 7919), rnd = seeded(s), W = { seed: seed >>> 0, salt, s, gen, nodes: new Map(), sunA: rnd() * TAU, off: [rnd() * 250, rnd() * 250, rnd() * 250, rnd() * 250], sites: new Map(), regions: new Map(), edges: new Map(), cuts: [], start: rnd() * 6 | 0, dirI: rnd() < .5 ? 1 : 5, dirJ: rnd() < .5 ? 2 : 4, strike: rnd() * TAU };
  const n = 3 + (rnd() * 3 | 0), ring = [0, 1, 2, 3, 4, 5, 6, 7]; // which of the eight neighbours get a gate into home
  const gates = gen > 1 ? pickGates(rnd) : n === 5 ? (() => { const a = rnd() * 2 | 0, g = [a, a + 2, a + 4, a + 6]; g.push((g[rnd() * 4 | 0] + 1) % 8); return g; })() : n === 4 ? (() => { const a = rnd() * 2 | 0; return [a, a + 2, a + 4, a + 6]; })() : (() => { const a = rnd() * 8 | 0; return [a, a + 3, a + 5].map(v => v % 8); })();
  W.gateDirs = gates.sort((a, b) => a - b); W.ringLink = ring.map(k => { if (gates.includes(k)) return -1; for (let d = 1; d < 8; d++) { const a = gates.includes((k + d) % 8), b = gates.includes((k + 8 - d) % 8); if (a || b) return a && (!b || mix(s, k) & 1) ? (k + 1) % 8 : (k + 7) % 8; } return 0; });
  W.vistas = []; for (const k of [0, 2, 4, 6, 1, 3, 5, 7].sort((a, b) => mix(s, a + 50) - mix(s, b + 50))) { if (W.vistas.length >= 3) break; const [i, j] = RING[k], r = region(W, i, j), a = datan2(r.z, r.x); if (r.kind === 'lake' || W.vistas.some(v => abs(wrapA(v.a - a)) < .7)) continue; r.tall ??= TALL[(W.vistas.length + (s >>> 5)) % 3]; r.place = 0; W.vistas.push({ a, x: r.x, z: r.z, r }); }
  W.cap = null; seatOf(W, cap, busy); return W;
}
export const RING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]; // clockwise from east; +z is south
export const WINDS = ['East', 'South-east', 'South', 'South-west', 'West', 'North-west', 'North', 'North-east'];
export const TALL = ['headframe', 'stacks', 'radio'];
const mod = (a, n) => ((a % n) + n) % n, ikey = (i, j) => (i + 32768) * 65536 + j + 32768;

export function site(W, i, j) {
  const k = ikey(i, j); let s = W.sites.get(k); if (s) return s; const h = hash2(W.s ^ 0x51ab, i, j), o = i || j ? 1 : 0, ring = max(abs(i), abs(j));
  let b = CYCLE[mod(W.start + i * W.dirI + j * W.dirJ, 6)]; if (ring >= 2 && (h >>> 20) / 4096 < .17) b = 6;
  s = { x: (i + o * ((h & 1023) / 1023 - .5) * .62) * SITE, z: (j + o * ((h >>> 10 & 1023) / 1023 - .5) * .62) * SITE, b }; if (W.sites.size > 4000) W.sites.clear(); W.sites.set(k, s); return s;
}
const siteList = (W, x0, z0, x1, z1) => { const L = []; for (let j = floor((z0 - 120) / SITE + .5) - 1; j <= floor((z1 + 120) / SITE + .5) + 1; j++) for (let i = floor((x0 - 120) / SITE + .5) - 1; i <= floor((x1 + 120) / SITE + .5) + 1; i++) L.push(site(W, i, j)); return L; };
const WT = new Float32Array(NB), DS = new Float32Array(64);
function biomeWeights(W, L, x, z) { // fills WT, returns the strongest id
  const [a, b, c, d] = W.off, px = x + (noise2(x * .0062 + a, z * .0062) - .5) * 210 + (noise2(x * .027, z * .027 + b) - .5) * 34, pz = z + (noise2(x * .0062, z * .0062 + c) - .5) * 210 + (noise2(x * .027 + d, z * .027) - .5) * 34;
  let d1 = 1e9; for (let i = 0; i < L.length; i++) { const q = hypot(px - L[i].x, pz - L[i].z); DS[i] = q; if (q < d1) d1 = q; } WT.fill(0); let t = 0; for (let i = 0; i < L.length; i++) { const e = DS[i] - d1; if (e < 90) { const w = 1 - smooth(0, 90, e); WT[L[i].b] += w; t += w; } } let best = 0; for (let i = 0; i < NB; i++) { WT[i] /= t; if (WT[i] > WT[best]) best = i; } return best;
}
export function biomeAt(W, x, z, out = {}) { const L = siteList(W, x, z, x, z), b = biomeWeights(W, L, x, z); out.index = b; out.id = BIOMES[b]; out.name = BIOME_NAME[out.id]; const w = out.weights ??= {}; for (let i = 0; i < NB; i++) w[BIOMES[i]] = WT[i]; return out; }

// ---------------------------------------------------------------- regions and roads
const BT = 96;
export const basinR = (b, a) => { a = a / TAU; a = (a - floor(a)) * BT; const i = min(BT - 1, a | 0); return b.tab[i] + (b.tab[i + 1] - b.tab[i]) * (a - i); };
function blob(o, rnd, r, amp, lo, hi) { const tab = o.tab = new Float32Array(BT + 1), w = [2, 3, 4, 5, 7].map((k, i) => [k, amp * [1, .85, .6, .4, .22][i] * (.35 + .65 * rnd()), rnd() * TAU]); let mx = 0, mn = 1e9; for (let i = 0; i <= BT; i++) { const a = i % BT / BT * TAU; let v = 1; for (const [k, m, p] of w) v += m * dsin(k * a + p); v = tab[i] = clamp(r * v, lo, hi); mx = max(mx, v); mn = min(mn, v); } o.r = r; o.rMax = mx; o.rMin = mn; }
export function region(W, i, j) {
  const k = ikey(i, j); let g = W.regions.get(k); if (g) return g; const h = hash2(W.s ^ 0x7e61, i, j), rnd = seeded(h), home = !i && !j, jx = (rnd() - .5) * .34 * REGION, jz = (rnd() - .5) * .34 * REGION;
  g = { i, j, key: k, id: `${i}_${j}`, h, home, x: home ? 0 : i * REGION + jx, z: home ? 0 : j * REGION + jz }; const dist = hypot(g.x, g.z), u = rnd(); g.dist = dist; g.level = clamp(1 + floor((dist - 180) / 420), 1, 5);
  if (home) { if (W.gen > 2) blob(g, rnd, 84 + 8 * rnd(), .09, 80, 97); else blob(g, rnd, 60 + 8 * rnd(), .115, 56, 75); } else blob(g, rnd, u < .2 ? 42 + 14 * rnd() : u < .36 ? 19 + 6 * rnd() : 26 + 16 * rnd(), .14, 15, 70);
  g.biome = biomeWeights(W, siteList(W, g.x, g.z, g.x, g.z), g.x, g.z);
  const q = rnd(); g.kind = home ? 'home' : q < .10 && g.r > 22 ? 'lake' : q < .72 ? 'camp' : q < .86 ? 'works' : 'wild'; if (!home && max(abs(i), abs(j)) === 1 && g.kind !== 'lake') g.kind = 'camp'; g.tall = !home && g.r > 24 && g.kind !== 'lake' && rnd() < .12 ? TALL[rnd() * 3 | 0] : null; g.place = !home && !g.tall && g.r > 21 && g.kind !== 'lake' && rnd() < .72 ? 1 : 0; // place = a spot worth finding, of the biome's own kind
  if (W.gen > 3 && !home) settle(W, g); if (W.cap && W.cap[0] === i && W.cap[1] === j) crown(W, g);
  if (W.regions.size > 3000) W.regions.clear(); W.regions.set(k, g); return g;
}
// Where people live. g.town: 1 town, 2 city. g.lake: built round a lake of its own. A town is close to home, a lake town and two more come
// next, a city and others beyond, and after that it is up to the dice. Every one of them has a garrison in the square.
export const TOWNS = ['Velmost', 'Upper Grubnik', 'Lower Grubnik', 'Dromsk', 'Vantgrad', 'Potchka', 'Zelmin', 'Murkovo', 'Orlograd', 'Trubnik', 'Skrelm', 'Goosefold', 'Kessikovo', 'Bad Murk', 'New Vantgrad', 'Plumsk', 'Yelnitz', 'Dunkovar', 'Saint Orlo', 'Tramsk', 'Fizkovar', 'Gremsk', 'Old Vantgrad', 'Ploshtin', 'Hollow Dromsk', 'Vormost', 'Lesser Vant', 'Slodz'];
export const LAKES = ['Vant-on-Lake', 'Klemport', 'Murkmere', 'Lake Grubnik', 'Port Orlo', 'Shallow End', 'Naval Base 1', 'Reedwater', 'Coldwater', 'Klem Bay', 'Upper Shallows', 'Fort Puddle', 'Vant Lido', 'Gremsk Harbour', 'Tern Rock', 'Lake Orlo'];
const chosen = (W, g, n, k) => { const c = []; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (max(abs(i), abs(j)) === n) c.push(i * 1000 + j); const s = hash2(W.s, 53, n) % c.length; for (let t = 0; t < k; t++) if (c[(s + floor(t * c.length / k)) % c.length] === g.i * 1000 + g.j) return t; return -1; };
function settle(W, g) {
  const m = max(abs(g.i), abs(g.j)), h = hash2(W.s ^ 0x7041, g.i, g.j), u = (h & 4095) / 4096, wet = g.biome !== 1 && g.biome !== 3 && g.biome !== 6, t = m === 1 ? chosen(W, g, 1, 1) : m === 2 ? chosen(W, g, 2, 4) : m === 3 ? chosen(W, g, 3, 5) : -1; let kind = 0, lake = 0;
  if (m === 1) kind = t === 0 ? 1 : 0; else if (m === 2) { if (t >= 0) { kind = 1; lake = t < 2 ? 1 : 0; } } else if (m === 3) { if (t >= 0) { kind = t === 0 ? 2 : 1; lake = t === 1 || t === 3 ? 1 : 0; } } else if (u < .20) { kind = u < .05 ? 2 : 1; lake = u > .13 ? 1 : 0; }
  if (!kind) return; g.kind = 'town'; g.town = kind; g.lake = kind === 1 && lake && wet ? 1 : 0; g.tall = null; g.place = 0; g.level = clamp(kind === 2 ? g.level + 1 : g.level, 1, 5); const q = seeded(h); blob(g, q, kind === 2 ? 78 + 8 * q() : g.lake ? 62 + 6 * q() : 56 + 8 * q(), kind === 2 ? .07 : .09, 44, 94);
  const L = g.lake ? LAKES : TOWNS, n = W.s % L.length; g.name = L[mod(n + g.i + g.j * (g.lake ? 4 : 6), L.length)];
}
// The capital: one region about a kilometre out, whatever the dice said about it, with the palace on its square. A saved game that never
// had one gets it too, away from everything its player has built (busy: [x, z]). Two roads through it and at most one more, so that
// there is a side without any for the palace.
export const CAPITAL = 'Vantopol';
function seatOf(W, cap, busy) {
  const cells = []; for (let n = 4; n < 7; n++) { const c = []; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (max(abs(i), abs(j)) === n && abs(i) + abs(j) <= n + 2) c.push([i, j]); c.sort((a, b) => hash2(W.s ^ 0x3caf, a[0], a[1]) - hash2(W.s ^ 0x3caf, b[0], b[1])); cells.push(...c); }
  for (const c of Array.isArray(cap) ? [cap] : cells) { const x = c[0] * REGION, z = c[1] * REGION; if (!cap && busy.some(b => abs(b[0] - x) < 400 && abs(b[1] - z) < 400)) continue; W.regions.delete(ikey(c[0], c[1])); W.nodes.clear(); W.edges.clear(); W.cap = [c[0], c[1]]; if (cap || roomy(W, c)) return; W.regions.delete(ikey(c[0], c[1])); W.nodes.clear(); W.edges.clear(); W.cap = null; }
}
// Nothing may drive through the president's house: 100 m behind the road and 45 to either side
function roomy(W, c) {
  const g = region(W, c[0], c[1]), n = node(W, c[0], c[1]); if (n.forks.size > 1) return false; const l = hypot(g.x - n.x, g.z - n.z), ux = (g.x - n.x) / l, uz = (g.z - n.z) / l;
  return edgesOf(W, c[0], c[1]).every(e => e.pts.every(([x, z]) => { const a = (x - n.x) * ux + (z - n.z) * uz, b = (x - n.x) * -uz + (z - n.z) * ux; return !(a > 9 && a < 100 && abs(b) < 45); }));
}
function crown(W, g) { g.kind = 'town'; g.town = 2; g.capital = 1; g.lake = 0; g.tall = null; g.place = 0; g.level = 5; g.name = CAPITAL; g.x = g.i * REGION + (g.x - g.i * REGION) * .4; g.z = g.j * REGION + (g.z - g.j * REGION) * .4; blob(g, seeded(hash2(W.s ^ 0x1ca9, g.i, g.j)), 91, .045, 85, 94); }
// The lake of a lake town: on the far side of the basin from the road, reaching almost to it. {x, z, r}
export function lakeOf(W, g) { if (g.lk) return g.lk; const n = node(W, g.i, g.j), dx = g.x - n.x, dz = g.z - n.z, l = hypot(dx, dz) || 1, r = g.r * .60; const d = 17 + r; return g.lk = { x: n.x + dx / l * d, z: n.z + dz / l * d, r }; }
// Where region (i,j) sends its road towards home.
function parent(W, i, j) { const m = max(abs(i), abs(j)); if (m <= 1) { const k = RING.findIndex(r => r[0] === i && r[1] === j), l = W.ringLink[k]; return l < 0 ? [0, 0] : RING[l]; } const h = hash2(W.s ^ 0x3c3c, i, j) & 1; return i && (!j || (abs(i) > 1 || abs(j) < 2) && h) ? [i - Math.sign(i), j] : j ? [i, j - Math.sign(j)] : [i - Math.sign(i), j]; }
const linked = (W, a, b) => { if (!(a[0] || a[1])) return W.gateDirs.some(k => RING[k][0] === b[0] && RING[k][1] === b[1]); if (!(b[0] || b[1])) return linked(W, b, a); const p = parent(W, a[0], a[1]), q = parent(W, b[0], b[1]); if (p[0] === b[0] && p[1] === b[1] || q[0] === a[0] && q[1] === a[1]) return true; if (abs(a[0] - b[0]) + abs(a[1] - b[1]) !== 1) return false; const f = a[0] < b[0] || a[1] < b[1] ? a : b; return (hash2(W.s ^ 0x9d17, f[0] * 2 + (a[1] === b[1] ? 1 : 0), f[1]) & 1023) < 270; };
function spline(P, step = 5) { const o = []; for (let i = 0; i < P.length - 1; i++) { const a = P[max(0, i - 1)], b = P[i], c = P[i + 1], d = P[min(P.length - 1, i + 2)], n = max(1, floor(hypot(c[0] - b[0], c[1] - b[1]) / step)); for (let j = 0; j < n; j++) { const t = j / n, u = t * t, v = u * t, f = k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * v); o.push([f(0), f(1)]); } } o.push([...P[P.length - 1]]); return o; }
// Where the roads of a region meet, and which way they run through it. Two of them, the pair that lies most nearly in line, are
// one road; the others branch off it a little further along. Past home it swings by at arm's length, and it follows a lake shore.
export function node(W, i, j) {
  const k = ikey(i, j); let o = W.nodes.get(k); if (o) return o; const g = region(W, i, j), near = i || j ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : W.gateDirs.map(d => RING[d]); if (max(abs(i), abs(j)) === 1 && abs(i) + abs(j) === 2) near.push([-i, -j]); const rnd = seeded(hash2(W.s ^ 0x4b1d, i, j)), R = (a, b) => a + (b - a) * rnd();
  const L = near.filter(([a, b]) => linked(W, [i, j], [i + a, j + b])).map(([a, b]) => { const q = region(W, i + a, j + b), l = hypot(q.x - g.x, q.z - g.z) || 1; return { k: ikey(i + a, j + b), x: (q.x - g.x) / l, z: (q.z - g.z) / l }; }); let A = L[0], B = null, bs = 2; for (const p of L) for (const q of L) if (p.k < q.k) { const s = p.x * q.x + p.z * q.z + rnd() * .5; if (s < bs) { bs = s; A = p; B = q; } }
  let tx = A ? A.x - (B?.x ?? 0) : 1, tz = A ? A.z - (B?.z ?? 0) : 0; const tl = hypot(tx, tz) || 1, w = R(-.22, .22); tx /= tl; tz /= tl; [tx, tz] = [tx * dcos(w) - tz * dsin(w), tx * dsin(w) + tz * dcos(w)]; let side = rnd() < .5 ? 1 : -1; const bend = B ? (A.x + B.x) * -tz + (A.z + B.z) * tx : 0; if (abs(bend) > .35) side = Math.sign(bend); /* the inside of the bend */ if (g.capital) for (const p of L) if (p !== A && p !== B) side = p.x * -tz + p.z * tx > 0 ? 1 : -1;
  const off = side * (g.home ? R(23, 30) : g.kind === 'lake' ? g.rMax + 2 : g.lake ? g.r * R(.30, .40) : g.capital ? g.r * .36 : g.town ? g.r * R(.26, .34) : g.r * R(.05, .4)); o = { x: g.x - tz * off, z: g.z + tx * off, tx, tz, main: [A?.k, B?.k], forks: new Map() }; for (const p of L) if (p !== A && p !== B) { let s = (p.x * tx + p.z * tz > (rnd() - .5) * .5 ? 1 : -1) * R(g.home ? 20 : 12, g.home ? 46 : 26); const far = g.home ? 30 : 16; for (const v of o.forks.values()) if (abs(v - s) < far) s = v + (v > 0 ? 1 : -1) * far * (abs(v) > far * 1.4 ? -3 : 1); o.forks.set(p.k, s); }
  if (W.nodes.size > 3000) W.nodes.clear(); W.nodes.set(k, o); return o;
}
// How a road leaves a node towards a point: from where, and in which direction.
function leave(W, g, to) { const n = node(W, g.i, g.j), l = hypot(to.x - n.x, to.z - n.z) || 1, ux = (to.x - n.x) / l, uz = (to.z - n.z) / l, f = n.forks.get(to.key), s = f !== undefined ? Math.sign(f) : n.main[0] === to.key ? 1 : n.main[1] === to.key ? -1 : ux * n.tx + uz * n.tz > 0 ? 1 : -1, d = f ?? 0; let dx = n.tx * s, dz = n.tz * s; if (f !== undefined) { dx = dx * .38 + ux; dz = dz * .38 + uz; const q = hypot(dx, dz) || 1; dx /= q; dz /= q; } return { x: n.x + n.tx * d, z: n.z + n.tz * d, dx, dz }; }
function wander(W, A, B, rnd) { // from A to B with two long, unequal swings and no bend tighter than a truck can take
  const R = (a, b) => a + (b - a) * rnd(), p = leave(W, A, B), q = leave(W, B, A), L = hypot(q.x - p.x, q.z - p.z) || 1, n = max(8, round(L / 5)), t0 = L * R(.55, 1.0), t1 = L * R(.55, 1.0), nx = -(q.z - p.z) / L, nz = (q.x - p.x) / L, s = rnd() < .5 ? 1 : -1, a1 = s * R(.02, .11) * L, a2 = (rnd() < .75 ? -s : s) * R(.03, .085) * L, a3 = R(-.03, .03) * L, f2 = R(1.6, 2.5), f3 = R(3, 4.4), p2 = R(-.5, .5), P = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = t * t, v = u * t, h0 = 2 * v - 3 * u + 1, h1 = v - 2 * u + t, h2 = -2 * v + 3 * u, h3 = v - u, w = dsin(PI * t) ** 2, o = w * (a1 + a2 * dsin(PI * f2 * t + p2) + a3 * dsin(PI * f3 * t)); P.push([p.x * h0 + p.dx * t0 * h1 + q.x * h2 - q.dx * t1 * h3 + nx * o, p.z * h0 + p.dz * t0 * h1 + q.z * h2 - q.dz * t1 * h3 + nz * o]); }
  for (let k = 0; k < 14; k++) for (let i = 2; i < n - 1; i++) { P[i][0] += ((P[i - 1][0] + P[i + 1][0]) / 2 - P[i][0]) * .5; P[i][1] += ((P[i - 1][1] + P[i + 1][1]) / 2 - P[i][1]) * .5; } return P;
}
export function edge(W, i, j, k, l) { // the road between two linked regions
  if (k < i || k === i && l < j) { [i, k] = [k, i]; [j, l] = [l, j]; } const key = `${i},${j},${k},${l}`; let e = W.edges.get(key); if (e) return e;
  let A = region(W, i, j), B = region(W, k, l); if (B.home) [A, B] = [B, A]; const rnd = seeded(hash2(mix(W.s ^ 0x1f35, i * 513 + j), k, l)), R = (a, b) => a + (b - a) * rnd(), dx = B.x - A.x, dz = B.z - A.z, L = hypot(dx, dz), ux = dx / L, uz = dz / L, side = rnd() < .5 ? 1 : -1, P = [];
  if (W.gen > 1) { /* wander() below */ } else if (A.home) { // leaves home straight, then kinks sideways so whatever waits there is hidden behind the land
    const a = datan2(uz, ux), rh = basinR(A, a), o = R(22, 31) * side, k1 = rh + R(19, 25), s2 = R(-.09, .09) * L; P.push([ux * 13, uz * 13], [ux * rh * .6, uz * rh * .6], [ux * (rh + 5), uz * (rh + 5)], [ux * k1 - uz * o, uz * k1 + ux * o], [lerp(ux * k1, B.x, .55) - uz * s2, lerp(uz * k1, B.z, .55) + ux * s2], [B.x - ux * B.r * .5, B.z - uz * B.r * .5], [B.x, B.z]);
  } else { const o1 = R(.04, .19) * L * side, o2 = R(-.17, .12) * L * side, p = (t, o) => [lerp(A.x, B.x, t) - uz * o, lerp(A.z, B.z, t) + ux * o]; P.push([A.x, A.z], p(A.r * .7 / L, o1 * .3), p(.37, o1), p(.65, o2), p(1 - B.r * .7 / L, o2 * .4), [B.x, B.z]); }
  const pts = W.gen > 1 ? wander(W, A, B, rnd) : spline(P); let s = 0, s0 = -1, s1 = 0; const S = pts.map((p, q) => { if (q) s += hypot(p[0] - pts[q - 1][0], p[1] - pts[q - 1][1]); if (hypot(p[0] - A.x, p[1] - A.z) > A.rMax + 9 && hypot(p[0] - B.x, p[1] - B.z) > B.rMax + 9) { if (s0 < 0) s0 = s; s1 = s; } return s; }), out = s0 < 0 ? 0 : s1 - s0, crest = out > 20 ? min(7.5, out * .034) * R(.3, 1) : 0;
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const p of pts) { x0 = min(x0, p[0]); x1 = max(x1, p[0]); z0 = min(z0, p[1]); z1 = max(z1, p[1]); }
  e = { key, a: A, b: B, pts, s: S, len: s, half: A.home ? 6.9 : R(5.7, 7.1), crest, y: S.map(v => { if (!crest || v <= s0 || v >= s1) return 0; const t = (v - s0) / out, q = 4 * t * (1 - t); return crest * q * q; }), x0, z0, x1, z1, angle: A.home ? W.gen > 1 ? (p => datan2(p[1], p[0]))(pts.find(p => hypot(p[0], p[1]) > A.rMax - 4) ?? pts.at(-1)) : datan2(uz, ux) : 0, seed: hash2(W.s ^ 0x77, i * 31 + j, k * 31 + l) };
  if (W.edges.size > 6000) W.edges.clear(); W.edges.set(key, e); return e;
}
const span = (a, b, pad) => [floor((a - pad) / REGION + .5), floor((b + pad) / REGION + .5)];
export function edgesOf(W, i, j) { const o = [], near = i || j ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : []; if (!i && !j) for (const k of W.gateDirs) near.push(RING[k]); else if (max(abs(i), abs(j)) === 1 && abs(i) + abs(j) === 2) near.push([-i, -j]); for (const [a, b] of near) if (linked(W, [i, j], [i + a, j + b])) o.push(edge(W, i, j, i + a, j + b)); return o; }
// Everything that can touch a rectangle: basins and roads within REACH of it.
export function gather(W, x0, z0, x1, z1) {
  const pad = REACH + 8, basins = [], roads = [], seen = new Set(), [i0, i1] = span(x0, x1, pad + 125), [j0, j1] = span(z0, z1, pad + 125);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const g = region(W, i, j); if (g.x + g.rMax + pad > x0 && g.x - g.rMax - pad < x1 && g.z + g.rMax + pad > z0 && g.z - g.rMax - pad < z1) basins.push(g); for (const e of edgesOf(W, i, j)) if (!seen.has(e.key)) { seen.add(e.key); if (e.x1 + pad > x0 && e.x0 - pad < x1 && e.z1 + pad > z0 && e.z0 - pad < z1) roads.push(e); } }
  return { basins, roads };
}

// ---------------------------------------------------------------- fields on any square grid of vertices
// Where the player has levelled the land (G.world.level): boxes in metres. Inside one D is as deep as the middle of a basin, so the
// ground there is flat and the terraces start again behind its edge. NOD below means nothing was cut near this grid.
const CUT = 3.4; // how far past the box the rock goes, so that the box itself comes out flat
export function cutsNear(W, x0, z0, x1, z1) { return W.cuts.filter(c => c[0] - REACH - 6 < x1 && c[2] + REACH + 6 > x0 && c[1] - REACH - 6 < z1 && c[3] + REACH + 6 > z0); }
export function cutD(L, x, z) { let d = 1e9; for (let i = 0; i < L.length; i++) { const c = L[i], a = max(c[0] - x, x - c[2]), b = max(c[1] - z, z - c[3]), s = a > 0 && b > 0 ? hypot(a, b) : max(a, b); if (s < d) d = s; } return d < 1e8 ? d - CUT + (d > 0 ? (noise2(x * .11 + 3, z * .11 + 8) - .5) * min(3.4, d * .9) : 0) : d; }
// Channels: 0 D, 1 smooth height, 2-5 terrace tops, 6-9 where each terrace starts in D, 10 ground bump, 11 pools (ice, clay, lava)
const SCRATCH = new Map(); // work arrays, lent out so that streaming makes no garbage of its own
const lend = N => (SCRATCH.get(N)?.pop()) ?? { rd: new Float32Array(N), ry: new Float32Array(N), wx: new Float32Array(N), wz: new Float32Array(N), lat2: new Float32Array(N), who: new Int16Array(N) };
const back = (N, s) => { const l = SCRATCH.get(N) ?? SCRATCH.set(N, []).get(N); if (l.length < 4) l.push(s); };
export function* evalGrid(W, x0, z0, step, n) {
  const N = n * n, F = new Float32Array(N * CH), lat = new Float32Array(N).fill(60), along = new Float32Array(N), bio = new Uint8Array(N * 8), sure = new Uint8Array(N).fill(255), work = lend(N), { rd, ry, wx, wz, lat2, who } = work, x1 = x0 + (n - 1) * step, z1 = z0 + (n - 1) * step, { basins, roads } = gather(W, x0, z0, x1, z1), L = siteList(W, x0, z0, x1, z1), [o0, o1, o2, o3] = W.off, dug = cutsNear(W, x0, z0, x1, z1);
  rd.fill(REACH); ry.fill(0); lat2.fill(60); who.fill(-1); const J = (x, z, f, k) => (noise2(x * f + k * 17 + o2, z * f + k * 5 + o3) - .5) * 2; let tick = 0;
  for (let j = 0, q = 0; j < n; j++) for (let i = 0; i < n; i++, q++) { const x = x0 + i * step, z = z0 + j * step, r2 = x * x + z * z, calm = r2 < 14400 ? lerp(.42, 1, smooth(80, 120, sqrt(r2))) : 1; wx[q] = x + ((noise2(x * .038 + o0, z * .038) - .5) * 7.5 + (noise2(x * .12, z * .12 + o1) - .5) * 2.8) * calm; wz[q] = z + ((noise2(x * .038, z * .038 + o2) - .5) * 7.5 + (noise2(x * .12 + o3, z * .12) - .5) * 2.8) * calm; }
  for (let ri = 0; ri < roads.length; ri++) for (let r = roads[ri], k = 0; k < r.pts.length - 1; k++) {
    const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, l = sqrt(l2), reach = REACH + 10, i0 = max(0, Math.ceil((min(ax, bx) - reach - x0) / step)), i1 = min(n - 1, floor((max(ax, bx) + reach - x0) / step)), j0 = max(0, Math.ceil((min(az, bz) - reach - z0) / step)), j1 = min(n - 1, floor((max(az, bz) + reach - z0) / step));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * n + i, gx = x0 + i * step, gz = z0 + j * step, x = gx + (wx[q] - gx) * .4 - ax, z = gz + (wz[q] - gz) * .4 - az, t = clamp((x * dx + z * dz) / l2), ex = x - dx * t, ez = z - dz * t, d = sqrt(ex * ex + ez * ez); if (d - r.half < rd[q]) { rd[q] = d - r.half; ry[q] = lerp(r.y[k], r.y[k + 1], t); } if (d < 30) { const run = r.s[k] + l * t + (r.seed & 63), other = who[q] !== ri || abs(run - along[q]) > 13; if (d < abs(lat[q])) { if (other) lat2[q] = abs(lat[q]); who[q] = ri; lat[q] = x * dz - z * dx < 0 ? -d : d; along[q] = run; } else if (other && d < lat2[q]) lat2[q] = d; } }
    if ((++tick & 31) === 0) yield;
  }
  for (let q = 0; q < N; q++) sure[q] = 255 * smooth(1.5, 5, lat2[q] - abs(lat[q])); // tracks fade where two roads would argue over them
  for (let j = 0, q = 0; j < n; j++) { for (let i = 0; i < n; i++, q++) {
    const x = x0 + i * step, z = z0 + j * step, e = q * CH, r0 = hypot(x, z); let db = REACH, bb = null; for (const b of basins) { const px = wx[q] - b.x, pz = wz[q] - b.z, r2 = px * px + pz * pz, lim = b.rMax + REACH; if (r2 > lim * lim) continue; const v = sqrt(r2) - basinR(b, datan2(pz, px)); if (v < db) { db = v; bb = b; } }
    const h = clamp(.5 + .5 * (rd[q] - db) / 5); let D = min(REACH, lerp(rd[q], db, h) - 5 * h * (1 - h)), cut = 1e9; if (dug.length) { cut = cutD(dug, x, z); if (cut < D) D = cut; } const main = biomeWeights(W, L, x, z), open = smooth(0, 2, D);
    let Y = db <= .5 ? 0 : ry[q] * smooth(.5, 9, db) * (1 - smooth(18, 54, rd[q])) * (cut < 14 ? smooth(.5, 14, cut) : 1), pool = 0;
    if (bb && bb.lake && db < 2) { const k = lakeOf(W, bb); pool = smooth(k.r, k.r - 5, hypot(x - k.x, z - k.z) + (noise2(x * .11, z * .11) - .5) * 5) * smooth(.5, -4, db) * smooth(1.2, 4.6, rd[q]) * smooth(0, 3, cut); }
    if (bb && bb.kind === 'lake' && db < 0) pool = smooth(-3, -6.5, db + (noise2(x * .16, z * .16) - .5) * 3) * smooth(0, 3, cut);
    // near home the walls bow down towards the sun and along each vista
    let V = 1; if (r0 > 40 && r0 < 420) { const near = 1 - smooth(300, 420, r0), qa = abs(wrapA(datan2(z, x) - W.sunA)); V *= 1 - .50 * (1 - smooth(.25, 1.1, qa)) * smooth(40, 62, r0) * near; for (const v of W.vistas) { const l = hypot(v.x, v.z), t = clamp((x * v.x + z * v.z) / (l * l), 0, 1.05); V *= lerp(1, lerp(.40, 1, smooth(9, 36, hypot(x - v.x * t, z - v.z * t))), near); } }
    const big = noise2(x * .017 + o1, z * .017 + o0), n9 = noise2(x * .0093 + o2, z * .0093 + o1), n2 = noise2(x * .024 + o3, z * .024 + o0), n6 = noise2(x * .063 + o0, z * .063 + o2), rim = r0 < 200 ? 7.2 * smooth(0, 12, D) * (1 - smooth(125, 200, r0)) * max(.62, V) : 0, foot = smooth(-2.6, .5, D), bump = noise2(x * .23 + 9, z * .23) - .5;
    let S = 0, T0 = 0, L1 = 0, L2 = 0, L3 = 0, L4 = 0, c0 = 0, c1 = 0, c2 = 0, c3 = 0, bk = 0;
    for (let b = 0; b < NB; b++) { const w = WT[b]; if (w < .004) continue; let s = 0;
      if (b === 0) { // quarry: four terraces of basalt, wild ground above
        const a = (.80 + .52 * big) * V, hv = clamp(a * 1.1, .4, 1), l1 = max(5, 8.6 * a + hv * 1.7 * J(x, z, .07, 1)), l2 = max(l1 + 2.6, 18.5 * a + hv * 2.6 * J(x, z, .06, 2)), l3 = max(l2 + 2.6, 29 * a + hv * 3.4 * J(x, z, .05, 3)), l4 = max(l3 + 2, 38.5 * a + hv * 5.5 * J(x, z, .045, 4));
        T0 += w; L1 += w * l1; L2 += w * l2; L3 += w * l3; L4 += w * l4; c1 += w * (10.5 + 3.4 * J(x, z, .045, 5) + 1.2 * J(x, z, .15, 6)); c2 += w * (22 + 3.8 * J(x, z, .04, 7) + 1.3 * J(x, z, .14, 8)); c3 += w * (34 + 4.2 * J(x, z, .036, 9)); s = foot * foot * max(0, .35 + bump) * 1.5 + smooth(38, 60, D) * ((n2 - .42) * 16 + max(0, n9 - .45) * 90 * V); bk += w;
      } else if (b === 1) { // canyon: broad washes, talus aprons, sheer mesas set back from the road
        const set = 1.5 + 25 * smooth(.30, .72, big) * (.55 + .45 * V) * smooth(95, 210, r0), a = (.72 + .62 * n2) * V, l1 = max(5, 17 * a + 2.5 * J(x, z, .05, 1)), l2 = max(l1 + 6, 33 * a + 4 * J(x, z, .04, 2)), l3 = l2 + max(3, 9 * a); T0 += w; L1 += w * l1; L2 += w * l2; L3 += w * l3; L4 += w * l3; c0 += w * set; c1 += w * (set + 13 + 5 * J(x, z, .035, 5)); c2 += w * (set + 30 + 6 * J(x, z, .03, 7)); c3 += w * 90;
        const t = smooth(max(-2.5, set - 11), set + .4, D); s = t * t * (3.2 + 2.2 * n6) * (set > 6 ? 1 : set / 6) + smooth(3, 14, D) * (n6 - .3) * 1.5; bk += w * .8;
      } else if (b === 2) { // forest: open hills with flat-bottomed stream valleys
        const riv = abs(noise2(x * .0062 + o1, z * .0062 + o3) * 2 - 1), valley = smooth(.035, .17, riv), g = smooth(0, 44, D); s = max(0, (n9 * .62 + n2 * .30 + n6 * .08 - .26)) * 31 * g * valley + rim * valley + open * (n6 - .4) * .8 * valley - 1.7 * (1 - smooth(.012, .034, riv)) * smooth(3, 9, D); bk += w * .5;
      } else if (b === 3) { // dunes: long asymmetric waves, steep to leeward
        const ph = (x * .83 + z * .56) / 56 + (n9 - .5) * 3.4 + (n2 - .5) * .7, f = ph - floor(ph), t = f < .70 ? smooth(0, .70, f) : 1 - smooth(.70, 1, f), g = smooth(1, 28, D); s = g * (t * (3.5 + 8.5 * smooth(.25, .75, big)) + n9 * 5) + rim * .8 ; bk += w * .1;
      } else if (b === 4) { // steppe: long swells
        s = max(0, n9 * .72 + n2 * .28 - .27) * 17 * smooth(0, 58, D) + rim * .8 + open * (n6 - .4) * .5; bk += w * .35;
      } else if (b === 5) { // highland: big wet hills broken by crags, tarns in the hollows
        const hill = max(0, n9 * .6 + n2 * .4 - .30), g = smooth(0, 40, D), crag = smooth(.46, .60, big) * V, set = 3 + 16 * n6, tarn = smooth(.30, .20, n9 * .6 + n2 * .4) * smooth(6, 14, D); s = hill * 40 * g * (.4 + .6 * V) + rim + open * (n6 - .35) * 1.8 - tarn * 2.2;
        T0 += w * .999; const l1 = crag * (7.5 + 3 * J(x, z, .06, 1)), l2 = crag * (15 + 4 * J(x, z, .05, 2)), l3 = crag * (22 + 5 * J(x, z, .05, 3)); L1 += w * l1; L2 += w * max(l1, l2); L3 += w * max(l2, l3); L4 += w * max(l2, l3); c0 += w * set; c1 += w * (set + 8 + 2.5 * J(x, z, .06, 5)); c2 += w * (set + 17 + 3 * J(x, z, .05, 7)); c3 += w * 90; bk += w;
      } else { // ash: ropy flows with blocky fronts, cinder cones, fissures that still glow
        const set = 2 + 17 * n6, fis = abs(noise2(x * .013 + o3, z * .013 + o2) * 2 - 1), cone = ashCone(W, x, z); T0 += w; const l1 = 2 + 2.6 * big; L1 += w * l1; L2 += w * l1; L3 += w * l1; L4 += w * l1; c0 += w * set; c1 += w * 90; c2 += w * 90; c3 += w * 90; s = open * (n6 * 2.2 + bump * .7) + cone * smooth(2, 30, D) + rim * .6; const crack = (1 - smooth(.008, .030, fis)) * smooth(4, 10, D) * (1 - smooth(6, 16, cone)); s -= crack * 1.5; pool = max(pool, crack * w); bk += w;
      }
      S += w * s;
    }
    if (T0 > .004) { c0 /= T0; c1 /= T0; c2 /= T0; c3 /= T0; } else { c0 = 0; c1 = c2 = c3 = 90; }
    if (pool > 0 && bb && (bb.kind === 'lake' || bb.lake) && db < 0) S -= pool * 1.5 * (WT[2] + WT[4] + WT[5]) * smooth(-4, -10, db);
    F[e] = D; S += Y; F[e + 1] = abs(S) < .004 ? 0 : S; F[e + 2] = L1; F[e + 3] = L2; F[e + 4] = L3; F[e + 5] = L4; F[e + 6] = c0; F[e + 7] = c1; F[e + 8] = c2; F[e + 9] = c3; F[e + 10] = bump * bk; F[e + 11] = pool; for (let b = 0; b < NB; b++) bio[q * 8 + b] = round(WT[b] * 255); bio[q * 8 + 7] = main;
  } if ((j & 3) === 3) yield; }
  back(N, work); return { F, lat, along, bio, sure, n, x0, z0, step };
}
function ashCone(W, x, z) { // one cinder cone in some 210 m cells
  let h = 0; const i0 = floor(x / 210), j0 = floor(z / 210); for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) { const k = hash2(W.s ^ 0xc0e, i, j); if ((k & 255) > 105) continue; const cx = (i + .25 + (k >>> 8 & 255) / 510) * 210, cz = (j + .25 + (k >>> 16 & 255) / 510) * 210, r = 34 + (k >>> 24) / 255 * 26, d = hypot(x - cx, z - cz) / r; if (d < 1) h = max(h, r * .62 * (1 - d) * (1 - d * .25) - max(0, .24 - d) * r * 1.1); } return h;
}
// Terrain height from channel values: smooth land plus crisp terraces. Shared by physics and meshes.
export function profile(F, q) {
  const D = F[q]; let y = F[q + 1]; if (F[q + 2] < .05) return y + F[q + 10] * 1.1 * smooth(1, 5, D); let last = 0, on = D; // no terraces here
  for (let i = 0; i < 4; i++) { const t = (D - F[q + 6 + i] - .6) / .8; if (t <= 0) break; last = lerp(last, F[q + 2 + i], min(1, t)); on = t; } return y + last + F[q + 10] * 1.1 * smooth(1, 5, on);
}

// ---------------------------------------------------------------- 120 m field tiles with a two-vertex apron
export const TN = TILE / CELL, AP = 2, GN = TN + 1 + AP * 2; // 64 cells, 69 vertices a side
export function* fieldTile(W, tx, tz) { const g = yield* evalGrid(W, tx * TILE - AP * CELL, tz * TILE - AP * CELL, CELL, GN); g.tx = tx; g.tz = tz; return g; }
const SM = new Float32Array(CH);
export const gridD = (g, x, z) => { x = (x - g.x0) / g.step; z = (z - g.z0) / g.step; const i = clamp(floor(x), 0, g.n - 2), j = clamp(floor(z), 0, g.n - 2), u = x - i, v = z - j, F = g.F, q = (j * g.n + i) * CH, w = g.n * CH; return (F[q] * (1 - u) + F[q + CH] * u) * (1 - v) + (F[q + w] * (1 - u) + F[q + w + CH] * u) * v; };
export const gridSample = (g, x, z) => { x = (x - g.x0) / g.step; z = (z - g.z0) / g.step; const i = clamp(floor(x), 0, g.n - 2), j = clamp(floor(z), 0, g.n - 2), u = x - i, v = z - j, F = g.F, q = (j * g.n + i) * CH, w = g.n * CH, a = (1 - u) * (1 - v), b = u * (1 - v), c = (1 - u) * v, d = u * v; for (let k = 0; k < CH; k++) SM[k] = F[q + k] * a + F[q + CH + k] * b + F[q + w + k] * c + F[q + w + CH + k] * d; return SM; };
export const gridHeight = (g, x, z) => profile(gridSample(g, x, z), 0);
