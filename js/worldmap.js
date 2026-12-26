// The map: any window of the endless world as a canvas, drawn from cached 64 px tiles that fill in over a few frames.
// Two scales: 120 m tiles close up, 960 m tiles for the wide view. Explored ground is bright, the rest is a dim guess.
import { CH, BIOMES, REGION, clamp, smooth, evalGrid, profile, gather, noise2, region } from './worldgen.js';
import { SUN_DIR } from './terrain.js';

const { floor, abs, min, max, hypot, ceil } = Math, SEE = 30; // explored cells are 30 m
const PAPER = { // floor, rock, road
  frost: [[92, 101, 108], [58, 66, 74], [150, 156, 158]], canyon: [[150, 104, 70], [104, 62, 40], [186, 150, 112]], forest: [[74, 88, 58], [46, 62, 40], [142, 128, 98]], dunes: [[166, 144, 106], [134, 112, 80], [196, 180, 146]], steppe: [[134, 118, 72], [100, 92, 60], [170, 152, 112]], slate: [[82, 92, 84], [50, 62, 62], [140, 142, 128]], ash: [[62, 58, 58], [36, 34, 36], [118, 106, 100]] };
export function makeMap(G, get) {
  const tiles = new Map(), seen = new Set(), HUD = {}; for (const k of ['iron_ore', 'copper_ore', 'coal']) { const c = parseInt(G.cfg.ITEMS[k].hud.slice(1), 16); HUD[k] = [c >> 16 & 255, c >> 8 & 255, c & 255]; }
  let queue = [], cur = null, out = null, last = '', fog = null; const M = { version: 0 };
  const key = (l, i, j) => `${l},${i},${j}`, sk = (i, j) => (i + 32768) * 65536 + j + 32768;
  M.explored = (x, z) => seen.has(sk(floor(x / SEE), floor(z / SEE)));
  M.reveal = (x, z, r = 110) => { let n = 0; for (let j = floor((z - r) / SEE); j <= floor((z + r) / SEE); j++) for (let i = floor((x - r) / SEE); i <= floor((x + r) / SEE); i++) if (hypot((i + .5) * SEE - x, (j + .5) * SEE - z) < r) { const k = sk(i, j); if (!seen.has(k)) { seen.add(k); n++; } } if (n) M.version++; return n; };
  function* draw(l, i, j) {
    const st = get(), S = l ? 960 : 120, step = S / 64, g = yield* evalGrid(st.W, i * S, j * S, step, 66), c = document.createElement('canvas'); c.width = c.height = 64; const x2 = c.getContext('2d'), im = x2.createImageData(64, 64), d = im.data, H = new Float32Array(66 * 66); for (let q = 0; q < H.length; q++) H[q] = profile(g.F, q * CH); yield; const sl = hypot(SUN_DIR.x, SUN_DIR.z) || 1, lx = SUN_DIR.x / sl, lz = SUN_DIR.z / sl;
    for (let b = 0; b < 64; b++) for (let a = 0; a < 64; a++) { const q = b * 66 + a, p = (b * 64 + a) * 4, D = g.F[q * CH], h = H[q], sx = (h - H[q + 1]) / step, sz = (h - H[q + 66]) / step, x = i * S + a * step, z = j * S + b * step, n = noise2(x * .1, z * .1) * .6 + noise2(x * .31, z * .31) * .4; let R = 0, Gc = 0, B = 0; const walk = g.F[q * CH + 2] < 2.5 || D < g.F[q * CH + 6]; for (let k = 0; k < 7; k++) { const w = g.bio[q * 8 + k] / 255; if (w < .01) continue; const P = PAPER[BIOMES[k]], f = P[walk ? 0 : 1]; R += f[0] * w; Gc += f[1] * w; B += f[2] * w; }
      const lit = .80 + n * .26 + clamp((sx * lx + sz * lz) * .55, -.42, .46) + (walk ? 0 : min(.35, h * .008)); R *= lit; Gc *= lit; B *= lit; const road = smooth(5 + step * .4, 2.4, abs(g.lat[q])) * .55; if (road > 0) { let r = 0, e = 0, f = 0; for (let k = 0; k < 7; k++) { const w = g.bio[q * 8 + k] / 255, P = PAPER[BIOMES[k]][2]; r += P[0] * w; e += P[1] * w; f += P[2] * w; } R += (r - R) * road; Gc += (e - Gc) * road; B += (f - B) * road; } if (h < -.4) { R = 38; Gc = 66; B = 78; }
      d[p] = R; d[p + 1] = Gc; d[p + 2] = B; d[p + 3] = 255; }
    x2.putImageData(im, 0, 0); const T = { c, l, i, j, ore: 0 }; return T;
  }
  const stain = T => { const st = get(), S = T.l ? 960 : 120, k = 64 / S, x2 = T.c.getContext('2d'); if (!T.l) { const t = st.peek(T.i, T.j); if (!t || T.ore) return false; T.ore = 1; for (const o of t.ore.values()) if (o.left > 0) { const v = HUD[o.item], n = .8 + ((o.gx * 7 + o.gz * 13) & 7) * .045; x2.fillStyle = `rgb(${v.map(q => q * n | 0)})`; x2.fillRect((o.gx - T.i * S) * k, (o.gz - T.j * S) * k, k + .3, k + .3); } return t.ore.size > 0; } return false; };
  M.work = ms => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (!cur) { const j = queue.shift(); if (!j) return; if (tiles.has(j.k)) continue; cur = { k: j.k, st: get(), it: draw(j.l, j.i, j.j) }; } const r = cur.it.next(); if (r.done) { if (cur.st === get()) { stain(r.value); tiles.set(cur.k, r.value); M.version++; } cur = null; if (tiles.size > 420) for (const k of tiles.keys()) { tiles.delete(k); if (tiles.size < 340) break; } } } };
  // cx, cz centre in metres, span metres across, size pixels. The same canvas is returned until something changes.
  M.canvas = (cx, cz, span, size = 512) => {
    if (!out || out.width !== size) { out = document.createElement('canvas'); out.width = out.height = size; last = ''; } if (!get()) return out; const id = `${cx.toFixed(1)},${cz.toFixed(1)},${span.toFixed(1)},${size},${M.version}`; if (id === last) return out; last = id;
    const l = span > 700 ? 1 : 0, S = l ? 960 : 120, x2 = out.getContext('2d'), k = size / span, x0 = cx - span / 2, z0 = cz - span / 2; x2.imageSmoothingEnabled = true; x2.fillStyle = '#15181b'; x2.fillRect(0, 0, size, size); const miss = [];
    for (let j = floor(z0 / S); j <= floor((z0 + span) / S); j++) for (let i = floor(x0 / S); i <= floor((x0 + span) / S); i++) { const q = key(l, i, j), t = tiles.get(q); if (!t) { miss.push({ k: q, l, i, j, d: hypot((i + .5) * S - cx, (j + .5) * S - cz) }); continue; } if (!t.ore) stain(t); x2.drawImage(t.c, (i * S - x0) * k, (j * S - z0) * k, S * k + .6, S * k + .6); }
    if (l) { const st = get(); for (const c of st.C.values()) for (const p of c.patches) if (M.explored(p.x, p.z)) { x2.fillStyle = `rgb(${HUD[p.item]})`; x2.beginPath(); x2.arc((p.x - x0) * k, (p.z - z0) * k, max(1.5, p.r * k), 0, 7); x2.fill(); } }
    if (miss.length) { miss.sort((a, b) => a.d - b.d); queue = miss; }
    const i0 = floor(x0 / SEE) - 1, j0 = floor(z0 / SEE) - 1, n = ceil(span / SEE) + 3; fog ??= document.createElement('canvas'); fog.width = fog.height = n; const f2 = fog.getContext('2d'), fi = f2.createImageData(n, n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 4; fi.data[o] = 14; fi.data[o + 1] = 17; fi.data[o + 2] = 20; fi.data[o + 3] = seen.has(sk(i0 + i, j0 + j)) ? 0 : 178; } f2.putImageData(fi, 0, 0); x2.drawImage(fog, (i0 * SEE - x0) * k, (j0 * SEE - z0) * k, n * SEE * k, n * SEE * k); return out;
  };
  M.spent = (gx, gz) => { const t = tiles.get(key(0, floor(gx / 120), floor(gz / 120))); if (t) { tiles.delete(key(0, t.i, t.j)); M.version++; } };
  M.pack = () => { const o = []; let p = 0; for (const k of [...seen].sort((a, b) => a - b)) { o.push(k - p); p = k; } return o; }; M.unpack = a => { seen.clear(); let p = 0; for (const d of a ?? []) { p += d; seen.add(p); } M.version++; };
  M.reset = () => { tiles.clear(); seen.clear(); queue = []; cur = null; last = ''; M.version++; }; return M;
}
