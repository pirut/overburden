// Realistic people: loads data/people.bin and hands instanced, skinned looks to peoplerender.js.
//
//   loadPeople(G, register)         called once by enemies.js: registers every look as 'role:look'
//   loadPack(url?) → pack           the raw pack: { looks: [{ name, kind, geometry: [near, mid, far] }], material, bind, palette }
//   outfits(role, biome, seed)      → { look, row, scale, kind }: who a soldier is. Same arguments, same person, on every machine
//
// One look = one mesh = one material. All looks share one shader and one set of textures:
//   uMaps   a layer per look, 1024²: tangent space normal (rg), ambient occlusion (b), wear on edges and seams (a)
//   uHeads  a layer per look, 1024×512: painted skin, brows, stubble and iris (rgb), fine relief (a)
//   uWeave  woven, knitted, grained surfaces made here at load: relief (rg), brightness (b), roughness (a)
//   uPrint  plaid and camouflage masks, made here at load
//   uPal    sixteen colours per row: every soldier points at a row, so clothes, camouflage and hair differ within a look
import * as THREE from 'three';

const TINT = { top: 0, legs: 4, head: 8, gear: 9, boots: 10, inner: 11, hair: 12, gloves: 13, pack: 14, misc: 15, skin: 16, team: 17 };
const COLS = 18, ROWS = 512, MAP = 1024, HW = 1024, HH = 512;

// ---- reading the pack ------------------------------------------------------------------------------------------------
async function inflate(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); }
async function pixels(bytes) {
  const im = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = new OffscreenCanvas(im.width, im.height), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(im, 0, 0); return { w: im.width, h: im.height, d: x.getImageData(0, 0, im.width, im.height).data };
}
function reader(buf) { // undoes the byte planes and deltas written by the exporter
  let at = 0; return (T, n) => { const s = T.BYTES_PER_ELEMENT, out = new Uint8Array(n * s); return (width = 1, delta = true) => { const count = n / width, stride = s * width; for (let p = 0; p < stride; p++) { let v = 0; for (let i = 0; i < count; i++) { v = (delta ? v : 0) + buf[at++] & 255; out[i * stride + p] = v; } } return new T(out.buffer); }; };
}
export async function loadPack(url = new URL('../data/people.bin', import.meta.url)) {
  const raw = new Uint8Array(await (await fetch(url)).arrayBuffer()), view = new DataView(raw.buffer), hl = view.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + hl))), blob = raw.subarray(8 + hl), cut = ([a, n]) => blob.subarray(a, a + n), N = head.looks.length;
  const geo = reader(await inflate(cut(head.geo))), skins = head.skins, NS = skins.length, looks = [];
  head.looks.forEach((L, layer) => {
    const n = L.nv, q = geo(Uint16Array, n * 3)(3), nor = geo(Int8Array, n * 3)(3), uv = geo(Uint16Array, n * 2)(2), fuv = geo(Int16Array, n * 2)(2), col = geo(Uint8Array, n * 4)(4), mt = geo(Uint8Array, n * 2)(2), si = geo(Uint8Array, n * 4)(4), sw = geo(Uint8Array, n * 4)(4), al = geo(Int8Array, n * 3)(3), alt = new Int8Array(n * 4), pos = new Float32Array(n * 3), nr = new Int8Array(n * 4), mat = new Uint8Array(n * 4), f = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = L.lo[k] + q[i * 3 + k] / 16383 * (L.hi[k] - L.lo[k]); nr[i * 4 + k] = nor[i * 3 + k] * 2; alt[i * 4 + k] = al[i * 3 + k]; } f[i * 2] = fuv[i * 2] / 2048; f[i * 2 + 1] = fuv[i * 2 + 1] / 2048; uv[i * 2] *= 8; uv[i * 2 + 1] *= 8; mat[i * 4] = mt[i * 2]; mat[i * 4 + 1] = mt[i * 2 + 1]; mat[i * 4 + 2] = layer; }
    for (let i = 0; i < n * 4; i++) col[i] = Math.round(col[i] * 255 / 63);
    const attr = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nr, 4, true), uv: new THREE.BufferAttribute(uv, 2, true), aFab: new THREE.BufferAttribute(f, 2), aCol: new THREE.BufferAttribute(col, 4, true), aMat: new THREE.BufferAttribute(mat, 4), skinIndex: new THREE.BufferAttribute(si, 4), skinWeight: new THREE.BufferAttribute(sw, 4, true), aAlt: new THREE.BufferAttribute(alt, 4, true) };
    const geometry = L.ni.map((c, l) => { const z = geo(Uint16Array, c)(1, l > 0), ix = new Uint16Array(c); let v = 0; if (!l) for (let i = 0; i < c; i++) { ix[i] = v - z[i]; if (!z[i]) v++; } else for (let i = 0; i < c; i++) { v += z[i] >> 1 ^ -(z[i] & 1); ix[i] = v; } const g = new THREE.BufferGeometry(); for (const a in attr) g.setAttribute(a, attr[a]); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g; });
    looks.push({ ...L, layer, geometry });
  });
  const paint = async (maps, heads) => {
    await Promise.all([...head.looks.map(async (L, layer) => {
    const [n, o] = await Promise.all(L.tex.map(t => pixels(cut(t)))), a = layer * MAP * MAP * 4, W = n.w, w = o.w, hw = w >> 1;
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) { const i = a + (y * MAP + x) * 4, p = y * W + x, r = (y >> 1) * w + (x >> 1); maps[i] = n.d[p * 4]; maps[i + 1] = n.d[(p + MAP) * 4]; maps[i + 2] = o.d[r * 4]; maps[i + 3] = o.d[(r + hw) * 4]; }
  }), ...skins.map(async (S, layer) => {
    const [c, h] = await Promise.all(S.tex.map(t => pixels(cut(t)))), b = layer * HW * HH * 4; for (let i = 0; i < HW * HH; i++) { heads[b + i * 4] = c.d[i * 4]; heads[b + i * 4 + 1] = c.d[i * 4 + 1]; heads[b + i * 4 + 2] = c.d[i * 4 + 2]; heads[b + i * 4 + 3] = h.d[i * 4]; }
  })]);
    return [maps, heads];
  }, fresh = () => paint(new Uint8Array(MAP * MAP * 4 * N), new Uint8Array(HW * HH * 4 * NS)), [maps, heads] = await fresh();
  const arr = (d, w, h, n, srgb, wrap) => { const t = new THREE.DataArrayTexture(d, w, h, n); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
  const palette = new THREE.DataTexture(new Float32Array(COLS * ROWS * 4).fill(.5), COLS, ROWS, THREE.RGBAFormat, THREE.FloatType); palette.minFilter = palette.magFilter = THREE.NearestFilter; palette.needsUpdate = true;
  const uniforms = { uMaps: { value: arr(maps, MAP, MAP, N, false) }, uHeads: { value: arr(heads, HW, HH, NS, true) }, uWeave: { value: arr(weaves(), TS, TS, WEAVES.length, false, true) }, uPrint: { value: arr(prints(), TS, TS, 3, false, true) }, uPal: { value: palette } };
  // These two are over 100 MB. Once they are on the graphics card the copy here goes, which is what keeps a phone from throwing the page out.
  // If the card loses them (webglcontextlost), refill() decodes them again; until then people are drawn plain.
  const big = [uniforms.uMaps.value, uniforms.uHeads.value], lean = () => { for (const t of big) t.onUpdate = () => { t.onUpdate = null; t.image.data = null; }; }; lean(); let filling = null;
  const refill = () => { if (big.every(t => t.image.data)) return null; for (const t of big) t.version = 0; return filling ??= fresh().then(L => { big.forEach((t, i) => { t.image.data = L[i]; }); lean(); for (const t of big) t.needsUpdate = true; }).catch(e => console.error('[people]', e)).finally(() => { filling = null; }); };
  return { refill, looks, skins, dims: head.dims, bind: Float32Array.from(head.bind), uniforms, palette, material: () => peopleMaterial(uniforms) };
}

