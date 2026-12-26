// Marks on the world. Both systems project a box onto whatever the depth buffer holds, so they wrap over uneven rock,
// belts and walls, never z-fight, and vanish by themselves when the thing they were on is gone.
//   Decals   holes, scorch, oil: multiplied over the lit scene (2× blend, so they can brighten a chipped rim too)
//   Ground   light on the ground: telegraph rings, blast rings, embers, pings
import * as THREE from 'three';
import { FX, GLSL_DEPTH, Ring, premul } from './particles.js';

const boxGeo = () => { const b = new THREE.BoxGeometry(2, 2, 2), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', b.attributes.position); g.setIndex(b.index); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); return g; };
const VERT = /* glsl */`
  attribute vec4 aP, aX, aN, aK, aC; uniform float uTime, uFogD; flat varying vec3 vC, vX, vN, vZt; flat varying vec4 vK, vCol; flat varying vec3 vT; varying vec3 vRay; varying float vZ;
  void main() { // aP centre+birth, aX tangent+life, aN normal+half size, aK cell|kind, strength, half depth, seed, aC colour+parameter
    float t = uTime - aP.w, u = t / aX.w; if (t < 0. || u >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
    vC = aP.xyz; vN = aN.xyz; vX = aX.xyz; vZt = cross(vX, vN); vK = aK; vCol = aC; vT = vec3(u, aN.w, t);
    vec3 w = vC + (vX * position.x + vZt * position.z) * aN.w + vN * position.y * aK.z; vRay = w - cameraPosition; vec4 mv = viewMatrix * vec4(w, 1.); vZ = -mv.z; gl_Position = projectionMatrix * mv; gl_Position.z = 0.; // depth is tested by hand
  }`;
const HEAD = /* glsl */`
  precision highp float; precision highp sampler3D; ${GLSL_DEPTH} uniform float uTime, uPix, uFogD; uniform vec3 uFog; flat varying vec3 vC, vX, vN, vZt; flat varying vec4 vK, vCol; flat varying vec3 vT; varying vec3 vRay; varying float vZ;
  vec3 local(out float z) { z = sceneZ(); vec3 q = cameraPosition + vRay * (z / vZ) - vC; vec3 l = vec3(dot(q, vX) / vT.y, dot(q, vN) / vK.z, dot(q, vZt) / vT.y); if (max(max(abs(l.x), abs(l.y)), abs(l.z)) > 1.) discard; return l; }`;

export class Decals {
  constructor(atlas, cap = 220) {
    const geo = boxGeo(); this.ring = new Ring(cap, ['aP', 'aX', 'aN', 'aK', 'aC'], geo);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...FX, tAtlas: { value: atlas } }, vertexShader: VERT, side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      fragmentShader: `${HEAD} uniform sampler2D tAtlas;
        void main() {
          float z; vec3 l = local(z); vec2 cell = vec2(mod(vK.x, 4.), floor(vK.x / 4.)), cs = vec2(textureSize(tAtlas, 0)) * vec2(.25, .5);
          float lod = clamp(log2(cs.x * .5 * z * uPix / vT.y), 0., 5.); vec2 m = .5 / cs * exp2(lod); vec2 uv = (cell + clamp(l.xz * .5 + .5, m, 1. - m)) * vec2(.25, .5);
          vec4 at = textureLod(tAtlas, uv, lod); vec3 c = at.rgb; float f = z * uFogD, k = vK.y * smoothstep(1., .8, vT.x) * smoothstep(1., .55, abs(l.y)) * exp(-f * f);
          gl_FragColor = vec4(mix(vec3(.5), c * mix(vec3(1.), vCol.rgb, vCol.a * at.a), k), 1.);
        }` });
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.visible = false; this.mesh.matrixAutoUpdate = false;
  }
  // tint = [r,g,b] multiplies the mark, for ground that is not snow or grey rock
  add(now, p, n, half, cell, life, strength = 1, depth = .35, tint = null) { put(this.ring, now, p, n, half, cell, life, strength, depth, tint ? tint[0] : 1, tint ? tint[1] : 1, tint ? tint[2] : 1, tint ? 1 : 0); }
}

