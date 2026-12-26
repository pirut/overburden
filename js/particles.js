// GPU particles. A spawn writes one record into a ring buffer; the vertex shader works out where the particle is from its
// age, so nothing is touched again on the CPU. A birth time in the future is allowed: whole explosions are scheduled in one go.
//
//   Puffs   soft sprites: smoke, dust, snow, fire. Premultiplied blending, so fire and smoke share one draw and sort together.
//   Sparks  velocity-stretched streaks and small solid clods with gravity and a bounce off the floor
//   Chunks  real lit geometry (scrap, rock, brass) thrown by the same ballistic code
//   Lines   camera-facing ribbons: tracers, arcs, beams, contrails, projectile bodies
//   Flash   muzzle flashes and blast cores
import * as THREE from 'three';

// ---- uniforms every effect shares ----
export const FX = {
  uTime: { value: 0 }, tDepth: { value: null }, uHasDepth: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uNF: { value: new THREE.Vector2(.08, 900) }, uPix: { value: 1e-3 },
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, .8, .6) }, uAmb: { value: new THREE.Color(.4, .5, .6) }, uFog: { value: new THREE.Color(.6, .7, .8) }, uFogD: { value: .006 },
  uWind: { value: new THREE.Vector3() }, uLP: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, uLC: { value: [0, 1, 2].map(() => new THREE.Vector3()) }, n3: { value: null }, tA: { value: null }, tB: { value: null },
};
export const GLSL_DEPTH = /* glsl */`
uniform highp sampler2D tDepth; uniform vec2 uRes, uNF; uniform float uHasDepth;
float sceneZ() { if (uHasDepth < .5) return 1e5; float d = texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).x; return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }`;
const GLSL_FOG = 'uniform vec3 uFog; uniform float uFogD; float fogF(float z) { float d = z * uFogD; return 1. - exp(-d * d); }\n';
// Ballistic arc with up to two bounces off a flat floor. st returns 0..1 how settled it is.
const GLSL_ARC = /* glsl */`
vec3 arcPos(vec3 p, vec3 v, float t, float g, float fl, float e, out float st) {
  float h = max(p.y - fl, 0.), vi = sqrt(v.y * v.y + 2. * g * h), t1 = g > 0. ? (v.y + vi) / g : 1e9; st = 0.;
  if (t < t1 || e < 0.) return p + v * t - vec3(0., .5 * g * t * t, 0.);
  vec3 q = p + v * t1; q.y = fl; float s = t - t1, v1 = vi * e, t2 = 2. * v1 / g; vec2 f = v.xz * .55;
  if (s < t2) { st = .35; return vec3(q.x + f.x * s, fl + v1 * s - .5 * g * s * s, q.z + f.y * s); }
  q.xz += f * t2; s -= t2; float v2 = v1 * e, t3 = 2. * v2 / g; f *= .5; st = .7;
  if (s < t3) return vec3(q.x + f.x * s, fl + v2 * s - .5 * g * s * s, q.z + f.y * s);
  st = 1.; q.xz += f * (t3 + .12 * (1. - exp(-(s - t3) * 6.))); return q;
}`;

const quadGeo = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); return g; };

// Instanced ring buffer: `vecs` vec4 attributes per instance, interleaved, uploaded only where written.
export class Ring {
  constructor(cap, names, geo) {
    this.cap = cap; this.st = names.length * 4; this.a = new Float32Array(cap * this.st); this.i = 0; this.lo = 1e9; this.hi = -1; this.end = -1; this.high = 0;
    for (let k = 0; k < cap; k++) this.a[k * this.st + 3] = -1e6; // born long ago = dead
    this.buf = new THREE.InstancedInterleavedBuffer(this.a, this.st, 1); this.buf.setUsage(THREE.DynamicDrawUsage); this.geo = geo;
    names.forEach((n, k) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, k * 4))); geo.instanceCount = 1;
  }
  // Reserve a record; returns its float offset. dieAt = absolute time after which it is invisible.
  next(dieAt) { const k = this.i; this.i = (k + 1) % this.cap; if (k < this.lo) this.lo = k; if (k > this.hi) this.hi = k; if (k + 1 > this.high) this.high = k + 1; if (dieAt > this.end) this.end = dieAt; return k * this.st; }
  flush(mesh, now) {
    mesh.visible = this.end > now || mesh.userData.warm === true; if (this.hi < 0) return;
    this.buf.addUpdateRange(this.lo * this.st, (this.hi - this.lo + 1) * this.st); // always an explicit range: ranges pile up while a system is hidden, and an empty list plus a later small one would drop the big one
    this.buf.needsUpdate = true; this.geo.instanceCount = this.high; this.lo = 1e9; this.hi = -1;
  }
  clear() { for (let k = 0; k < this.cap; k++) this.a[k * this.st + 3] = -1e6; this.lo = 0; this.hi = this.cap - 1; this.end = -1; this.i = 0; }
}
const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, toneMapped: false };
export const premul = o => new THREE.ShaderMaterial({ ...PREMUL, ...o });
const meshOf = (geo, mat, order) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; m.matrixAutoUpdate = false; m.visible = false; return m; };

