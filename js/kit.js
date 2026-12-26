// Hard-surface model kit. Build a whole machine or gun as one merged geometry that draws in
// one call, with per-part colour, metalness, roughness, glow and worn edges.
//
//   const g = new Kit()
//     .box(1, .4, 2, { at: [0, .5, 0], c: PAL.orange })              // chamfered box
//     .cyl(.2, .2, .6, { at: [0, .9, 0], rot: [Math.PI / 2, 0, 0], c: PAL.steel, m: 1, r: .35 })
//     .box(.3, .05, .02, { at: [0, .6, 1], c: PAL.lightCool, e: 4 }) // e = glow strength
//     .geometry();
//   const mesh = new THREE.Mesh(g, hullMaterial());
//
// Options on every part: at [x,y,z], rot [x,y,z], scale n|[x,y,z], c colour, m metalness 0..1,
// r roughness 0..1, e emissive strength (glows in colour c), w edge wear 0..1 (default .6),
// b bevel size (boxes, default 6% of the smallest side), seg radial segments.
import * as THREE from 'three';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _n3 = new THREE.Matrix3();

// Box with real chamfers. Flat faces, 45 degree edges. wear=1 on chamfer vertices.
function chamferBox(w, h, d, b) {
  const x = w / 2, y = h / 2, z = d / 2; b = Math.min(b, x * .9, y * .9, z * .9);
  const pos = [], nor = [], wear = [];
  const quad = (a, b2, c, d2, n, wr) => { for (const v of [a, b2, c, a, c, d2]) { pos.push(...v); nor.push(...n); wear.push(wr); } };
  const H = [x, y, z];
  for (let ax = 0; ax < 3; ax++) for (const s of [1, -1]) { // faces
    const u = (ax + 1) % 3, v = (ax + 2) % 3, P = (su, sv) => { const o = [0, 0, 0]; o[ax] = s * H[ax]; o[u] = su * (H[u] - b); o[v] = sv * (H[v] - b); return o; };
    const n = [0, 0, 0]; n[ax] = s;
    s > 0 ? quad(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), n, 0) : quad(P(-1, -1), P(-1, 1), P(1, 1), P(1, -1), n, 0);
  }
  const k = Math.SQRT1_2;
  for (let ax = 0; ax < 3; ax++) { // edges along ax, between u and v faces
    const u = (ax + 1) % 3, v = (ax + 2) % 3;
    for (const su of [1, -1]) for (const sv of [1, -1]) {
      const A = (t, onU) => { const o = [0, 0, 0]; o[ax] = t * (H[ax] - b); o[u] = su * (H[u] - (onU ? 0 : b)); o[v] = sv * (H[v] - (onU ? b : 0)); return o; };
      const n = [0, 0, 0]; n[u] = su * k; n[v] = sv * k;
      su * sv > 0 ? quad(A(-1, 1), A(1, 1), A(1, 0), A(-1, 0), n, 1) : quad(A(-1, 0), A(1, 0), A(1, 1), A(-1, 1), n, 1);
    }
  }
  const t = 1 / Math.sqrt(3);
  for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) {
    const a = [sx * x, sy * (y - b), sz * (z - b)], b2 = [sx * (x - b), sy * y, sz * (z - b)], c = [sx * (x - b), sy * (y - b), sz * z], n = [sx * t, sy * t, sz * t];
    for (const q of sx * sy * sz > 0 ? [a, b2, c] : [a, c, b2]) { pos.push(...q); nor.push(...n); wear.push(1); }
  }
  // fix any winding that disagrees with its normal
  for (let i = 0; i < pos.length; i += 9) {
    const ux = pos[i + 3] - pos[i], uy = pos[i + 4] - pos[i + 1], uz = pos[i + 5] - pos[i + 2], vx = pos[i + 6] - pos[i], vy = pos[i + 7] - pos[i + 1], vz = pos[i + 8] - pos[i + 2];
    if ((uy * vz - uz * vy) * nor[i] + (uz * vx - ux * vz) * nor[i + 1] + (ux * vy - uy * vx) * nor[i + 2] < 0)
      for (let j = 0; j < 3; j++) { const q = pos[i + 3 + j]; pos[i + 3 + j] = pos[i + 6 + j]; pos[i + 6 + j] = q; }
  }
  return { pos, nor, wear };
}
function fromGeo(g) {
  if (g.index) g = g.toNonIndexed();
  const n = g.attributes.position.count;
  return { pos: g.attributes.position.array, nor: g.attributes.normal.array, wear: new Float32Array(n) };
}

