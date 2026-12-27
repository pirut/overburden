// Procedural textures for the effects: a tiling 3D noise volume, a lit smoke atlas and a decal atlas.
// The atlases are ray-marched / painted once on the GPU at boot.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// r = billows (perlin carved by worley), g = fine worley cells, b = smooth low noise, a = fine value noise. Tiles in all axes.
export function noise3D(N = 40) {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, d = new Uint8Array(N * N * N * 4), sm = t => t * t * (3 - 2 * t);
  const value = f => { const g = new Float32Array(f * f * f).map(rnd); return (x, y, z) => { x *= f / N; y *= f / N; z *= f / N; const X = x | 0, Y = y | 0, Z = z | 0, u = sm(x - X), v = sm(y - Y), w = sm(z - Z), a = (i, j, k) => g[((Z + k) % f) * f * f + ((Y + j) % f) * f + (X + i) % f], l = (p, q, t) => p + (q - p) * t; return l(l(l(a(0, 0, 0), a(1, 0, 0), u), l(a(0, 1, 0), a(1, 1, 0), u), v), l(l(a(0, 0, 1), a(1, 0, 1), u), l(a(0, 1, 1), a(1, 1, 1), u), v), w); }; };
  const worley = f => { const p = new Float32Array(f * f * f * 3).map(rnd); return (x, y, z) => { x *= f / N; y *= f / N; z *= f / N; const X = x | 0, Y = y | 0, Z = z | 0; let m = 9; for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const o = (((Z + k + f) % f) * f * f + ((Y + j + f) % f) * f + (X + i + f) % f) * 3, a = X + i + p[o] - x, b = Y + j + p[o + 1] - y, c = Z + k + p[o + 2] - z, q = a * a + b * b + c * c; if (q < m) m = q; } return 1 - Math.min(1, Math.sqrt(m)); }; };
  const v3 = value(3), v6 = value(6), v12 = value(12), v20 = value(20), w4 = worley(4), w8 = worley(8), w14 = worley(14); let i = 0;
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = v3(x, y, z), b = v6(x, y, z), c = v12(x, y, z), p = w4(x, y, z), q = w8(x, y, z), r = w14(x, y, z);
    d[i++] = 255 * Math.min(1, Math.max(0, (a * .25 + b * .2) + p * .4 + q * .22 + r * .1 - .1)); d[i++] = 255 * (q * .55 + r * .45); d[i++] = 255 * (a * .55 + b * .3 + c * .15); d[i++] = 255 * (c * .5 + v20(x, y, z) * .5);
  }
  const t = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

/* Smoke atlas, 4×4 cells, two targets:
     0: light arriving from +x, +y, -x, and coverage     1: light from -y, from the viewer, from behind, and core heat
   Rows 0-1 dense billows, row 2 thin dust, row 3 thrown grit. Any sun direction can then be mixed at draw time. */