// ---------------------------------------------------------------- Puffs
export class Puffs {
  constructor(cap = 4096) {
    const geo = quadGeo(); this.ring = new Ring(cap, ['aP', 'aV', 'aS', 'aC', 'aK'], geo);
    this.mesh = meshOf(geo, premul({
      uniforms: FX, vertexShader: /* glsl */`
        attribute vec4 aP, aV, aS, aC, aK; uniform float uTime; uniform vec3 uSun, uSunCol, uAmb, uWind, uFog; uniform float uFogD; uniform vec4 uLP[3]; uniform vec3 uLC[3];
        varying vec2 vQ, vCell; varying vec4 vCol, vMisc; varying vec3 vL, vGlow; varying float vZ, vSeed, vFog, vS;
        void main() {
          float t = uTime - aP.w, L = aV.w, u = t / L; if (t < 0. || u >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
          float k = max(aK.x, .02), e = (1. - exp(-k * t)) / k; vec3 vt = uWind * min(1., .25 + aK.y * .2) * step(.001, abs(aK.y)) + vec3(0., aK.y, 0.);
          vec3 p = aP.xyz + (aV.xyz - vt) * e + vt * t;
          float ex = (1. - exp(-3.6 * u)) / .9727, s = mix(aS.x, aS.y, ex); vS = s; vec4 mv = viewMatrix * vec4(p, 1.); vZ = -mv.z;
          float a = aS.z + aS.w * (1. - exp(-1.6 * t)) / 1.6, c = cos(a), n = sin(a); vec2 q = position.xy; mv.xy += vec2(q.x * c - q.y * n, q.x * n + q.y * c) * s; mv.z += s * .25 * step(s * 2., vZ);
          gl_Position = projectionMatrix * mv; if (vZ < .12) gl_Position = vec4(2., 2., 2., 1.);
          vec3 sv = (viewMatrix * vec4(uSun, 0.)).xyz; vL = vec3(sv.x * c + sv.y * n, -sv.x * n + sv.y * c, sv.z); vec3 up = (viewMatrix * vec4(0., 1., 0., 0.)).xyz; vMisc.zw = vec2(up.x * c + up.y * n, -up.x * n + up.y * c);
          vGlow = vec3(0.); for (int i = 0; i < 3; i++) { vec3 d = uLP[i].xyz - p; float r2 = dot(d, d); vGlow += uLC[i] * .10 / (1.5 + r2 + s * s) * smoothstep(1., .5, sqrt(r2) * uLP[i].w); }
          vGlow = min(vGlow, vec3(1.7)); vQ = position.xy; float cell = mod(aK.w, 16.); vCell = vec2(mod(cell, 4.), floor(cell / 4.)); vSeed = fract(aP.w * 7.31 + aS.z * 3.17);
          float fin = smoothstep(0., mix(.09, .015, step(.05, aK.z)), u); vMisc.x = u; vMisc.y = aK.z * exp(-t * (.6 + 1.35 / L)); // heat left
          vCol = vec4(aC.rgb, aC.a * fin * pow(1. - u, 1.15) * smoothstep(s * .15, s * .5 + .5, vZ)); if (aK.w > 15.5) vCol.a = -vCol.a;
          float fd = vZ * uFogD; vFog = 1. - exp(-fd * fd);
        }`,
      fragmentShader: /* glsl */`
        precision highp float; precision highp sampler3D; ${GLSL_DEPTH} uniform vec3 uSunCol, uAmb, uFog; uniform sampler2D tA, tB; uniform sampler3D n3; uniform float uTime;
        varying vec2 vQ, vCell; varying vec4 vCol, vMisc; varying vec3 vL, vGlow; varying float vZ, vSeed, vFog, vS;
        vec3 fire(float t) { t = max(t, 0.); vec3 c = vec3(1., .23, .045) * t * t * 3.0 + vec3(1., .56, .20) * pow(max(t - .40, 0.), 2.) * 15.; return min(c, vec3(12., 8., 4.2)); }
        void main() {
          if (dot(vQ, vQ) > 1.) discard; float z = sceneZ(); if (z < vZ - .05) discard;
          vec2 uv = (vCell + clamp(vQ * .5 + .5, .012, .988)) * .25; vec4 A = texture2D(tA, uv), B = texture2D(tB, uv);
          vec4 n = texture(n3, vec3(vQ * .34 + vSeed * 7., vMisc.x * .55 + vSeed)); float u = vMisc.x;
          float grit = step(2.5, vCell.y), amt = min(1., abs(vCol.a)), sf = smoothstep(-.06, .75, (z - vZ) / (vS + .05)); // melt into whatever it touches, over a distance that suits its size
          // optical depth thins as the puff spreads, and noise eats into it, so edges feather out instead of being cut
          float k = mix(1.15, .16, pow(u, .55)) * (.25 + 1.5 * n.r * n.r * 1.6), a = 1. - pow(1. - A.a * .996, k); a *= smoothstep(u * .55, u * .55 + .45, A.a * (.55 + n.r * .9));
          if (grit > .5) a = A.a; a *= amt * sf; if (a < .004 && vMisc.y < .03) discard;
          vec3 l2 = vL * vL; float lit = (vL.x > 0. ? A.r : A.b) * l2.x + (vL.y > 0. ? A.g : B.r) * l2.y + (vL.z > 0. ? B.g : mix(.30, B.b, .22)) * l2.z;
          float alb = max(vCol.r, vCol.g); lit = mix(lit, .26 + .40 * A.g, .16 + .34 * alb); // light bounces around inside pale dust, less inside soot
          vec2 up = vMisc.zw; float sky = clamp(.5 + .5 * ((up.y > 0. ? A.g : B.r) * abs(up.y) + (up.x > 0. ? A.r : A.b) * abs(up.x)) , 0., 1.);
          vec3 c = vCol.rgb * (uSunCol * lit * .44 + uAmb * mix(.18, .85, sky * sky) + vGlow * (.25 + .75 * B.g * B.g));
          vec3 em = vec3(0.); float T = vMisc.y;
          if (T > .03) { // hottest in the folds, black where the noise has cooled it
            float loc = T * (.30 + B.a * .95) + ((n.g - .5) * .95 + (n.r - .5) * .7) * min(1., T * 1.8) - .16 * (1. - T); em = fire(loc);
            float cover = smoothstep(.10, .40, loc) * smoothstep(.10, .55, A.a); a = max(a, amt * cover * sf); c *= 1. - cover; em *= smoothstep(.05, .35, A.a); }
          if (vCol.a < 0.) { gl_FragColor = vec4(vCol.rgb * A.a * a * (1. - vFog), 0.); return; } // pure light
          c = mix(c, uFog, vFog) + em * (1. - vFog * .7); gl_FragColor = vec4(c * a, a);
        }` }), 20);
  }
  // cell: 0-7 billow, 8-11 thin, 12-15 grit; +16 = pure light. heat > 0 starts as fire and cools into smoke.
  add(now, x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, drag, rise, heat, cell, rot, spin) {
    const A = this.ring.a, o = this.ring.next(now + life);
    A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = now; A[o + 4] = vx; A[o + 5] = vy; A[o + 6] = vz; A[o + 7] = life; A[o + 8] = s0; A[o + 9] = s1; A[o + 10] = rot; A[o + 11] = spin;
    A[o + 12] = r; A[o + 13] = g; A[o + 14] = b; A[o + 15] = a; A[o + 16] = drag; A[o + 17] = rise; A[o + 18] = heat; A[o + 19] = cell;
  }
}