export class Kit {
  constructor() { this.parts = []; this.base = new THREE.Matrix4(); this.stack = []; }
  // Everything added until pop() is placed inside this transform.
  push(at = [0, 0, 0], rot = [0, 0, 0], scale = 1) { this.stack.push(this.base.clone()); this.base.multiply(mat(at, rot, scale)); return this; }
  pop() { this.base = this.stack.pop(); return this; }
  add(raw, o = {}) { this.parts.push({ raw, m: this.base.clone().multiply(mat(o.at, o.rot, o.scale)), o }); return this; }
  box(w, h, d, o = {}) { return this.add(chamferBox(w, h, d, o.b ?? Math.min(w, h, d) * .06 + .003), o); }
  // Cylinder / cone along Y. b bevels both rims.
  cyl(rt, rb, h, o = {}) {
    const b = o.b ?? Math.min(rt, rb, h) * .1, s = o.seg ?? 16;
    if (b <= 0 || rt < .001 || rb < .001) return this.add(fromGeo(new THREE.CylinderGeometry(rt, rb, h, s, 1, o.open ?? false, 0, o.arc ?? Math.PI * 2)), o);
    const pts = [[0, -h / 2], [rb - b, -h / 2], [rb, -h / 2 + b], [rt, h / 2 - b], [rt - b, h / 2], [0, h / 2]];
    return this.lathe(pts, { ...o, seg: s, wearAt: [2, 3], flat: true });
  }
  // Revolve [radius, y] points around Y. Hard edges between segments.
  lathe(pts, o = {}) {
    const s = o.seg ?? 20, pos = [], nor = [], wear = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [r0, y0] = pts[i], [r1, y1] = pts[i + 1], dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy) || 1, nr = dy / l, ny = -dr / l, wr = l < Math.max(r0, r1) * .25 ? 1 : 0;
      for (let j = 0; j < s; j++) {
        const a = j / s * Math.PI * 2, b = (j + 1) / s * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        const v = (r, y, c, q) => { pos.push(r * c, y, r * q); nor.push(nr * c, ny, nr * q); wear.push(wr); };
        if (r0 > 1e-5) { v(r0, y0, ca, sa); v(r1, y1, cb, sb); v(r0, y0, cb, sb); }
        if (r1 > 1e-5) { v(r0, y0, ca, sa); v(r1, y1, ca, sa); v(r1, y1, cb, sb); }
      }
    }
    return this.add({ pos, nor, wear }, o);
  }
  sphere(r, o = {}) { return this.add(fromGeo(new THREE.SphereGeometry(r, o.seg ?? 16, Math.ceil((o.seg ?? 16) * .7))), o); }
  torus(r, t, o = {}) { return this.add(fromGeo(new THREE.TorusGeometry(r, t, o.tseg ?? 8, o.seg ?? 20, o.arc ?? Math.PI * 2)), o); }
  // Tube along points [[x,y,z],...]: cables, hoses, pipes.
  tube(pts, r, o = {}) {
    const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'catmullrom', o.tension ?? .5);
    return this.add(fromGeo(new THREE.TubeGeometry(c, o.steps ?? pts.length * 5, r, o.seg ?? 8, false)), o);
  }
  // Extrude a 2D outline [[x,y],...] by depth along Z, centred, bevelled.
  extrude(pts, depth, o = {}) {
    const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), b = o.b ?? .01;
    if (o.holes) for (const h of o.holes) s.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(...p))));
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(.001, depth - b * 2), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 6 });
    g.translate(0, 0, -(depth - b * 2) / 2); g.computeVertexNormals();
    return this.add(fromGeo(g), o);
  }
  gear(r, t, teeth, o = {}) {
    const p = []; for (let i = 0; i < teeth; i++) for (const [f, k] of [[-.3, .82], [-.18, 1], [.18, 1], [.3, .82]]) { const a = (i + f) / teeth * Math.PI * 2; p.push([Math.cos(a) * r * k, Math.sin(a) * r * k]); }
    const hole = []; for (let i = 12; i > 0; i--) { const a = i / 12 * Math.PI * 2; hole.push([Math.cos(a) * r * .3, Math.sin(a) * r * .3]); }
    return this.extrude(p, t, { holes: [hole], ...o });
  }
  bolts(points, r = .02, o = {}) { for (const at of points) this.cyl(r, r, r, { seg: 6, m: 1, r: .4, c: 0x9aa0a6, ...o, at }); return this; }
  geometry() {
    let n = 0; for (const p of this.parts) n += p.raw.pos.length / 3;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), S = new Float32Array(n * 4); let i = 0; const v = new THREE.Vector3();
    for (const { raw, m, o } of this.parts) {
      _n3.getNormalMatrix(m); _c.set(o.c ?? 0x888888); const flip = m.determinant() < 0, cnt = raw.pos.length / 3, w = o.w ?? .6;
      for (let j = 0; j < cnt; j++) {
        const k = i + (flip ? j - j % 3 + (2 - j % 3) : j);
        v.set(raw.pos[j * 3], raw.pos[j * 3 + 1], raw.pos[j * 3 + 2]).applyMatrix4(m).toArray(P, k * 3);
        v.set(raw.nor[j * 3], raw.nor[j * 3 + 1], raw.nor[j * 3 + 2]).applyMatrix3(_n3).normalize().toArray(N, k * 3);
        C[k * 3] = _c.r; C[k * 3 + 1] = _c.g; C[k * 3 + 2] = _c.b;
        S[k * 4] = o.m ?? 0; S[k * 4 + 1] = o.r ?? .55; S[k * 4 + 2] = o.e ?? 0; S[k * 4 + 3] = (raw.wear[j] ?? 0) * w + w * .12;
      }
      i += cnt;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('aSurf', new THREE.BufferAttribute(S, 4));
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
  mesh(opts) { const m = new THREE.Mesh(this.geometry(), hullMaterial(opts)); m.castShadow = m.receiveShadow = true; return m; }
}
function mat(at = [0, 0, 0], rot = [0, 0, 0], scale = 1) {
  return new THREE.Matrix4().compose(_p.set(...at), _q.setFromEuler(_e.set(...rot)), typeof scale === 'number' ? _s.setScalar(scale) : _s.set(...scale));
}