// ---- surfaces --------------------------------------------------------------------------------------------------------
const TS = 256; let sd = 1; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647;
function tileNoise(f, seed) { sd = seed * 7919 + 13; const g = Float32Array.from({ length: f * f }, rnd), s = t => t * t * (3 - 2 * t); return (x, y) => { x = (x / TS * f % f + f) % f; y = (y / TS * f % f + f) % f; const i = x | 0, j = y | 0, u = s(x - i), v = s(y - j), G = (a, b) => g[b % f * f + a % f]; return (G(i, j) * (1 - u) + G(i + 1, j) * u) * (1 - v) + (G(i, j + 1) * (1 - u) + G(i + 1, j + 1) * u) * v; }; }
const { sin, cos, abs, min, max, floor, PI } = Math, TAU = PI * 2, cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, st = (x, a, b) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); };
// height 0..1, brightness 0..1 (.5 neutral), roughness offset 0..1 (.5 neutral), relief strength
const WEAVES = [
  ['denim', 1.1, (x, y, n) => { const w = TS / 32, k = ((x + y) / w % 1 + 1) % 1, t = sin(PI * k), slub = n[1](x * 3, y * .4) - .5, s2 = n[2](x * .5, y * 4) - .5; return [t * .8 + slub * .3, .5 + (k < .62 ? -.05 : .20) + slub * .30 + s2 * .10, .55]; }],
  ['canvas', .8, (x, y, n) => { const f = TAU * 32 / TS, a = sin(x * f), b = sin(y * f), h = max(abs(a) * (b > 0 ? 1 : .55), abs(b) * (a > 0 ? .55 : 1)); return [h, .5 + (h - .6) * .16 + (n[1](x, y * 4) - .5) * .14 + (n[1](x * 4, y) - .5) * .14, .55]; }],
  ['ripstop', .8, (x, y, n) => { const f = TAU * 64 / TS, c = TS / 8, g = min(abs((x + c / 2) % c - c / 2), abs((y + c / 2) % c - c / 2)), r = 1 - st(g, .8, 2.4), h = .5 + .25 * sin(x * f) * sin(y * f); return [h * .5 + r * .5, .5 + r * .07 + (h - .5) * .10 + (n[1](x, y) - .5) * .07, .5]; }],
  ['knit', 2.2, (x, y, n) => { const c = TS / 16, u = (x / c % 1 + 1) % 1, v = (y / c * 1.3 % 1 + 1) % 1, s = abs(u - .5) * 2, k = sin(PI * u) ** .7, z = .5 + .5 * sin(TAU * ((y / c * 1.25) + s * .55)), h = k * (.45 + .55 * z); return [h, .5 + (h - .55) * .55 + (n[2](x, y) - .5) * .18, .75]; }],
  ['jersey', .8, (x, y, n) => { const c = TS / 48, u = x / c, v = y / c, h = .5 + .5 * sin(TAU * u) * (.6 + .4 * sin(TAU * v * 1)); return [h * .7 + n[1](x * 2, y * 2) * .3, .5 + (h - .5) * .10 + (n[1](x, y) - .5) * .12, .68]; }],
  ['fleece', 1.6, (x, y, n) => { const h = n[0](x, y) * .3 + n[1](x, y) * .4 + n[2](x, y) * .3; return [h, .5 + (h - .5) * .8, .85]; }],
  ['leather', 1.3, (x, y, n) => { const a = abs(n[0](x, y) - .5) * 2, b = abs(n[1](x, y) - .5) * 2, h = min(a * 1.6, 1) * .55 + min(b * 1.8, 1) * .45; return [h, .5 + (h - .6) * .16 + (n[2](x, y) - .5) * .06, .5 - (h - .6) * .25]; }],
  ['webbing', 1.4, (x, y, n) => { const c = TS / 32, u = floor(x / c), v = floor(y / c), a = (u + v) % 2 ? sin(PI * (x / c % 1)) : sin(PI * (y / c % 1)); return [a, .5 + (a - .6) * .22 + (n[2](x, y) - .5) * .06, .5]; }],
  ['skin', 1.0, (x, y, n) => { const a = n[1](x, y), b = n[2](x, y), h = st(a, .2, .5) * .5 + b * .5; return [h, .5 + (h - .5) * .05, .5 + (b - .5) * .25]; }],
  ['hair', 1.8, (x, y, n) => { const a = n[2](x * 1.0, y * .10), b = n[1](x * 2, y * .22), c = n[2](x * 2.2 + 40, y * .16); return [a * .5 + b * .2 + c * .3, .5 + (a - .5) * .7 + (c - .5) * .35, cl(a * .55 + c * .45)]; }],
  ['plain', .5, (x, y, n) => { const g = n[2](x, y), s = st(n[2](x * .15, y * 3), .78, .86) * n[0](x, y); return [g * .4 + s * .4, .5 + (g - .5) * .10 + s * .18, .5 + (n[1](x, y) - .5) * .35]; }],
  ['dirt', 0, (x, y, n) => { const a = n[3](x, y) * .5 + n[4](x, y) * .3 + n[0](x, y) * .2; return [.5, a, n[4](x, y)]; }],
];
function weaves() {
  const out = new Uint8Array(TS * TS * 4 * WEAVES.length), H = new Float32Array(TS * TS);
  WEAVES.forEach(([, k, fn], l) => {
    const n = [16, 48, 128, 4, 9].map((f, i) => tileNoise(f, l * 11 + i + 1)), o = l * TS * TS * 4;
    for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) { const i = y * TS + x, [h, b, r] = fn(x + .5, y + .5, n); H[i] = h; out[o + i * 4 + 2] = cl(b) * 255; out[o + i * 4 + 3] = cl(r) * 255; }
    for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) { const i = y * TS + x, at = (a, b) => H[(b + TS) % TS * TS + (a + TS) % TS]; out[o + i * 4] = cl(.5 - (at(x + 1, y) - at(x - 1, y)) * k * .5) * 255; out[o + i * 4 + 1] = cl(.5 - (at(x, y + 1) - at(x, y - 1)) * k * .5) * 255; }
  }); return out;
}
// Three masks painted over the ground colour, one after another: r, then g, then b.
function prints() {
  const out = new Uint8Array(TS * TS * 4 * 3), n = [3, 6, 12, 24, 5, 10, 48].map((f, i) => tileNoise(f, 90 + i)), n2 = [4, 8, 16, 32, 7].map((f, i) => tileNoise(f, 190 + i));
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    const i = (y * TS + x) * 4, u = x / TS, v = y / TS, band = (t, c, w) => abs((t - c + 1.5) % 1 - .5) < w ? 1 : 0;
    { // plaid: broad crossing bands, half tone where one crosses the ground, thin over-check lines
      const tw = (x + y) % 4 < 2 ? 1 : 0, a = band(u, .25, .17), b = band(v, .25, .17), c = band(u, .75, .10), d = band(v, .75, .10), l = max(band(u, .5, .012), band(v, .5, .012), band(u, .0, .012), band(v, .0, .012));
      out[i] = 255 * (a && b ? 1 : a || b ? .5 + (tw - .5) * .25 : 0); out[i + 1] = 255 * (c && d ? .95 : c || d ? .45 + (tw - .5) * .2 : 0); out[i + 2] = 255 * l * .75; }
    { // camouflage: leaning strata broken by a jagged grain (own design)
      const jag = (n[3](x, y) - .5) * .30 + (n[6](floor(x / 3) * 3, floor(y / 3) * 3) - .5) * .16, q = y + 26 * sin(TAU * (u + .15 * sin(TAU * v))), a = n[0](x, q * 2) * .55 + n[1](x + 30, q * 2) * .45 + jag, b = n[4](x + 90, q * 2 + 60) * .5 + n[5](x, q * 2) * .5 + jag * 1.1, c = n[1](x * 1 + 140, q * 3) * .6 + n[2](x, q * 2 + 20) * .4 + jag * 1.2, o = i + TS * TS * 4;
      out[o] = 255 * st(a, .50, .53); out[o + 1] = 255 * st(b, .575, .60); out[o + 2] = 255 * st(c, .665, .685); }
    { const a = n2[0](x, y) * .5 + n2[1](x, y) * .3 + n2[2](x, y) * .2, o = i + TS * TS * 8; out[o] = 255 * a; out[o + 1] = 255 * n2[4](x, y); out[o + 2] = 255 * n2[3](x, y); }
    for (let l = 0; l < 3; l++) out[i + l * TS * TS * 4 + 3] = 255;
  } return out;
}