// ---------------------------------------------------------------- Sparks and clods
export class Sparks {
  constructor(cap = 3072) {
    const geo = quadGeo(); this.ring = new Ring(cap, ['aP', 'aV', 'aC', 'aK'], geo);
    this.mesh = meshOf(geo, premul({
      uniforms: FX, vertexShader: /* glsl */`
        attribute vec4 aP, aV, aC, aK; uniform float uTime, uPix, uFogD; uniform vec3 uSun, uSunCol, uAmb; varying vec2 vQ; varying vec3 vCol; varying float vZ, vA, vKind, vFog, vU; ${GLSL_ARC}
        void main() {
          float t = uTime - aP.w, u = t / aV.w; if (t < 0. || u >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
          float st, g = abs(aK.x), e = aK.x < 0. ? -1. : .38; vKind = aK.w; vU = u; vQ = position.xy;
          vec3 a = arcPos(aP.xyz, aV.xyz, t, g, aK.y, e, st); float w = aC.w;
          if (vKind > 1.5 && vKind < 2.5) { a = aP.xyz + aV.xyz * (1. - exp(-1.4 * t)) / 1.4 + vec3(sin(t * 2.1 + aP.x * 9.), g * t, cos(t * 1.7 + aP.z * 7.)) * vec3(.22, 1., .22); }
          vec4 A = viewMatrix * vec4(a, 1.); vZ = -A.z; float mn = uPix * vZ; vA = 1.;
          if (vKind > .5 && vKind < 2.5) { if (vKind < 1.5) w *= 1. - .5 * u * u; if (w < mn * .7) { vA = w / (mn * .7); w = mn * .7; } A.xy += position.xy * w; }
          else {
            float s2, dt = min(aK.z * (1. - .6 * u), t); vec4 B = viewMatrix * vec4(arcPos(aP.xyz, aV.xyz, t - dt, g, aK.y, e, s2), 1.); if (st >= 1.) B = A;
            vec2 d = A.xy / max(vZ, .05) - B.xy / max(-B.z, .05); float l = length(d); d = l > 1e-5 ? d / l : vec2(1., 0.); vec2 s = vec2(-d.y, d.x); w *= 1. - .55 * u; mn *= .85; if (w < mn) { vA = max(w / mn, .25); w = mn; }
            vec4 q = position.x > 0. ? A : B; q.xy += (s * position.y + d * position.x) * w; A = q;
          }
          gl_Position = projectionMatrix * A; if (vZ < .15) gl_Position = vec4(2., 2., 2., 1.);
          vCol = aC.rgb; if (vKind > .5 && (vKind < 1.5 || vKind > 2.5)) vCol *= uSunCol * (.10 + .24 * max(uSun.y, 0.)) + uAmb * .7; float fd = vZ * uFogD; vFog = 1. - exp(-fd * fd);
        }`,
      fragmentShader: /* glsl */`
        precision highp float; ${GLSL_DEPTH} uniform vec3 uFog; uniform float uTime; varying vec2 vQ; varying vec3 vCol; varying float vZ, vA, vKind, vFog, vU;
        void main() {
          if (sceneZ() < vZ - .06) discard; float r = length(vQ);
          if (vKind > .5 && vKind < 1.5) { float a = smoothstep(1., .72, r) * vA * smoothstep(1., .85, vU); gl_FragColor = vec4(mix(vCol * (.75 + .35 * vQ.y), uFog, vFog) * a, a); return; }
          if (vKind > 2.5) { float a = smoothstep(1., .5, abs(vQ.y)) * smoothstep(1., .8, abs(vQ.x)) * vA * smoothstep(1., .6, vU); gl_FragColor = vec4(mix(vCol, uFog, vFog) * a, a); return; } // thread
          float k = vKind > 1.5 ? smoothstep(1., .0, r) * (.45 + .55 * sin(uTime * 13. + vCol.g * 91. + vZ)) : smoothstep(1., 0., abs(vQ.y) / (.18 + .82 * smoothstep(-1., .9, vQ.x))) * (.10 + 1.5 * pow(.5 + .5 * vQ.x, 2.2)) * smoothstep(1., .86, vQ.x);
          vec3 c = vCol * mix(vec3(1.), vec3(1., .34, .10), smoothstep(.15, .9, vU)); // cools as it flies
          gl_FragColor = vec4(c * k * vA * (1. - vU * vU) * (1. - vFog * .8), 0.);
        }` }), 24);
  }
  // kind 0 hot streak (stretch in seconds), 1 solid clod, 2 floating ember (g = rise), 3 lit thread or droplet streak. g < 0 falls without bouncing.
  add(now, x, y, z, vx, vy, vz, life, r, g, b, w, grav, floor, stretch, kind) {
    const A = this.ring.a, o = this.ring.next(now + life);
    A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = now; A[o + 4] = vx; A[o + 5] = vy; A[o + 6] = vz; A[o + 7] = life; A[o + 8] = r; A[o + 9] = g; A[o + 10] = b; A[o + 11] = w; A[o + 12] = grav; A[o + 13] = floor; A[o + 14] = stretch; A[o + 15] = kind;
  }
}