// Tileable RGBA noise: r = soft grime, g = scratches, b = fine grain, a = big blotches.
let _noise;
export function noiseTexture() {
  if (_noise) return _noise;
  const N = 256, d = new Uint8Array(N * N * 4); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const layer = f => { const g = new Float32Array(f * f).map(rnd); return (x, y) => { x *= f / N; y *= f / N; const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), G = (a, b) => g[(b % f) * f + a % f]; return (G(xi, yi) * (1 - u) + G(xi + 1, yi) * u) * (1 - v) + (G(xi, yi + 1) * (1 - u) + G(xi + 1, yi + 1) * u) * v; }; };
  const L = [4, 8, 16, 32, 64, 128].map(layer), scr = new Float32Array(N * N);
  for (let i = 0; i < 170; i++) { let x = rnd() * N, y = rnd() * N; const a = rnd() * 6.28, l = 12 + rnd() * 90, s = .25 + rnd() * .75; for (let t = 0; t < l; t++) { x += Math.cos(a); y += Math.sin(a); const k = ((y | 0) + N * 4) % N * N + ((x | 0) + N * 4) % N; scr[k] = Math.max(scr[k], s * Math.sin(t / l * Math.PI)); } }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x), s = L.map(f => f(x, y));
    d[i * 4] = 255 * (s[1] * .4 + s[2] * .3 + s[3] * .2 + s[4] * .1); d[i * 4 + 1] = 255 * scr[i]; d[i * 4 + 2] = 255 * (s[5] * .5 + rnd() * .5); d[i * 4 + 3] = 255 * (s[0] * .6 + s[1] * .4);
  }
  _noise = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); _noise.wrapS = _noise.wrapT = THREE.RepeatWrapping; _noise.magFilter = THREE.LinearFilter; _noise.minFilter = THREE.LinearMipmapLinearFilter; _noise.generateMipmaps = true; _noise.anisotropy = 4; _noise.needsUpdate = true;
  return _noise;
}