// ---- the shared shader -------------------------------------------------------------------------------------------------
// material ids, as written by the exporter:   weave layer, tile size in metres, print (0 none, 1 plaid, 2 camouflage), print size, base roughness, metalness, sheen, relief
const MATS = [
  ['face', 8, .012, 0, 1, .56, 0, 0, .25], ['skin', 8, .012, 0, 1, .60, 0, 0, .30], ['eye', 10, .02, 0, 1, .06, 0, 0, 0], ['hair', 9, .080, 0, 1, .58, 0, .12, .8],
  ['denim', 0, .034, 0, 1, .86, 0, .10, .8], ['canvas', 1, .030, 0, 1, .88, 0, .08, .55], ['ripstop', 2, .044, 0, 1, .82, 0, .06, .5], ['camo', 2, .044, 2, .62, .84, 0, .06, .5], ['plaid', 4, .040, 1, .105, .92, 0, .30, .7],
  ['knit', 3, .058, 0, 1, .95, 0, .45, 1], ['jersey', 4, .040, 0, 1, .92, 0, .28, .6], ['fleece', 5, .045, 0, 1, .96, 0, .55, .9], ['leather', 6, .030, 0, 1, .55, 0, 0, .6], ['rubber', 10, .05, 0, 1, .80, 0, 0, .4], ['nylon', 7, .030, 0, 1, .80, 0, .05, .6], ['plastic', 10, .06, 0, 1, .50, 0, 0, .4], ['metal', 10, .05, 0, 1, .38, .9, 0, .4], ['glass', 10, .08, 0, 1, .08, 0, 0, 0],
];
const f1 = x => Number(x).toFixed(4), TABLE = `const vec4 mA[${MATS.length}] = vec4[](${MATS.map(m => `vec4(${f1(m[1])}, ${f1(m[2])}, ${f1(m[3])}, ${f1(m[4])})`)}); const vec4 mB[${MATS.length}] = vec4[](${MATS.map(m => `vec4(${f1(m[5])}, ${f1(m[6])}, ${f1(m[7])}, ${f1(m[8])})`)});`;
export const ROW_TEXEL = 50; // the w of this texel in peoplerender's bone texture is the soldier's palette row