// ---------------------------------------------------------------- Chunks: lit meshes. parts = list of Kit geometries; an instance shows one of them.
export class Chunks {
  constructor(parts, material, cap, { shrink = .12, lift = .06 } = {}) {
    let n = 0; for (const g of parts) n += g.attributes.position.count; const geo = new THREE.InstancedBufferGeometry(), id = new Float32Array(n), names = ['position', 'normal', 'color', 'aSurf']; let o = 0;
    for (const k of names) { const s = parts[0].attributes[k].itemSize, a = new Float32Array(n * s); let q = 0; for (const g of parts) { a.set(g.attributes[k].array, q); q += g.attributes[k].array.length; } geo.setAttribute(k, new THREE.BufferAttribute(a, s)); }
    parts.forEach((g, i) => { id.fill(i, o, o += g.attributes.position.count); }); geo.setAttribute('aPart', new THREE.BufferAttribute(id, 1)); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); this.tris = n / 3;
    this.ring = new Ring(cap, ['aP', 'aV', 'aR', 'aC', 'aK'], geo); const base = material.onBeforeCompile;
    material.onBeforeCompile = (sh, r) => {
      base?.call(material, sh, r); sh.uniforms.uTime = FX.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 aP, aV, aR, aC, aK; attribute float aPart; uniform float uTime; ${GLSL_ARC}
        vec3 turn(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1. - c); }`)
        .replace('#include <beginnormal_vertex>', `
        float ct = uTime - aP.w, cu = ct / aV.w, cst; vec3 cAt = arcPos(aP.xyz, aV.xyz, max(ct, 0.), aK.y, aK.x + aC.w * ${lift.toFixed(4)}, aK.z, cst);
        float tl = max(1e-3, (aV.y + sqrt(aV.y * aV.y + 2. * aK.y * max(aP.y - aK.x, 0.))) / aK.y), ang = aR.w * (min(ct, tl) + .45 * (1. - exp(-max(ct - tl, 0.) * 2.2))) + aK.w * 6.28;
        float sc = aC.w * step(0., ct) * step(abs(aPart - floor(aK.w * 97.)), .5) * (1. - smoothstep(1. - ${shrink.toFixed(3)}, 1., cu)) * step(cu, 1.); vec3 ax = normalize(aR.xyz + 1e-4);
        vec3 objectNormal = turn(normal, ax, ang);`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = turn(position, ax, ang) * sc + cAt;');
      sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb *= aC.rgb;');
    };
    material.customProgramCacheKey = () => 'fxchunk' + shrink; this.mesh = new THREE.Mesh(geo, material); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.receiveShadow = true; this.mesh.matrixAutoUpdate = false; this.n = parts.length;
  }
  // part = index into parts, scale multiplies its size
  add(now, x, y, z, vx, vy, vz, life, part, scale, r, g, b, spin, floor, grav = 16, bounce = .34) {
    const A = this.ring.a, o = this.ring.next(now + life), k = Math.random;
    A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = now; A[o + 4] = vx; A[o + 5] = vy; A[o + 6] = vz; A[o + 7] = life; A[o + 8] = k() - .5; A[o + 9] = k() - .5; A[o + 10] = k() - .5; A[o + 11] = spin;
    A[o + 12] = r; A[o + 13] = g; A[o + 14] = b; A[o + 15] = scale; A[o + 16] = floor; A[o + 17] = grav; A[o + 18] = bounce; A[o + 19] = (part + .1 + k() * .8) / 97;
  }
}

// ---------------------------------------------------------------- Lines
const LINE_VERT = /* glsl */`
  attribute vec4 aP, aV, aC, aK; uniform float uTime, uPix, uFogD; uniform vec2 uRes; varying vec2 vQ; varying vec3 vCol; varying vec4 vI; varying float vZ, vA, vFog, vLen, vW;
  void main() { // aP.xyz start, aP.w birth, aV.xyz end, aV.w life, aC.w half width, aK = mode, speed, streak length, seed
    float t = uTime - aP.w, mode = aK.x, u = t / aV.w; if (t < 0. || u >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
    vec3 a = aP.xyz, b = aV.xyz, d = b - a; float L = max(length(d), 1e-4), w = aC.w; d /= L;
    if (mode < .5) { float h = t * aK.y, q = clamp(h - aK.z * min(1., .35 + h * .02), 0., L); b = a + d * min(h, L); a = a + d * q; if (h - aK.z > L) { gl_Position = vec4(2., 2., 2., 1.); return; } }
    if (mode > 1.5 && mode < 2.5) { w *= 1. + 2.6 * sqrt(u); a.y += u * .12; b.y += u * .12; }
    vec3 eye = cameraPosition, p = position.x < 0. ? a : b; vec3 side = cross(b - a, eye - p); float sl = length(side);
    vec3 fw = normalize(eye - p), sd = sl > 1e-5 * (length(b - a) + 1e-3) ? side / sl : normalize(cross(fw, vec3(0., 1., .01))), al = length(b - a) > 1e-4 ? normalize(b - a) : cross(sd, fw);
    float z = max(-(viewMatrix * vec4(p, 1.)).z, .02), mn = uPix * z * .75; if (mode > 4.5 && mode < 5.5) w = max(w, uPix * z * 14. * aK.y); /* a lens flash keeps its size on screen */ vA = 1.; if (mode < .5 || mode > 5.5) w = min(w, uPix * uRes.y * .00105 * z); /* rounds stay a hair wide on screen however close they pass */ if (mode > 6.5) mn *= .7; if (w < mn) { vA = max(w / mn, .3); w = mn; } vLen = length(b - a); vW = w;
    vec3 ext = al - fw * dot(al, fw); float el = length(ext); p += sd * position.y * w; if (mode < 1.5 || mode > 2.5) p += (el > .3 ? al : normalize(cross(sd, fw)) * sign(dot(cross(sd, fw), al) + 1e-4)) * position.x * w;
    vec4 mv = viewMatrix * vec4(p, 1.); vZ = -mv.z; gl_Position = projectionMatrix * mv; vQ = position.xy; vCol = aC.rgb; vI = vec4(mode, u, aK.w, t); float fd = vZ * uFogD; vFog = 1. - exp(-fd * fd);
  }`;
const LINE_FRAG = /* glsl */`
  precision highp float; precision highp sampler3D; ${GLSL_DEPTH} uniform vec3 uFog, uSunCol, uAmb; uniform sampler3D n3; uniform float uTime;
  varying vec2 vQ; varying vec3 vCol; varying vec4 vI; varying float vZ, vA, vFog, vLen, vW;
  void main() {
    if (sceneZ() < vZ - .05) discard; float m = vI.x, u = vI.y, x = vQ.x * .5 + .5, near = smoothstep(.35, 2.5, vZ);
    // distance to the segment inside the quad, in half widths, so ends are round
    float hl = vLen * .5 / vW, dx = max(abs(vQ.x) * (hl + 1.) - hl, 0.), r = length(vec2(dx, vQ.y));
    if (m < .5 || (m > 5.5 && m < 6.5)) { // a round in flight: burning base, short fading tail. Lights up a few metres out, so nothing streaks across the eye
      gl_FragColor = vec4(vCol * exp(-vQ.y * vQ.y * 3.2) * pow(x, 1.7) * smoothstep(1., .93, x) * vA * (m < .5 ? smoothstep(2.5, 10., vZ) : smoothstep(.8, 4.5, vZ)) * (1. - vFog * .85), 0.); return; }
    if (m > 6.5) { float n = texture(n3, vec3(x * vLen * .9 + vI.z * 7., uTime * .11, vI.z)).g; gl_FragColor = vec4(vCol * exp(-vQ.y * vQ.y * 3.) * (.06 + 1.7 * smoothstep(.48, .85, n)) * vA * near * (1. - vFog * .7), 0.); return; } // laser: only the motes in it show
    if (m < 1.5) { float f = step(.22, fract(sin(floor(vI.w * 45.) * 12.9 + vI.z * 78.2) * 437.5)); float g = exp(-r * r * 22.) * 2.2 + exp(-r * r * 3.2) * .28 - .02; gl_FragColor = vec4(mix(vCol, vec3(max(vCol.r, max(vCol.g, vCol.b))), exp(-r * r * 40.) * .7) * max(g, 0.) * (1. - u) * mix(.25, 1., f) * vA * (1. - vFog * .7), 0.); return; }
    if (m < 2.5) { float n = texture(n3, vec3(x * vLen * .16 + vI.z, vQ.y * .22, u * .35 + vI.z)).r, a = smoothstep(1., .1, abs(vQ.y) + (n - .5) * .9) * smoothstep(.15 + u * .45, .62 + u * .3, n) * (1. - u) * (1. - u) * smoothstep(0., .10, u) * vCol.r * near; vec3 c = mix(uAmb * .75 + uSunCol * .22, uFog, vFog); gl_FragColor = vec4(c * a, a); return; }
    if (m < 3.5) { float g = exp(-r * r * 14.) * 1.8 + exp(-r * r * 2.8) * .42 - .025; gl_FragColor = vec4(mix(vCol, vec3(max(vCol.r, max(vCol.g, vCol.b))), exp(-r * r * 24.) * .22) * max(g, 0.) * (.25 + .75 * x) * pow(1. - u, 1.6) * vA * (1. - vFog * .7), 0.); return; } // glowing body
    if (m > 4.5) { vec2 q = abs(vQ); float g = exp(-r * r * 160.) * 1.6 + exp(-r * r * 14.) * .07 + exp(-q.y * 4.2) * exp(-q.x * q.x * 1500.) * .55 + exp(-q.x * 9.) * exp(-q.y * q.y * 1800.) * .30; /* long ray lies flat, like a coated lens */ g *= smoothstep(1., .7, max(q.x, q.y)); gl_FragColor = vec4(mix(vCol, vec3(max(vCol.r, max(vCol.g, vCol.b))), exp(-r * r * 90.) * .8) * g, 0.); return; }
    // vertical light column: soft, rising bands
    float n = texture(n3, vec3(vQ.y * .2 + vI.z, x * vLen * .05 - uTime * .22, vI.z)).b, k = pow(max(1. - vQ.y * vQ.y, 0.), 2.2); gl_FragColor = vec4(vCol * k * (1. - x) * (1. - x) * (.5 + n) * smoothstep(0., .06, u) * smoothstep(1., .85, u) * (1. - vFog * .7), 0.);
  }`;
export class Lines {
  constructor(cap, order = 26) { const geo = quadGeo(); this.ring = new Ring(cap, ['aP', 'aV', 'aC', 'aK'], geo); this.mesh = meshOf(geo, premul({ uniforms: FX, vertexShader: LINE_VERT, fragmentShader: LINE_FRAG, side: THREE.DoubleSide }), order); }
  // mode 0 travelling tracer, 1 flickering bolt, 2 smoky contrail, 3 glowing body, 4 light column, 5 lens glint (speed = strength), 6 round in flight, 7 laser motes
  add(now, ax, ay, az, bx, by, bz, life, r, g, b, w, mode, speed = 0, len = 0) {
    const A = this.ring.a, o = this.ring.next(now + life);
    A[o] = ax; A[o + 1] = ay; A[o + 2] = az; A[o + 3] = now; A[o + 4] = bx; A[o + 5] = by; A[o + 6] = bz; A[o + 7] = life; A[o + 8] = r; A[o + 9] = g; A[o + 10] = b; A[o + 11] = w; A[o + 12] = mode; A[o + 13] = speed; A[o + 14] = len; A[o + 15] = Math.random();
  }
  // Rewritten every frame: begin(), add with life .1, end()
  begin() { this.ring.i = 0; this.ring.lo = 1e9; this.ring.hi = -1; }
  end(now) { const r = this.ring, n = r.hi + 1; this.mesh.visible = n > 0 || this.mesh.userData.warm === true; if (n > 0) { r.buf.addUpdateRange(0, n * r.st); r.buf.needsUpdate = true; r.geo.instanceCount = n; } r.lo = 1e9; r.hi = -1; }
}

// ---------------------------------------------------------------- Flash: star (facing you), tongue (along the barrel), core (round blast light)
export class Flash {
  constructor(cap = 160, inHand = false) {
    const geo = quadGeo(); this.ring = new Ring(cap, ['aP', 'aV', 'aC', 'aK'], geo); const uniforms = inHand ? { ...FX, uHasDepth: { value: 0 }, uFogD: { value: 0 } } : FX;
    this.mesh = meshOf(geo, premul({
      uniforms, side: THREE.DoubleSide, vertexShader: /* glsl */`
        attribute vec4 aP, aV, aC, aK; uniform float uTime, uFogD; varying vec2 vQ; varying vec3 vCol; varying vec4 vI; varying float vZ, vFog;
        void main() { // aV.xyz direction, aV.w life, aC.w size, aK = kind, roll, seed, length
          float t = uTime - aP.w, u = t / aV.w; if (t < 0. || u >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
          vec4 mv = viewMatrix * vec4(aP.xyz, 1.); float s = aC.w * (.72 + .5 * sqrt(u)), c = cos(aK.y), n = sin(aK.y); vQ = position.xy;
          if (aK.x > .5 && aK.x < 1.5) { // tongue: hinge on the barrel axis, turned to face the eye
            vec3 d = normalize((viewMatrix * vec4(aV.xyz, 0.)).xyz), e = normalize(-mv.xyz), sd = cross(d, e); float sl = length(sd); sd = sl > .02 ? sd / sl : vec3(1., 0., 0.);
            mv.xyz += d * (position.x * .5 + .46) * aK.w * (.8 + .4 * u) + sd * position.y * s; }
          else mv.xy += vec2(vQ.x * c - vQ.y * n, vQ.x * n + vQ.y * c) * s;
          vZ = -mv.z; gl_Position = projectionMatrix * mv; vCol = aC.rgb; vI = vec4(aK.x, u, aK.z, aK.w / max(aC.w, .001)); float fd = vZ * uFogD; vFog = 1. - exp(-fd * fd);
        }`,
      fragmentShader: /* glsl */`
        precision highp float; precision highp sampler3D; ${GLSL_DEPTH} uniform sampler3D n3; varying vec2 vQ; varying vec3 vCol; varying vec4 vI; varying float vZ, vFog;
        float h(float p) { return fract(sin(p * 91.7 + 1.3) * 4375.85); }
        void main() {
          float z = sceneZ(); if (z < vZ - .4) discard; float r = length(vQ), u = vI.y, s = vI.z, g = 0., hot = 0.; vec4 n = texture(n3, vec3(vQ * .45 + s * 13., s + u * .12));
          if (vI.x < .5) { // petals of gas: a few long spikes of uneven length and a ragged heart
            float a = atan(vQ.y, vQ.x) / 6.28318 + .5, N = vI.w > 1.5 ? 4. : 5. + floor(h(s) * 3.), f = 0.; for (int k = 0; k < 2; k++) { float m = k == 0 ? N : N * 2. + 3., q = a * m + h(s + float(k)) , i = mod(floor(q), m), w = abs(fract(q) - .5) * 2.; float len = (k == 0 ? .55 : .28) + .42 * h(i * 3.7 + s * 17. + float(k) * 5.); float e = texture(n3, vec3(vQ * .9 + s * 5., s * 3. + u * .4)).r; f = max(f, (1. - smoothstep(.05, .62 - .34 * r / len, w + (e - .5) * .55)) * smoothstep(len, len * .05, r + (e - .5) * .42)); }
            hot = smoothstep(.34, .0, r + (n.g - .5) * .24); g = f * (.35 + 1.0 * n.g) + hot;
          } else if (vI.x < 1.5) { // tongue: narrow root, bulges, tears apart toward the tip
            float x = vQ.x * .5 + .5, w = (.16 + .62 * sin(pow(x, .62) * 3.1416)) * (.75 + .5 * h(s + 3.)), y = abs(vQ.y + (n.b - .5) * .35 * x) / w; float e = texture(n3, vec3(x * .8 - s * 3., vQ.y * .35 + s, s * 5.)).r;
            g = smoothstep(1., .1, y) * smoothstep(1., .55, x + (e - .5) * .75) * smoothstep(.0, .05, x); g *= .35 + 1.1 * smoothstep(.35, .7, e); hot = smoothstep(.55, .0, y) * smoothstep(.55, .0, x); g += hot * .8;
          } else { float q = r + (n.r - .5) * .35; hot = smoothstep(.55, .05, q); g = hot + exp(-r * r * 5.) * .45 * (1. - r); }
          float fade = (1. - u * u) * (1. - u * .35) * smoothstep(1., .86, max(abs(vQ.x), abs(vQ.y))); vec3 c = mix(vCol, vec3(1., .86, .62) * max(vCol.r, max(vCol.g, vCol.b)), clamp(hot, 0., 1.) * .75); if (vI.x < .5) c *= mix(vec3(1.), vec3(1., .50, .22), smoothstep(.15, .8, r));
          gl_FragColor = vec4(c * g * fade * clamp((z - vZ) * 3. + 1., 0., 1.) * (1. - vFog * .8), clamp(g * .5 * fade, 0., .5));
        }` }), 28);
    if (inHand) this.mesh.material.depthTest = true;
  }
  add(now, x, y, z, dx, dy, dz, life, r, g, b, size, kind, len = 1, roll = Math.random() * 6.283) {
    const A = this.ring.a, o = this.ring.next(now + life);
    A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = now; A[o + 4] = dx; A[o + 5] = dy; A[o + 6] = dz; A[o + 7] = life; A[o + 8] = r; A[o + 9] = g; A[o + 10] = b; A[o + 11] = size; A[o + 12] = kind; A[o + 13] = roll; A[o + 14] = Math.random(); A[o + 15] = len;
  }
}