// Shared uniforms: world agent drives snow, combat uses flash through instanceColor or uFlash.
export const hullUniforms = { uSnow: { value: 0 } };
const cache = new Map();
/* hullMaterial(opts) returns a cached, patched MeshStandardMaterial for Kit geometry. Options:
   scale  detail density (default 1; use 4 for a gun seen up close)
   snow   true to let frost settle on upward faces (outdoor machines)
   glow   multiplier on every emissive part (material.userData.uGlow.value can be animated when unique:true)
   grime  0..1 dirt amount (default .5)
   unique true to get your own copy instead of the shared one
   wearColor bare metal colour under the paint */
export function hullMaterial(opts = {}) {
  const { scale = 1, snow = false, glow = 1, grime = .5, unique = false, wearColor = 0xa7adb3, ...rest } = opts, key = JSON.stringify(opts);
  if (!unique && cache.has(key)) return cache.get(key);
  const mt = new THREE.MeshStandardMaterial({ vertexColors: true, ...rest }), u = { uNoise: { value: noiseTexture() }, uScale: { value: scale }, uGlow: { value: glow }, uGrime: { value: grime }, uBare: { value: new THREE.Color(wearColor) }, uFlash: { value: 0 }, uSnow: snow ? hullUniforms.uSnow : { value: 0 } };
  mt.userData = u;
  mt.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aSurf; varying vec4 vSurf; varying vec3 vOP, vON, vWN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vSurf = aSurf; vOP = position; vON = normal; vec3 wn = normal;
      #ifdef USE_INSTANCING
        wn = mat3(instanceMatrix) * wn;
      #endif
      vWN = mat3(modelMatrix) * wn;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vSurf; varying vec3 vOP, vON, vWN; uniform sampler2D uNoise; uniform float uScale, uGlow, uGrime, uFlash, uSnow; uniform vec3 uBare;
      vec4 tri(vec3 p, vec3 n) { vec3 w = pow(abs(n), vec3(4.)); w /= w.x + w.y + w.z; return texture2D(uNoise, p.zy) * w.x + texture2D(uNoise, p.xz) * w.y + texture2D(uNoise, p.xy) * w.z; }
      float hWear, hSnow, hH;`)
      .replace('#include <color_fragment>', `
      vec3 on = normalize(vON); vec4 nz = tri(vOP * .55 * uScale, on), nf = tri(vOP * 2.1 * uScale + .37, on);
      vec3 paint = vColor.rgb; float glowing = step(.001, vSurf.z);
      paint *= 1. - uGrime * (smoothstep(.42, .75, nz.r) * .5 + smoothstep(.5, .1, nz.a) * .22) ; paint *= .93 + nf.b * .14;
      hWear = smoothstep(.62, .8, vSurf.w * .75 + nf.r * .55 + nz.g * vSurf.w * .5) * (1. - glowing) * step(.01, vSurf.w);
      hWear = max(hWear, smoothstep(.55, .9, nf.g) * .35 * smoothstep(.02, .1, vSurf.w) * (1. - glowing));
      hSnow = uSnow * smoothstep(.55, .9, normalize(vWN).y + (nz.r - .5) * .7) * (1. - glowing);
      hH = (nz.r * .5 + nf.r * .3 - nf.g * .35 - hWear * .25);
      vec3 base = mix(paint, uBare, hWear); base = mix(base, vec3(.80, .86, .92), hSnow);
      diffuseColor.rgb = mix(base, vec3(0.02), glowing);
      #ifdef USE_INSTANCING_COLOR
      #endif`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(mix(vSurf.y + (nz.r - .5) * .35 - nf.g * .12, .34, hWear), .06, 1.); roughnessFactor = mix(roughnessFactor, .85, hSnow);`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = mix(vSurf.x, 1., hWear); metalnessFactor *= 1. - hSnow;`)
      .replace('#include <normal_fragment_maps>', `
      { vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float hx = dFdx(hH), hy = dFdy(hH); vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
        vec3 grad = sign(det) * (hx * r1 + hy * r2); normal = normalize(max(abs(det), 1e-9) * normal - clamp(.006 / uScale, .0, .02) * grad); }`)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance = vColor.rgb * vSurf.z * uGlow + vec3(1., .85, .7) * uFlash;`);
  };
  mt.customProgramCacheKey = () => 'hull1';
  if (!unique) cache.set(key, mt);
  return mt;
}