export function smokeAtlas(R, noise, soft) {
  const size = soft ? 512 : 1024, rt = new THREE.WebGLRenderTarget(size, size, { count: 2, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: VERT.replace('varying', 'out'), uniforms: { n3: { value: noise } }, defines: { STEPS: soft ? 14 : 22, LS: soft ? 2 : 3 },
    fragmentShader: /* glsl */`
      precision highp float; precision highp sampler3D; in vec2 vUv; uniform sampler3D n3; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
      vec3 off; float kind;
      float dens(vec3 p) {
        float r = length(p); if (r > .98) return 0.;
        vec4 n = texture(n3, p * .42 + off);
        if (kind < 1.5) return smoothstep(.0, .22, .90 - r + (n.r - .52) * 1.10) * smoothstep(.98, .88, r);
        if (kind < 2.5) { vec4 b = texture(n3, p * vec3(.24, .34, .24) + off * 1.7); return smoothstep(.0, .55, .84 - r + (b.b - .5) * .7 + (n.r - .5) * .85) * .5 * smoothstep(.98, .75, r); }
        return 0.;
      }
      float shade(vec3 p, vec3 d) { float s = 0.; for (int i = 0; i < LS; i++) s += dens(p + d * (float(i) + .6) * (.62 / float(LS))); return exp(-s * (4.4 / float(LS))); }
      float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      void main() {
        vec2 c = floor(vUv * 4.), q = fract(vUv * 4.) * 2. - 1.; q *= 1.04; kind = c.y; off = vec3(c.x * .371 + c.y * .13, c.y * .283 + c.x * .07, c.x * .19 + c.y * .53);
        if (kind > 2.5) { // grit: specks thrown outward from the lower middle
          float a = 0., l = 0.; vec2 o = vec2(0., -.55);
          for (int i = 0; i < 110; i++) { vec2 s = vec2(float(i) + c.x * 61., c.x * 7. + 3.); float an = 1.5708 + (h(s) - .5) * 2.3, r = .08 + 1.35 * pow(h(s + 1.7), .8); vec2 p = o + vec2(cos(an), sin(an)) * r, d = q - p, dir = normalize(p - o); float z = (.007 + .022 * h(s + 5.1) * h(s + 8.3)), k = length(vec2(dot(d, dir) * .45, dot(d, vec2(-dir.y, dir.x)))); float m = smoothstep(z, z * .45, k); a = max(a, m); l = mix(l, .35 + .65 * h(s + 9.), m); }
          float haze = smoothstep(.95, 0., length((q - vec2(0., -.2)) * vec2(1.3, .8))) * .55 * texture(n3, vec3(q * .5, off.x)).r; a = max(a, haze) * smoothstep(1., .9, max(abs(q.x), abs(q.y)));
          o0 = vec4(vec3(max(l, .55)), a); o1 = vec4(.4, max(l, .5), .5, l); return;
        }
        float r2 = dot(q, q); if (r2 > .97) { o0 = vec4(.6, .6, .6, 0.); o1 = vec4(.4, .6, .5, 0.); return; }
        float zz = sqrt(.97 - r2), st = 2. * zz / float(STEPS), T = 1., w = 0., heat = 0., sumA = 0.; vec3 A = vec3(0.), B = vec3(0.);
        for (int i = 0; i < STEPS; i++) {
          vec3 p = vec3(q, zz - (float(i) + .5) * st); float d = dens(p); if (d < .01) continue;
          float a = 1. - exp(-d * st * 7.5), k = T * a; sumA += a * .5;
          A += k * vec3(shade(p, vec3(1., 0., 0.)), shade(p, vec3(0., 1., 0.)), shade(p, vec3(-1., 0., 0.))); B.x += k * shade(p, vec3(0., -1., 0.)); B.y += k * T;
          heat += k * clamp(1.15 - length(p) * .95 + (texture(n3, p * .8 + off).g - .45) * .9, 0., 1.); w += k; T *= 1. - a; if (T < .02) break;
        }
        float al = 1. - T; B.z = min(w, sumA) * T; w = max(w, 1e-3);
        o0 = vec4(A / w, al); o1 = vec4(B.x / w, B.y / w * 1.15, clamp(B.z / w * 2.2, 0., 1.), heat / w);
      }` });
  bake(R, m, rt); return rt.textures;
}

/* Decal atlas, 4×2 cells, multiplied over the ground at 2× (0.5 = unchanged).
   0 rock pock, 1 bullet hole in metal, 2 snow pock, 3 scorch, 4-5 oil, 6 cracks, 7 burnt metal */