function patch(sh, uniforms) {
  Object.assign(sh.uniforms, uniforms);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aMat, aCol, aAlt; attribute vec2 aFab; uniform highp sampler2D uPal; varying vec2 vAt, vFab; varying vec4 vCol; varying float vHigh; flat varying vec4 vMat; flat varying vec3 vC0, vC1, vC2, vC3;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vAt = uv; vFab = aFab; vCol = aCol; vMat = aMat; vHigh = position.y;
      { ivec2 q = ivec2(int(aMat.y + .5), int(bt(${ROW_TEXEL}).w + .5)); vMat.w = texelFetch(uPal, ivec2(1, q.y), 0).a; vec3 dl = aAlt.xyz * .02 * texelFetch(uPal, ivec2(0, q.y), 0).a; transformed += vec3(dot(b0.xyz, dl), dot(b1.xyz, dl), dot(b2.xyz, dl)); vC0 = texelFetch(uPal, q, 0).rgb; vC1 = texelFetch(uPal, q + ivec2(min(1, ${COLS - 1} - q.x), 0), 0).rgb; vC2 = texelFetch(uPal, q + ivec2(min(2, ${COLS - 1} - q.x), 0), 0).rgb; vC3 = texelFetch(uPal, q + ivec2(min(3, ${COLS - 1} - q.x), 0), 0).rgb; }`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform highp sampler2DArray uMaps, uHeads, uWeave, uPrint; varying vec2 vAt, vFab; varying vec4 vCol; varying float vHigh; flat varying vec4 vMat; flat varying vec3 vC0, vC1, vC2, vC3; ${TABLE}
      int gM; vec4 gA, gB, gMap, gWv, gHead; float gSkin, gCloth, gAO; vec3 gSheen;
      mat3 frame(vec3 p, vec3 n, vec2 t) { vec3 q0 = dFdx(p), q1 = dFdy(p); vec2 s0 = dFdx(t), s1 = dFdy(t); vec3 a = cross(q1, n), b = cross(n, q0), T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max(dot(T, T), dot(B, B)), k = d == 0. ? 0. : inversesqrt(d); return mat3(T * k, B * k, n); }`)
    .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
      // light wraps a little round skin and turns red where it fades; cloth catches light in its nap at grazing angles
      void RE_Direct_People(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
        float nl = dot(geometryNormal, directLight.direction), nv = saturate(dot(geometryNormal, geometryViewDir)); vec3 w = mix(vec3(.05), vec3(.42, .20, .13), gSkin), d = saturate((nl + w) / (1. + w)); d *= mix(vec3(1.), d * .35 + .65, gSkin); vec3 E = directLight.color * mix(1., gAO, .55);
        reflectedLight.directDiffuse += d * E * BRDF_Lambert(material.diffuseColor); reflectedLight.directDiffuse += E * gSheen * pow(1. - nv, 3.5) * saturate(nl * .7 + .3) * .55;
        reflectedLight.directSpecular += saturate(nl) * E * BRDF_GGX(directLight.direction, geometryViewDir, geometryNormal, material);
      }
      #undef RE_Direct
      #define RE_Direct RE_Direct_People`)
    .replace('#include <color_fragment>', `
      gM = int(vMat.x + .5); gA = mA[gM]; gB = mB[gM]; gMap = texture(uMaps, vec3(vAt, vMat.z)); gMap = mix(gMap, vec4(.5, .5, .82, .5), smoothstep(30., 42., vViewPosition.z)); gWv = texture(uWeave, vec3(vFab / gA.y, gA.x)); gSkin = gM < 2 ? 1. : 0.; gAO = .28 + .72 * gMap.b; if (gM > 3 && gM < 12 && vCol.a < .02) { gMap.b = max(gMap.b, .86); gAO = max(gAO, .86); } vec4 grit = texture(uPrint, vec3(vFab * (gM < 3 ? .9 : 2.3), 2.)); vec3 base = vC0; float rough = gB.x + (gWv.a - .5) * .35, wear = gMap.a;
      if (gM == 0) { gHead = texture(uHeads, vec3(vFab, vMat.w)); base = gHead.rgb; rough = vCol.a + (gHead.a - .5) * -.5; }
      else if (gM == 1) { base = vC0 * pow(vCol.rgb / .84, vec3(2.2)); rough = vCol.a; }
      else if (gM == 2) { gHead = texture(uHeads, vec3(vFab, vMat.w)); base = gHead.rgb; gAO = mix(gAO, 1., .3); rough = .05; }
      else if (gM == 3) { if (gWv.a < vCol.a) discard; base = vC0 * (.55 + gWv.b * 1.5) * vCol.rgb + vC0 * .15; gAO = 1.; }
      else {
        if (gA.z > .5) { vec3 m = texture(uPrint, vec3(vFab / gA.w, gA.z - 1.)).rgb; base = mix(mix(mix(vC0, vC1, m.r), vC2, m.g), vC3, m.b); }
        base *= pow(vCol.rgb, vec3(2.2)) * (gWv.b * 1.5 + .25);
        float edge = smoothstep(.56, .80, wear) ; if (gM == 4) { base = mix(base, base * 1.5 + .02, edge * .35); base *= .88 + .24 * smoothstep(.30, .62, grit.r); } else if (gM == 12) base = mix(base, base * 1.8 + .02, edge * .6 * grit.r); else if (gM > 4 && gM < 12 || gM == 14) base = mix(base, base * 1.22 + .01, edge * .5); if (gM == 15 || gM == 16) { base = mix(base, vec3(.36), edge * .35 * grit.b); }
        base *= .90 + .20 * grit.r; float low = smoothstep(.75, .0, vHigh), dust = smoothstep(.40, .75, grit.r * .55 + grit.g * .25 + low * .42 + (1. - gMap.b) * .10); base = mix(base, vC3 * 0. + vec3(.155, .120, .085), dust * (.10 + .34 * low)); rough = mix(rough, .95, dust * .5); rough = gM > 11 ? rough * (vCol.a < .999 ? vCol.a / gB.x * .9 + .1 : 1.) : rough;
      }
      gCloth = gB.z; gSheen = gB.z * (base * 1.6 + .02); diffuseColor.rgb = base;`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough, .05, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gB.y;')
    .replace('#include <normal_fragment_maps>', `
      if (gM != 2 && gM != 3) { vec3 t = vec3(gMap.rg * 2. - 1., 0.); t.z = sqrt(max(.05, 1. - dot(t.xy, t.xy))); vec3 g = normal * faceDirection; g = normalize(frame(-vViewPosition, normal, vAt) * t); vec2 wv = (gWv.rg * 2. - 1.) * gB.w; mat3 F = frame(-vViewPosition, normal, vFab); normal = normalize(g + (F[0] * wv.x + F[1] * wv.y)); }
      else if (gM == 3) { vec2 wv = (gWv.rg * 2. - 1.); mat3 F = frame(-vViewPosition, normal, vFab); normal = normalize(normal + (F[0] * wv.x + F[1] * wv.y) * .8); }
      if (gM == 0) { vec2 px = vec2(1. / ${HW}., 1. / ${HH}.); float h0 = gHead.a, hx = texture(uHeads, vec3(vFab + vec2(px.x, 0.), vMat.w)).a - h0, hy = texture(uHeads, vec3(vFab + vec2(0., px.y), vMat.w)).a - h0; mat3 F = frame(-vViewPosition, normal, vFab); normal = normalize(normal - (F[0] * hx + F[1] * hy) * 7.); }`)
    .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= mix(gAO, 1., .12) * mix(vec3(1.), vec3(1.08, .97, .93), gSkin * (1. - gAO)); reflectedLight.indirectSpecular *= gAO * gAO; reflectedLight.indirectDiffuse += reflectedLight.indirectDiffuse * gSheen * .6;`);
}
// The renderer adds its own patch for skinning; both run, whichever way it installs itself.
export function peopleMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ roughness: .85, metalness: 0, side: THREE.DoubleSide }); let theirs = null, key = null;
  Object.defineProperty(m, 'onBeforeCompile', { configurable: true, get: () => (sh, r) => { if (sh.obPeople) return; sh.obPeople = true; patch(sh, uniforms); theirs?.call(m, sh, r); }, set(f) { theirs = f; } });
  let busy = false; Object.defineProperty(m, 'customProgramCacheKey', { configurable: true, get: () => () => { if (busy) return ''; busy = true; const k = 'obpeople2|' + (key?.call(m) ?? ''); busy = false; return k; }, set(f) { key = f; } });
  return m;
}

// ---- who wears what ------------------------------------------------------------------------------------------------------
const CAMO = { // ground, blotches, flecks, dark strokes; then gear, helmet cover follows the uniform
  frost: [0xb9bcb8, 0x8d938f, 0xd6d7d2, 0x4c524f, 0x6d6f66], canyon: [0xa07a56, 0x7d583c, 0xc2a27a, 0x4a3628, 0x7c6a4c], forest: [0x5a5a42, 0x40452f, 0x7a7258, 0x292a22, 0x56523f], dunes: [0xb39d75, 0x91794f, 0xcfbd97, 0x66543a, 0x8d7a57],
  steppe: [0x807a58, 0x625e40, 0xa39a74, 0x413d2d, 0x6b654b], slate: [0x5d6661, 0x434c4a, 0x7d857d, 0x2a302f, 0x4b504a], ash: [0x4a4a48, 0x34343a, 0x6a6762, 0x1f1f21, 0x3c3b38],
};
const WARD = {
  shirt: [[0x7a2a22, 0x26201f, 0x8c8272, 0xb9ab8e], [0x2f4a5c, 0x1b232b, 0x8a8f8c, 0xb8b2a2], [0x45583a, 0x22281c, 0x8f8a63, 0xb7ac84], [0x6e4a2c, 0x2b211a, 0xa88f66, 0xc9b790], [0x4b4f55, 0x24262a, 0x85888c, 0xb2b2ae]], check: [[0x8a2f28, 0x2a2426, 0xb8aa92, 0xd8ccb0], [0x3a5f7c, 0x1f2a36, 0x9aa4a8, 0xd2ccbc], [0x4f7048, 0x24301f, 0xa8a478, 0xd4c8a0], [0x9a6a34, 0x33271c, 0xc4a878, 0xe0d2ae], [0x6a4a6a, 0x2a2230, 0x9a8a98, 0xcfc4c4]], coat: [0x7e322b, 0x2f4d68, 0x9a8a66, 0x46624c, 0x5e4a5c, 0xa89a80, 0x3a3f46, 0x8a5f34], hat: [0x7a2f2a, 0x2c3f58, 0x8c7a5a, 0x3c4a3c, 0x33343a, 0xa08c6c],
  jacket: [0x4d4f38, 0x5a4a36, 0x38424b, 0x2f3130, 0x6a5b41, 0x43392f, 0x54584f],
  denim: [0x2d3d55, 0x39495e, 0x242b36, 0x4d5c6e], trousers: [0x5a5440, 0x3f4236, 0x6e6148, 0x35373a, 0x4a4032], knit: [0x26282b, 0x4a3a2c, 0x39443a, 0x5b2e28, 0x54534d], cap: [0x3a3f33, 0x2b2f38, 0x5e5141, 0x4a2a26, 0x2a2a2a], gear: [0x5a503c, 0x424334, 0x2e2e2c, 0x6b5f4a], cloth: [0x6a2f26, 0x3a4a3a, 0x7a6a4a, 0x2f3a48, 0x4a4a48], shoe: [0x5b4129, 0x3b3029, 0x6f5638, 0x2a2624], trainer: [0x55585a, 0x2c2e32, 0x6a6258, 0x39444f], inner: [0x55554f, 0x8b867a, 0x2f3338, 0x5b4a3f], hair: { black: 0x211b17, dark: 0x3a2a1f, brown: 0x553c29, light: 0x7a5d3d, red: 0x6a3a20, grey: 0x77726c, salt: 0x57524c },
};
const hash = (...a) => { let h = 2166136261; for (const v of a) for (const c of String(v) + '|') { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ h >>> 15) >>> 0; };
const CIVIL = 100, rows = new Map(), col = new THREE.Color(), hsl = {};
let pack = null;
// One palette row per combination actually worn; the same soldier gets the same colours everywhere.
// From CIVIL up they are people who only live here, and own something in another colour.
// team: colour of the vest and helmet band, for contractors.
export function paletteRow(look, biome, v = 0, team = 0xe8590c) {
  if (typeof look === 'string') look = pack.looks.find(l => l.name === look); const key = look.name + '|' + (look.kind === 'soldier' ? biome : look.kind === 'friendly' ? team : '') + '|' + v; let row = rows.get(key); if (row !== undefined) return row; row = rows.size % ROWS; if (rows.size >= ROWS) for (const [k, r] of rows) if (r === row) { rows.delete(k); break; } rows.set(key, row);
  const D = pack.palette.image.data, pick = (l, s) => l[hash(look.name, v, s) % l.length], j = (s, k) => (hash(look.name, v, s) % 1000 / 1000 - .5) * k, put = (i, hex, s = 0, k = .05) => { col.set(hex).getHSL(hsl, THREE.SRGBColorSpace); col.setHSL((hsl.h + j(s + 'h', k * .25) + 1) % 1, cl(hsl.s * (1 + j(s + 's', k * 3))), cl(hsl.l * (1 + j(s + 'l', k * 4))), THREE.SRGBColorSpace); const o = (row * COLS + i) * 4; D[o] = col.r; D[o + 1] = col.g; D[o + 2] = col.b; D[o + 3] = 1; };
  if (look.kind === 'soldier') { const c = CAMO[biome] ?? CAMO.forest; for (let i = 0; i < 4; i++) { put(i, c[i], 'c', .02); put(4 + i, c[i], 'c', .02); } put(8, c[4], 'h', .03); put(9, c[4], 'g', .06); put(10, pick([0x6b5538, 0x4a3b2a, 0x2c2825], 'b'), 'b'); put(13, pick([0x3a3a34, 0x5c5138, 0x26262a], 'gl'), 'gl'); put(14, c[4], 'p', .08); }
  else if (look.kind === 'friendly') { if (look.plaid) pick(WARD.shirt, 'sh').forEach((c, i) => put(i, c, 'sh', .04)); else for (let i = 0; i < 4; i++) put(i, pick([0x8a6a42, 0x6f6a5c, 0x54585c, 0x7a5a36], 'ja'), 'ja', .03); for (let i = 0; i < 4; i++) put(4 + i, look.jeans ? pick(WARD.denim, 'tr') : pick([0x3c4046, 0x5a5346, 0x33383f], 'tr'), 'tr', .03); put(8, pick([0xdcd8cc, 0xd8d8d2], 'he'), 'he', .02); put(9, 0x3a3026, 'ge'); put(10, pick(WARD.shoe, 'bo'), 'bo'); put(13, pick([0x9a7a48, 0x6a5a40], 'gl'), 'gl'); put(14, 0x3a3a34, 'pa'); }
  else { const civil = v >= CIVIL, sh = pick(civil ? WARD.check : WARD.shirt, 'sh'); if (look.plaid) sh.forEach((c, i) => put(i, c, 'sh', .04)); else for (let i = 0; i < 4; i++) put(i, pick(civil ? WARD.coat : WARD.jacket, 'ja'), 'ja'); const t = pick(look.jeans ? WARD.denim : WARD.trousers, 'tr'); for (let i = 0; i < 4; i++) put(4 + i, t, 'tr'); put(8, pick(civil ? WARD.hat : look.knit ? WARD.knit : WARD.cap, 'he'), 'he'); put(9, pick(WARD.gear, 'ge'), 'ge'); put(10, pick(look.trainers ? WARD.trainer : WARD.shoe, 'bo'), 'bo'); put(13, pick(WARD.cloth, 'cl'), 'cl'); put(14, pick(WARD.gear, 'pa'), 'pa'); }
  put(11, look.kind === 'soldier' ? (CAMO[biome] ?? CAMO.forest)[3] : pick(WARD.inner, 'in'), 'in'); const o = (row * COLS + 15) * 4; D[o] = D[o + 1] = D[o + 2] = D[o + 3] = 1; put(17, team, 'tm', 0);
  // whose face: variant 0 is the look's own; the others borrow another painted skin that suits, on a face shape that drifts toward its sibling
  const own = pack.skins.findIndex(k => k.name === look.name), kin = pack.skins.map((k, i) => i).filter(i => { const k = pack.skins[i]; return k.fem === (look.small ?? 0) && (look.hat || k.bald === (look.bald ?? 0)); }), skin = v === 0 || !kin.length ? max(0, own) : kin[(hash(look.name, 'skin') + v * 5) % kin.length], S = pack.skins[skin];
  put(12, WARD.hair[S.hair] ?? WARD.hair.dark, 'ha', .03); col.setRGB(...S.tone, THREE.SRGBColorSpace); const q = (row * COLS + 16) * 4; D[q] = col.r; D[q + 1] = col.g; D[q + 2] = col.b; D[q + 3] = 1; D[row * COLS * 4 + 3] = v === 0 ? 0 : [1, .55, -.45, 1.15, .3, .8, -.3][(v - 1) % 7]; D[(row * COLS + 1) * 4 + 3] = skin; pack.palette.needsUpdate = true; return row;
}
let opening = null; // one pack for everybody: enemies and teammates ask at the same moment
export async function open(url) { return pack ??= await (opening ??= loadPack(url).catch(e => { opening = null; throw e; })); }

// Which looks suit which role, for each side of the raiders.
const CAST = {
  irregular: { runner: ['i_hoodie', 'i_open', 'i_flannel'], rifleman: ['i_jacket', 'i_flannel', 'i_woman'], sapper: ['i_fleece', 'i_jacket'], marksman: ['i_woman', 'i_hoodie'], grenadier: ['i_fleece', 'i_open'], heavy: ['i_fleece', 'i_jacket'] },
  soldier: { runner: ['s_bare', 's_woman'], rifleman: ['s_helmet', 's_woman', 's_cap'], sapper: ['s_pack', 's_bare'], marksman: ['s_cap', 's_pack'], grenadier: ['s_pack', 's_comms'], heavy: ['s_comms', 's_helmet'] },
};
const VARIANTS = 8; // colour sets per look (and per biome for soldiers)
const variantOf = n => (n * 6151 | 0) % VARIANTS;
// Who a soldier is. seed: any number that stays with him. side: 'irregular' | 'soldier' | 'friendly', drawn from the seed when left out.
export function outfits(role, biome, seed, side, team) {
  if (!pack) throw new Error('people: await open() first'); const h = hash(role, seed), kind = side ?? (h % 2 ? 'soldier' : 'irregular'), list = (kind === 'friendly' ? ['f_man', 'f_woman'] : CAST[kind][role] ?? CAST[kind].rifleman).map(n => pack.looks.find(l => l.name === n)).filter(Boolean), look = list[(h >>> 4) % list.length] ?? pack.looks[0];
  return { look: look.name, layer: look.layer, kind, row: paletteRow(look, biome, (h >>> 9) % VARIANTS, team), scale: (look.small ? .925 : .975) + (h >>> 14) % 100 / 100 * .055 };
}
// Called once by enemies.js. A look serves several roles; geometry, textures and shader are shared between them.
export async function loadPeople(G, register) {
  const p = await open(); G.renderer?.domElement?.addEventListener?.('webglcontextlost', () => p.refill());
  const biomeOf = (e, g) => g.world?.biomeAt?.(e.pos.x, e.pos.z)?.id ?? g.world?.biome?.id ?? 'forest', person = new Map();
  const make = (L, kind) => person.get(L.name) ?? person.set(L.name, { inverseBind: p.bind, dims: p.dims, irregular: kind === 'irregular', row: (e, g) => paletteRow(L, biomeOf(e, g), variantOf(e.look)), scale: L.small ? .945 : 1, meshes: [0, 1, 2].map(l => ({ lod: l, geometry: L.geometry[l], material: p.material(), shadow: true })) }).get(L.name);
  for (const kind in CAST) for (const role in CAST[kind]) for (const n of CAST[kind][role]) { const L = p.looks.find(l => l.name === n); if (L) register(role + ':' + n, make(L, kind)); }
}

// The same clothes for somebody who has no use for webbing. The cloth under straps and pouches was cut out when the looks were made, so
// taking the gear off would leave holes: instead every point of it moves onto the nearest point of the coat and becomes coat.
function plain(L) {
  const src = L.geometry[0].attributes, P = src.position.array, M = src.aMat.array, n = P.length / 3, coat = [], gear = []; for (let i = 0; i < n; i++) { const t = M[i * 4 + 1], m = M[i * 4], y = P[i * 3 + 1]; if (t === TINT.top) coat.push(i); else if (t === TINT.gear || t === TINT.pack || t === TINT.misc && m > 12 && m < 17 && y > .75 && y < 1.6) gear.push(i); }
  const near = gear.map(i => { let b = i, bd = 1e9; for (const j of coat) { const dx = P[i * 3] - P[j * 3], dy = P[i * 3 + 1] - P[j * 3 + 1], dz = P[i * 3 + 2] - P[j * 3 + 2], d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; b = j; } } return b; }), attr = {};
  for (const k in src) { const a = src[k], w = a.itemSize, A = a.array.slice(); gear.forEach((i, q) => { for (let c = 0; c < w; c++) A[i * w + c] = a.array[near[q] * w + c]; }); if (k === 'aCol') for (const i of [...coat, ...gear]) for (let c = 0; c < 4; c++) /* and the shadow of the straps goes: see gAO */ A[i * 4 + c] = c < 3 ? Math.max(A[i * 4 + c], 222) : 0; if (k === 'position') { const N = src.normal, s = N.normalized ? 127 : 1; gear.forEach((i, q) => { for (let c = 0; c < 3; c++) A[i * 3 + c] -= N.array[near[q] * N.itemSize + c] / s * .004; }); } attr[k] = new THREE.BufferAttribute(A, w, a.normalized); }
  return L.geometry.map(g => { const q = new THREE.BufferGeometry(); for (const k in attr) q.setAttribute(k, attr[k]); q.setIndex(g.index); return q; });
}
const LOCALS = ['i_flannel', 'i_open', 'i_jacket', 'i_woman', 'i_fleece'];
// The people of the towns, one look per call, so that no frame has to make them all. False when there are no more to make.
export async function loadLocal(G, register, i) {
  const p = await open(), L = p.looks.find(l => l.name === LOCALS[i]); if (!L) return i < LOCALS.length; const biomeOf = e => G.world?.biomeAt?.(e.pos.x, e.pos.z)?.id ?? 'forest', geometry = plain(L);
  register('civil:' + L.name, { inverseBind: p.bind, dims: p.dims, irregular: true, civil: true, row: e => paletteRow(L, biomeOf(e), CIVIL + variantOf(e.look)), scale: L.small ? .945 : 1, meshes: [0, 1, 2].map(l => ({ lod: l, geometry: geometry[l], material: p.material(), shadow: true })) }); return i + 1 < LOCALS.length;
}

// ---- one call to put people in a scene (mock-ups, menus, tests) ----------------------------------------------------------
//   const { stage } = await import('/game/js/people.js'), S = await stage(G);
//   const e = S.add('s_helmet', { x, z, yaw, aim: 1 });     // yaw 0 looks toward -Z. Options below, all optional
//   S.settle();                                             // poses everyone; call again after changing e.aim, e.yaw, ...
// Options: y (default: the ground), aim 0..1, aimP pitch, crouch 0..1, calm 0..1 (gun low), walk [vx, vz], sprint, lean, biome (camouflage),
// variant (0 the look's own face and colours, 1, 2 ... others), team (vest colour of contractors), gun ('rifleman' | 'marksman' | 'runner' | 'grenadier'), size, far (coarse model).
// S.ids lists the looks. S.update(dt) animates them, S.clear() removes everyone.
export async function stage(G) {
  const [p, { createModels }, { createRig }, { createPeople }] = await Promise.all([open(), import('./enemymodels.js'), import('./soldierrig.js'), import('./peoplerender.js')]), ground = (x, z) => G.world?.heightAt?.(x, z) ?? 0;
  const M = createModels(G), R = createRig(G, { height: ground }), Q = createPeople(G, { rows: 24 }), list = [], held = new Float32Array(48), white = [1, 1, 1]; let id = 1;
  const kindOf = (look, gun) => Q.kinds.get(gun + ':' + look) ?? (() => { const L = p.looks.find(l => l.name === look); if (!L) throw new Error('no look called ' + look + ', there is: ' + p.looks.map(l => l.name).join(', ')); return Q.register(gun + ':' + look, { inverseBind: p.bind, meshes: [0, 1].map(l => ({ lod: l, geometry: L.geometry[l], material: p.material() })) }); })();
  const S = {
    ids: p.looks.map(l => l.name), list, rig: R, people: Q,
    add(look, { x = 0, y, z = 0, yaw = 0, aim = 0, aimP = 0, crouch = 0, calm = 0, walk, sprint = false, lean = 0, biome, variant = 0, team, gun = 'rifleman', size, far = false } = {}) {
      const k = kindOf(look, gun), e = { id: id++, type: gun, def: {}, pos: new THREE.Vector3(x, y ?? ground(x, z), z), vel: new THREE.Vector3(...(walk ? [walk[0], 0, walk[1]] : [0, 0, 0])), yaw, aimY: yaw, aimP, aim, st: 0, stK: 0, rise: 0, crouch, lean, sprint, calm, rec: 0, flash: 0, guard: 0, open: 0, look: (id * .371) % 1, elite: false, groundY: 0, vis: true, far };
      e.outfit = k; e.dim = p.dims; e.wear = [white, white, white, white]; e.palRow = paletteRow(p.looks.find(l => l.name === look), biome ?? G.world?.biomeAt?.(x, z)?.id ?? 'forest', variant, team); R.newRig(e, M.kinds[gun]); e.size = size ?? (p.looks.find(l => l.name === look).small ? .945 : 1); R.plant(e); list.push(e); return e;
    },
    update(dt) {
      M.begin(); Q.begin(); M.clearLines(); for (const e of list) { e.pos.addScaledVector(e.vel, dt); if (e.vel.x || e.vel.z) e.pos.y = ground(e.pos.x, e.pos.z); R.pose(e, dt); Q.put(e, e.far); held.set(e.P.subarray(256, 304)); for (let i = 0; i < 3; i++) { held[i * 16 + 12] = 0; held[i * 16 + 13] = 1; held[i * 16 + 15] = 0; } M.put(M.kinds['gun.' + e.type], held, e.far); }
      M.end(0); Q.end(0);
    },
    settle(n = 70) { const t = G.time.now, v = list.map(e => e.pos.clone()); for (let i = 0; i < n; i++) { G.time.now += 1 / 60; S.update(1 / 60); } list.forEach((e, i) => { if (e.vel.x || e.vel.z) { const d = v[i].sub(e.pos); e.pos.add(d); for (const o of [0, 8]) for (const q of [0, 3]) { e.feet[o + q] += d.x; e.feet[o + q + 2] += d.z; } } }); S.update(0); G.time.now = t; return S; },
    clear() { list.length = 0; S.update(0); },
  };
  return S;
}