export class Ground {
  constructor(cap = 64) {
    const geo = boxGeo(); this.ring = new Ring(cap, ['aP', 'aX', 'aN', 'aK', 'aC'], geo);
    const mat = premul({ uniforms: FX, vertexShader: VERT, side: THREE.BackSide, depthTest: false, fragmentShader: `${HEAD} uniform sampler3D n3;
        float band(float d, float w, float aa) { return 1. - smoothstep(w, w + aa, abs(d)); }
        void main() {
          float z; vec3 l = local(z); vec2 p = l.xz * vT.y; float r = length(p), a = atan(p.y, p.x), u = vT.x, t = vT.z, aa = max(z * uPix * 1.6, .015), R = vCol.a, g = 0., k = vK.x; vec3 c = vCol.rgb;
          if (k > 4.5) { // something is about to land here: its shadow gathers, and the ground is scuffed in a broken circle as wide as the blast
            float n = texture(n3, vec3(p * .31, vK.w)).r, f = texture(n3, vec3(p * 1.15, vK.w + .4)).g, fg = exp(-pow(z * uFogD, 2.)), sr = mix(.20, 1.05, u * u), sh = vK.y * smoothstep(sr * 1.5, sr * .2, r) * (.16 + .62 * u * u);
            float b = smoothstep(.42 + aa, .05, abs(r - R * (1. + (n - .5) * .16))) * smoothstep(.40, .72, f * .55 + n * .55) * smoothstep(0., .12, u) * smoothstep(1., .96, u); b = max(b, smoothstep(R, R * .3, r) * smoothstep(.55, .8, f) * .22 * u) * .60;
            float al = (1. - (1. - sh) * (1. - b)) * fg * smoothstep(1., .5, abs(l.y)); if (al < .004) discard; gl_FragColor = vec4(c * b * (1. - sh) * fg, al); return;
          }
          if (k < .5) { // telegraph: a rim that closes in, dashes that turn, a floor that fills
            float s = a * R, d = floor(6.2832 * R / 1.6), dash = smoothstep(.62, .58, abs(fract((a / 6.2832 + t * .035) * d) - .5) * 2.);
            g = band(r - R, .05, aa) * 1.5 + band(r - R * .94, .035, aa) * dash * .9 + band(r - R * mix(1., .04, pow(u, 1.5)), .03, aa) * .8 * step(r, R);
            g += step(r, R) * (.05 + .10 * smoothstep(R * .55, R, r)) * (.7 + .3 * sin(t * 11.)); g += band(p.x, .04, aa) * step(abs(p.y), .5) + band(p.y, .04, aa) * step(abs(p.x), .5); g *= smoothstep(0., .05, u) * smoothstep(1., .93, u);
          } else if (k < 1.5) { // blast ring: thin bright front with a ragged glow behind it
            float f = R * (1. - pow(1. - u, 2.4)), n = texture(n3, vec3(p * .16, vK.w)).r, w = .22 + R * .09 * (1. - u); float q = (r - f) + (n - .5) * w * 3.2; g = (exp(-q * q / (w * w * .25)) + smoothstep(-R * .5, 0., q) * step(q, 0.) * .25) * pow(1. - u, 1.7) * 1.7 * smoothstep(.25, .6, n + .15);
          } else if (k < 2.5) { // embers cooling in a scorch
            float n = texture(n3, vec3(p * .55 / max(R, .3), vK.w)).g, h = smoothstep(R, R * .15, r) * (1. - u); g = pow(max(n * 1.5 - (1. - h) * 1.1, 0.), 2.) * 3.2 * (.8 + .2 * sin(t * 9. + n * 20.)); c *= mix(vec3(1., .35, .12), vec3(1.), h * h);
          } else if (k > 3.5) { // shield plate lighting up: hexes that ripple out from the hit
            vec2 h = p * 5., q1 = mod(h, vec2(1., 1.732)) - vec2(.5, .866), q2 = mod(h - vec2(.5, .866), vec2(1., 1.732)) - vec2(.5, .866), q = dot(q1, q1) < dot(q2, q2) ? q1 : q2; q = abs(q); float e = max(dot(q, vec2(.5, .866)), q.x), f = R * (.25 + 1.1 * sqrt(u));
            g = (smoothstep(.40, .49, e) * 1.1 + .16) * exp(-pow((r - f * .6) / (R * .34), 2.)) * (1. - u) + exp(-r * r * 30.) * (1. - u) * 1.2;
          } else { // ping: three chevrons around a dot, one ripple a second
            float s = abs(mod(a + 3.14159 / 3. + t * .6, 6.28318 / 3.) - 3.14159 / 3.) * r; g = (band(r - R * .55, .055, aa) * step(.45, s / max(r, .01) + .12) + smoothstep(.10 + aa, .10, r)) * 1.4; float q = fract(t); g += band(r - R * q, .03, aa) * (1. - q) * .9; g *= smoothstep(0., .04, u) * smoothstep(1., .9, u);
          }
          float f = z * uFogD; g *= smoothstep(1., .5, abs(l.y)) * exp(-f * f * .6); if (g < .002) discard; gl_FragColor = vec4(c * g * vK.y, 0.);
        }` });
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.visible = false; this.mesh.matrixAutoUpdate = false;
  }
  // kind 0 telegraph, 1 blast ring, 2 embers, 3 ping, 4 shield hexes, 5 incoming (strength = how much of a shadow, colour = scuffed ground). radius in metres.
  add(now, p, n, radius, kind, life, r, g, b, strength = 1, depth = 1.5) { put(this.ring, now, p, n, radius * 1.12 + .2, kind, life, strength, depth, r, g, b, radius); }
}

function put(ring, now, p, n, half, cell, life, strength, depth, r, g, b, w) {
  const A = ring.a, o = ring.next(now + life), t = Math.random() * 6.283; let nx = 0, ny = 1, nz = 0; if (n) { nx = n.x; ny = n.y; nz = n.z; }
  // tangent: any axis off the normal, spun at random so repeats never line up
  let ax = 0, ay = 0, az = 0; if (Math.abs(ny) < .9) ay = 1; else ax = 1; const d = ax * nx + ay * ny + az * nz; ax -= nx * d; ay -= ny * d; az -= nz * d; const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
  const bx = ny * az - nz * ay, by = nz * ax - nx * az, bz = nx * ay - ny * ax, c = Math.cos(t), s = Math.sin(t);
  A[o] = p.x; A[o + 1] = p.y; A[o + 2] = p.z; A[o + 3] = now; A[o + 4] = ax * c + bx * s; A[o + 5] = ay * c + by * s; A[o + 6] = az * c + bz * s; A[o + 7] = life; A[o + 8] = nx; A[o + 9] = ny; A[o + 10] = nz; A[o + 11] = half;
  A[o + 12] = cell; A[o + 13] = strength; A[o + 14] = depth; A[o + 15] = Math.random(); A[o + 16] = r; A[o + 17] = g; A[o + 18] = b; A[o + 19] = w;
}