export function decalAtlas(R, noise, soft) {
  const w = soft ? 1024 : 2048, rt = new THREE.WebGLRenderTarget(w, w / 2, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: VERT.replace('varying', 'out'), uniforms: { n3: { value: noise } },
    fragmentShader: /* glsl */`
      precision highp float; precision highp sampler3D; in vec2 vUv; uniform sampler3D n3; out vec4 o;
      float h(float p) { return fract(sin(p * 127.1) * 43758.5453); }
      vec4 N(vec2 p, float z) { return texture(n3, vec3(p, z)); }
      float fan(float a, float n, float s) { float x = a / 6.28318 * n, i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(h(mod(i, n) + s), h(mod(i + 1., n) + s), f); }
      void main() {
        vec2 g = vUv * vec2(4., 2.), c = floor(g), p = fract(g) * 2. - 1.; float id = c.x + c.y * 4., r = length(p), a = atan(p.y, p.x) + 3.14159, z = id * .137, edge = smoothstep(1., .82, max(abs(p.x), abs(p.y)));
        vec4 n = N(p * .5, z), f = N(p * 1.7, z + .3); vec3 col = vec3(1.); float al = 0.;
        if (id < .5) { // chipped stone: dark pit, pale broken rim, powder
          float R = .20 + .13 * fan(a, 9., 1.) + .05 * (f.r - .5), pit = smoothstep(R, R * .55, r), rim = smoothstep(R * 1.9, R, r) * (1. - pit);
          col = mix(vec3(1.), vec3(1.55, 1.5, 1.45), rim * (.5 + .5 * f.g)); col = mix(col, vec3(.22, .22, .24), pit); al = max(pit, rim * .85); float pw = smoothstep(.95, .25, r + (n.b - .5) * .8) * .35; col = mix(col, vec3(1.25), pw * (1. - al)); al = max(al, pw);
        } else if (id < 1.5) { // punched plate: black hole, bright torn lip, heat ring
          float R = .13 + .02 * fan(a, 7., 5.), hole = smoothstep(R, R * .8, r), lip = smoothstep(R * 1.75, R * 1.25, r) * (1. - hole) * (.55 + .45 * fan(a, 13., 2.)), heat = smoothstep(.62, .2, r + (n.b - .5) * .25);
          col = mix(vec3(1.), vec3(.42, .38, .36), heat * .75); col = mix(col, vec3(1.9, 1.85, 1.8), lip); col = mix(col, vec3(.03), hole); al = max(max(hole, lip), heat * .8);
        } else if (id < 2.5) { // snow pock: blue-grey shadow, thrown rays
          float R = .24 + .10 * fan(a, 8., 3.), pit = smoothstep(R, R * .3, r), rays = smoothstep(.95, .2, r) * smoothstep(.52, .8, fan(a, 22., 8.)); col = mix(vec3(1.), vec3(.40, .45, .52), pit); col = mix(col, vec3(.72, .75, .80), rays * .6 * (1. - pit)); al = max(pit, rays * .6);
        } else if (id < 3.5) { // scorch: soot heart, streaked rays, ash speckle
          float ray = fan(a, 34., 4.) * .6 + fan(a, 11., 9.) * .4, R = .52 + .55 * ray * ray + (n.r - .5) * .3, s = smoothstep(R, R * .28, r); s *= .72 + .5 * f.g; s = clamp(s, 0., 1.);
          float ash = smoothstep(.58, .72, f.r) * smoothstep(.85, .35, r) * .35; col = mix(vec3(1.), vec3(.085, .08, .082), s); col = mix(col, vec3(.55, .54, .53), ash * s); al = clamp(s * 1.05, 0., 1.);
        } else if (id < 5.5) { // oil: one pool plus thrown drops, faint sheen at the rim
          float d = 1e3; for (int i = 0; i < 26; i++) { float k = float(i) + id * 40., an = h(k) * 6.283, q = i < 5 ? .16 * h(k + .5) : .18 + .68 * h(k + .5), s = i < 5 ? .17 + .12 * h(k + .9) : (.018 + .07 * h(k + .9)) * (1.15 - q); vec2 e = p - vec2(cos(an), sin(an)) * q, ax = vec2(cos(an), sin(an)); e = vec2(dot(e, ax) * (i < 5 ? 1. : .55), dot(e, vec2(-ax.y, ax.x))); d = min(d, length(e) - s); }
          d += (f.b - .5) * .05; float s = smoothstep(.012, -.02, d), rim = smoothstep(-.05, -.012, d) * s; col = mix(vec3(1.), vec3(.055, .05, .055), s); col += vec3(.10, .13, .17) * rim * s; al = s * .96;
        } else if (id < 6.5) { // cracked ground
          vec2 q = p * 2.6 + 4., qi = floor(q), qf = fract(q), mr = vec2(0.), mg = vec2(0.); float md = 9., k = 9.; // voronoi borders
          for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 e = vec2(x, y), v = e + vec2(h(dot(qi + e, vec2(1., 57.))), h(dot(qi + e, vec2(113., 7.)))) - qf; float d = dot(v, v); if (d < md) { md = d; mr = v; mg = e; } }
          for (int y = -2; y < 3; y++) for (int x = -2; x < 3; x++) { vec2 e = mg + vec2(x, y), v = e + vec2(h(dot(qi + e, vec2(1., 57.))), h(dot(qi + e, vec2(113., 7.)))) - qf; if (dot(mr - v, mr - v) > 1e-4) k = min(k, dot(.5 * (mr + v), normalize(v - mr))); }
          k += (f.r - .5) * .05 + smoothstep(.25, .92, r + (n.b - .5) * .5) * .22;
          float s = smoothstep(.075, .015, k), dust = smoothstep(.7, .0, r) * .35; col = mix(vec3(1.), vec3(.6), dust); col = mix(col, vec3(.08), s); al = max(s, dust);
        } else { // burnt plate
          float s = smoothstep(.95, .1, r + (n.r - .5) * .7); col = mix(vec3(1.), vec3(.10, .09, .09), s * (.7 + .4 * f.g)); al = s;
        }
        al *= edge; o = vec4(mix(vec3(1.), col, al) * .5, al);
      }` });
  bake(R, m, rt); return rt.texture;
}

const again = []; // a lost graphics context takes everything that was painted on the card with it: paint it once more
export const rebake = () => { for (const f of again) f(); };
function bake(R, m, rt) { again.push(() => draw(R, m, rt)); draw(R, m, rt); }
function draw(R, m, rt) {
  const q = new FullScreenQuad(m), old = R.getRenderTarget(), auto = R.autoClear; R.autoClear = false; R.setRenderTarget(rt); q.render(R); R.setRenderTarget(old); R.autoClear = auto; m.dispose(); q.dispose();
}
export function isSoftwareGL(R) { try { const g = R.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return /swiftshader|llvmpipe|software/i.test(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)); } catch { return false; } }
