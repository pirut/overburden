// What the land looks like: procedural textures, the ground, rock, ore and water shaders, and the meshes that stream
// around the camera. Fine tiles (120 m, 1.875 m grid) reach out about 330 m; a coarse mesh carries the land on into the
// fog and hides itself wherever a fine tile is ready, so a tile that is still being built never leaves a hole.
// Meshes and materials are pooled and refilled; travelling or changing world never compiles a shader or grows memory.
import * as THREE from 'three';
import { TILE, CELL, CH, TN, AP, GN, clamp, smooth, lerp, seeded, noise2, evalGrid, profile } from './worldgen.js';
import { COL, tkey } from './tiles.js';
import { PALETTE, LOOK_SIZE } from './biomes.js';

const TAU = Math.PI * 2, { PI, sin, cos, abs, min, max, hypot, atan2, sqrt, floor, ceil, pow, round } = Math;
export const SUN_EL = .35, MOON_EL = .8;
export const SUN_DIR = new THREE.Vector3(-.24, .34, -.9), MOON_DIR = new THREE.Vector3(.52, .72, .46); // set per world by aimLights
export function aimLights(sunA) { const put = (v, a, e) => v.set(cos(a) * cos(e), sin(e), sin(a) * cos(e)); put(SUN_DIR, sunA, SUN_EL); put(MOON_DIR, sunA + 2.5, MOON_EL); }

// ---------------------------------------------------------------- textures
const TEXN = 512;
function dataTex(d, n, type = THREE.UnsignedByteType, mips = true) {
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, type); t.wrapS = t.wrapT = mips ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mips; t.anisotropy = mips ? 8 : 1; t.needsUpdate = true; return t;
}
// Adds tileable smooth noise with fx by fy cells to `out`.
function addNoise(out, n, fx, fy, amp, rnd, ridge = false) {
  const g = new Float32Array(fx * fy).map(rnd), X0 = new Uint16Array(n), X1 = new Uint16Array(n), U = new Float32Array(n);
  for (let x = 0; x < n; x++) { const p = x * fx / n, i = p | 0, f = p - i; X0[x] = i; X1[x] = (i + 1) % fx; U[x] = f * f * (3 - 2 * f); }
  for (let y = 0; y < n; y++) {
    const p = y * fy / n, i = p | 0, f = p - i, v = f * f * (3 - 2 * f), a = i * fx, b = (i + 1) % fy * fx, o = y * n;
    for (let x = 0; x < n; x++) { const c = X0[x], d = X1[x], u = U[x], p0 = g[a + c], q0 = g[b + c], s = (p0 + (g[a + d] - p0) * u) * (1 - v) + (q0 + (g[b + d] - q0) * u) * v; out[o + x] += amp * (ridge ? 1 - abs(2 * s - 1) : s); }
  }
  return out;
}
const fbm = (n, f, oct, rnd, fall = .5, ridge = false, ay = 1) => { const o = new Float32Array(n * n); let a = 1, t = 0; for (let i = 0; i < oct; i++) { addNoise(o, n, f << i, max(1, (f << i) * ay | 0), a, rnd, ridge); t += a; a *= fall; } for (let i = 0; i < o.length; i++) o[i] /= t; return o; };
// rg = normal, b = height, a = tone
function packNormal(h, tone, n, strength) {
  const d = new Uint8Array(n * n * 4), m = n - 1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, dx = (h[y * n + (x + 1 & m)] - h[y * n + (x - 1 & m)]) * strength, dy = (h[(y + 1 & m) * n + x] - h[(y - 1 & m) * n + x]) * strength, l = 1 / sqrt(dx * dx + dy * dy + 1);
    d[i * 4] = 127.5 - dx * l * 127; d[i * 4 + 1] = 127.5 - dy * l * 127; d[i * 4 + 2] = clamp(h[i]) * 255; d[i * 4 + 3] = clamp(tone[i]) * 255;
  }
  return dataTex(d, n);
}
// Crushed rock: thousands of small convex stones splatted into a height field.
function gravelTexture() {
  const n = TEXN, m = n - 1, rnd = seeded(5), h = fbm(n, 24, 3, rnd), tone = new Float32Array(n * n).fill(.35), nx = new Float32Array(8), ny = new Float32Array(8), nb = new Float32Array(8);
  for (let i = 0; i < h.length; i++) h[i] *= .16;
  const layers = [[5200, 2.5, 5], [1500, 5, 10], [330, 10, 19], [46, 18, 30]];
  for (const [count, r0, r1] of layers) for (let s = 0; s < count; s++) {
    const cx = rnd() * n, cy = rnd() * n, r = r0 + (r1 - r0) * rnd() * rnd(), k = 5 + rnd() * 3 | 0, a0 = rnd() * TAU, asp = .65 + rnd() * .35, t = rnd(), lift = .12 + r / 30 * .62, tx = (rnd() - .5) * .5, ty = (rnd() - .5) * .5, ca = cos(a0), sa = sin(a0);
    for (let i = 0; i < k; i++) { const a = (i + rnd() * .6) / k * TAU, sl = 1.2 + rnd() * 2.2; nx[i] = cos(a) * sl; ny[i] = sin(a) * sl; nb[i] = sl * (.72 + rnd() * .28); }
    const R = r * 1.25 | 0;
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const u = (x * ca + y * sa) / r, v = (-x * sa + y * ca) / (r * asp); if (u * u + v * v > 1.6) continue;
      let q = 1 + u * tx + v * ty; for (let i = 0; i < k; i++) q = min(q, nb[i] - u * nx[i] - v * ny[i]); if (q <= 0) continue;
      const j = (floor(cy + y) & m) * n + (floor(cx + x) & m), H = lift * (.35 + .65 * q); if (H > h[j]) { h[j] = H; tone[j] = t; }
    }
  }
  const fine = fbm(n, 64, 2, rnd); for (let i = 0; i < h.length; i++) { h[i] += (fine[i] - .5) * .05; tone[i] = tone[i] * .85 + fine[i] * .15; }
  return packNormal(h, tone, n, 11);
}
// Basalt: layered fracture network, broken planes and vesicles.
function rockTexture() {
  const n = TEXN, rnd = seeded(21), base = fbm(n, 4, 6, rnd, .55), rid = fbm(n, 5, 4, rnd, .5, true), wx = fbm(n, 6, 3, rnd), wy = fbm(n, 6, 3, rnd), grain = fbm(n, 60, 3, rnd, .7), h = new Float32Array(n * n), tone = new Float32Array(n * n);
  const G = 7, px = new Float32Array(G * G).map(rnd), py = new Float32Array(G * G).map(rnd), pt = new Float32Array(G * G).map(rnd), sx = new Float32Array(G * G).map(() => rnd() - .5), sy = new Float32Array(G * G).map(() => rnd() - .5);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, u = x / n * G + (wx[i] - .5) * 1.5, v = y / n * G + (wy[i] - .5) * 1.5, gx = floor(u), gy = floor(v); let f1 = 9, f2 = 9, id = 0, ox = 0, oy = 0;
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const c = ((gy + b + G * 2) % G) * G + (gx + a + G * 2) % G, dx = gx + a + px[c] - u, dy = gy + b + py[c] - v, q = dx * dx + dy * dy; if (q < f1) { f2 = f1; f1 = q; id = c; ox = dx; oy = dy; } else if (q < f2) f2 = q; }
    const e = sqrt(f2) - sqrt(f1), crack = 1 - smooth(0, .09, e), plane = (ox * sx[id] + oy * sy[id]) * .6;
    const g = grain[i] - .5, part = crack * smooth(.42, .62, wx[i]); // only some joints have opened
    h[i] = clamp(.42 + plane * .55 + (base[i] - .5) * .62 + (rid[i] - .6) * .42 + g * .16 - part * .16); tone[i] = clamp(.48 + (pt[id] - .5) * .16 + (base[i] - .5) * 1.25 + g * .55 + (rid[i] - .6) * .4 - part * .5);
  }
  for (let s = 0; s < 900; s++) { const cx = rnd() * n, cy = rnd() * n, r = 1.2 + rnd() * 3; for (let y = -4; y < 5; y++) for (let x = -4; x < 5; x++) { const q = hypot(x, y) / r; if (q < 1) { const j = (floor(cy + y) & n - 1) * n + (floor(cx + x) & n - 1); h[j] -= .06 * (1 - q * q); } } }
  return packNormal(h, tone, n, 16);
}
// Wind-packed snow: ripples across x, soft lumps, sparkle grain in alpha.
function snowTexture() {
  const n = TEXN, rnd = seeded(33), a = fbm(n, 5, 4, rnd, .5, false, 3), b = fbm(n, 12, 3, rnd, .55, true, 2), c = fbm(n, 90, 2, rnd), h = new Float32Array(n * n), tone = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) { h[i] = a[i] * .62 + pow(b[i], 2) * .26 + c[i] * .06; tone[i] = rnd(); }
  return packNormal(h, tone, n, 13);
}
// r, g = two independent soft fbms, b = ridged streaks, a = clumpy detail. Drives all macro variation and clouds.
function macroTexture() {
  const n = 256, rnd = seeded(77), L = [fbm(n, 4, 6, rnd), fbm(n, 3, 6, rnd), fbm(n, 4, 5, rnd, .55, true), fbm(n, 10, 4, rnd, .6)], d = new Uint8Array(n * n * 4);
  L.forEach((f, c) => { let lo = 1, hi = 0; for (const v of f) { lo = min(lo, v); hi = max(hi, v); } for (let i = 0; i < f.length; i++) d[i * 4 + c] = (f[i] - lo) / (hi - lo) * 255; });
  return dataTex(d, n);
}
export function makeTextures() { return { gravel: gravelTexture(), rock: rockTexture(), snow: snowTexture(), macro: macroTexture() }; }

// ---------------------------------------------------------------- shared shader pieces
export const envUniforms = { // one set of uniform objects shared by every ground, rock, ore and prop material
  uGravel: { value: null }, uRock: { value: null }, uSnowT: { value: null }, uMacro: { value: null }, uFoot: { value: null }, uMask: { value: null }, uPal: { value: PALETTE },
  uMoon: { value: 0 }, uSunW: { value: SUN_DIR.clone() }, uFlow: { value: new THREE.Vector2() }, uDrift: { value: .3 }, uCover: { value: 0 }, uLampOn: { value: .3 }, uLamps: { value: [...Array(6)].map(() => new THREE.Vector4(0, -99, 0, 0)) }, uLampC: { value: [...Array(6)].map(() => new THREE.Vector3(.8, .93, 1)) }, uSparkle: { value: 1 }, uT: { value: 0 }, uRain: { value: 0 }, uGrassFar: { value: 46 },
  uHoleA: { value: [...Array(12)].map(() => new THREE.Vector4()) }, uHoleB: { value: [...Array(12)].map(() => new THREE.Vector4()) }, // tunnels (rails.js): centre, direction; half length, half width, bottom, top
  uHereA: { value: new THREE.Vector4(.7, .8, .9, 1) }, uHereB: { value: new THREE.Vector4(0, 0, 0, 0) }, // where the player stands: cover colour + frost, dust, wetness
};
const COMMON = /* glsl */`
  varying vec3 vWP, vWN;
  uniform sampler2D uGravel, uRock, uSnowT, uMacro; uniform float uMoon, uDrift, uCover, uLampOn, uSparkle; uniform vec3 uSunW; uniform vec2 uFlow; uniform vec4 uLamps[6]; uniform vec3 uLampC[6]; uniform float uT, uRain;
  uniform vec4 uPal[7 * 20]; vec4 PL[20]; varying vec2 vShade;
  void look(int b, float w) { for (int k = 0; k < 20; k++) PL[k] += uPal[b * 20 + k] * w; }
  #define uGrA PL[0].rgb
  #define uGrB PL[1].rgb
  #define uEarth PL[2].rgb
  #define uCvA PL[3].rgb
  #define uCvB PL[4].rgb
  #define uCvD PL[5].rgb
  #define uDust PL[6].rgb
  #define uRkA PL[7].rgb
  #define uRkB PL[8].rgb
  #define uRkS PL[9].rgb
  #define uPdA PL[10].rgb
  #define uPdB PL[11].rgb
  #define uSeA PL[12].rgb
  #define uSeB PL[13].rgb
  #define uSpin PL[14].rgb
  #define uKind PL[15]
  #define uCvP PL[16]
  #define uPool PL[17]
  #define uRkP PL[18]
  #define uExt PL[19]
  uniform vec4 uHoleA[12], uHoleB[12];
  void cutOut() { for (int i = 0; i < 12; i++) { vec4 b = uHoleB[i]; if (b.x <= 0.) break; vec4 a = uHoleA[i]; vec2 d = vWP.xz - a.xy; if (abs(dot(d, a.zw)) < b.x && abs(dot(d, vec2(-a.w, a.z))) < b.y && vWP.y > b.z && vWP.y < b.w) discard; } }
  const vec2 WIND = vec2(.848, .53);
  vec2 windUv(vec2 p) { return vec2(dot(p, WIND), dot(p, vec2(-WIND.y, WIND.x))); }
  // Shadow of the land itself, baked per vertex, for everything beyond the shadow camera box.
  float pitSun(vec3 p, vec3 n) { return smoothstep(-.7, .9, p.y + n.y * .8 + uSunW.y * .9 - mix(vShade.x, vShade.y, uMoon)); }
  vec3 bump(vec3 n, float h, float k) { vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); vec3 r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1); vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(max(abs(det), 1e-9) * n - k * g); }
  // Pools of light under the site's surviving floodlights.
  vec3 lampLight(vec3 p, vec3 n) { vec3 c = vec3(0.); for (int i = 0; i < 6; i++) { vec3 l = uLamps[i].xyz - p; float d2 = dot(l, l); float a = uLamps[i].w * smoothstep(1500., 0., d2) / (1. + d2 * .012); c += uLampC[i] * (a * max(dot(n, l) / sqrt(d2), 0.)); } return c * uLampOn * 2.6; }
  float glitter(vec2 uv, vec3 n, vec3 v) { vec3 g = texture2D(uSnowT, uv).rga * 2. - 1.; vec3 h = normalize(uSunW + v); return pow(max(dot(normalize(n + g * vec3(.9, .9, .9)), h), 0.), 90.) * step(.55, g.z); }
`;
const VERT_HEAD = '#include <common>\n varying vec3 vWP, vWN; varying vec2 vShade;';
const SUN_LIGHTS = () => THREE.ShaderChunk.lights_fragment_begin.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*;/, `
      { vec3 sc = vDirectionalShadowCoord[ i ].xyz; float edge = smoothstep(.42, .5, max(abs(sc.x - .5), abs(sc.y - .5)));
        directLight.color *= receiveShadow ? mix(getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ), gSun, edge) : gSun; }`);
const patched = []; // leaving pixels out costs every bit of land a little, so the ground only starts looking for tunnels once there is one
export const openHoles = () => { for (const m of patched.splice(0)) { m.defines = { ...m.defines, CUT_HOLES: 1 }; m.needsUpdate = true; } };
function patch(mat, key, vertexBody, fragHead, fragBody, vertHead = '', load = '') {
  patched.push(mat);
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, envUniforms, mat.userData.uniforms ?? {});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_HEAD + vertHead).replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wp0 = vec4(position, 1.); vec3 wn0 = normal;
      #ifdef USE_INSTANCING
        wp0 = instanceMatrix * wp0; mat3 iw = mat3(instanceMatrix); wn0 = iw * (wn0 / vec3(dot(iw[0], iw[0]), dot(iw[1], iw[1]), dot(iw[2], iw[2])));
      #endif
      vWP = (modelMatrix * wp0).xyz; vWN = normalize(mat3(modelMatrix) * wn0); ${vertexBody}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON + fragHead)
      .replace('#include <color_fragment>', `
#ifdef CUT_HOLES
 cutOut();
#endif
 for (int k = 0; k < 20; k++) PL[k] = vec4(0.); ${load}
        float gRough = .9, gMetal = 0., gAO = 1.; vec3 gN = normalize(vWN), gEmit = vec3(0.); float gSun = pitSun(vWP, gN), gBump = 0., gBumpK = 0.; vec3 gV = normalize(cameraPosition - vWP); float gDist = distance(cameraPosition, vWP);
        ${fragBody}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.)).xyz); normal = bump(normal, gBump, gBumpK);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = gEmit + diffuseColor.rgb * lampLight(vWP, gN);')
      .replace('#include <lights_fragment_begin>', SUN_LIGHTS())
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO * gAO;');
  };
  mat.customProgramCacheKey = () => key; return mat;
}

const GROUND_VERT = '\n attribute vec4 aB0, aB1, aG, aOre; attribute vec2 aRoad, aSh; varying vec4 vB0, vB1, vG, vOre; varying vec2 vRoad;';
export function terrainMaterial(far = false) {
  return patch(new THREE.MeshStandardMaterial({ color: 0xffffff }), far ? 'ground-far' : 'ground', 'vB0 = aB0; vB1 = aB1; vG = aG; vOre = aOre; vRoad = aRoad; vShade = aSh;', (far ? '#define FAR_MESH\n uniform sampler2D uMask;' : '') + /* glsl */`
    varying vec4 vB0, vB1, vG, vOre; varying vec2 vRoad; uniform sampler2D uFoot; uniform float uGrassFar;
    // Tyre tracks. x = groove depth, y = lug pattern height
    vec2 tyre(float lat, float along, float off, float w) { float x = abs(lat - off) - 1.45, m = smoothstep(w, w * .72, abs(x)); float lug = abs(fract(along * 3.1 + abs(x) * 2.4) - .5) * 2.; return vec2(m, m * smoothstep(.30, .72, lug)); }
    vec2 tracks(float lat, float along, float seed) { float w = texture2D(uMacro, vec2(along * .009, seed)).r - .5, w2 = texture2D(uMacro, vec2(along * .013, seed + .4)).g - .5;
      vec2 a = tyre(lat, along, w * 1.2 - .8, .29), b = tyre(lat, along * 1.13 + .3, w2 * 1.6 + 1.0, .25) * .7, c = tyre(lat, along * .9, w * -1.8 + w2 + .2, .20) * .4; return max(a, max(b, c)); }`, /* glsl */`
    vec2 p = vWP.xz, wp = windUv(p); float along0 = length(p); vec4 RD = vec4(vRoad.x, vRoad.y, vG.x, vG.y); float foot = gDist < 220. ? texture2D(uFoot, p / 1024.).r : 0.;
    float inMap = 1., nearK = 1. - smoothstep(8., 38., gDist), midK = 1. - smoothstep(50., 170., gDist), up = gN.y;
    vec4 m1 = texture2D(uMacro, p * .0063), m2 = texture2D(uMacro, p.yx * .0231 + .31), m3 = texture2D(uMacro, p * .091 + .7), mw = texture2D(uMacro, vec2(wp.x * .011, wp.y * .052) + .13);
    vec4 ga = texture2D(uGravel, p * .36), gb = texture2D(uGravel, vec2(p.x * .8 - p.y * .6, p.x * .6 + p.y * .8) * .117 + .2);
    vec4 sa = texture2D(uSnowT, wp * .19), sb = texture2D(uSnowT, wp * .037 + .4), sc = texture2D(uSnowT, wp.yx * .9);
    vec4 ore = vec4(vOre.rgb, foot);
    float farR = smoothstep(280., 420., gDist) * .8; float gh = mix(ga.b * .62 + gb.b * .38, .42, smoothstep(60., 160., gDist) * .8), steep = smoothstep(mix(.86, .97, farR), mix(.66, .80, farR), up + (m3.r - .5) * .12 + (m2.g - .5) * .5 * farR), flatK = smoothstep(.97, .995, up);
    // --- traffic
    float lat = RD.r + (m2.a - .5) * 1.3, latW = RD.r + (m2.a - .5) * 1.3 + (m3.r - .5) * 1.7, lake = RD.a; float traffic = RD.b * inMap * (.75 + .5 * m3.a), offRoad = smoothstep(9., 13., along0);
    // --- towns: trodden earth round the houses, and between the kerbs asphalt that was new under the last president but one
    float town = vOre.a, yard = smoothstep(.22, .62, town + (m3.r - .5) * .34 + (m2.g - .5) * .3) * flatK, tar0 = smoothstep(.485, .515, RD.b) * smoothstep(.40, .52, town + (m3.g - .5) * .22) * flatK;
    vec2 tk = (1. - tar0) * tracks(lat, RD.g, .23) * smoothstep(6., 3.4, abs(lat)) * offRoad * vG.w * (.35 + .65 * midK) * (1. - lake * .8) * (1. - yard * .6);
    float berm = smoothstep(3.1, 4.4, abs(latW)) * smoothstep(6.4, 4.8, abs(latW)) * smoothstep(12., 18., along0) * inMap * smoothstep(.22, .62, m3.a * .6 + mw.r * .5) * 1.15 * (1. - lake) * vG.w * (1. - yard);
    // --- snow cover: macro patches, wind streaks, drifts under walls, worn away by wheels, ore and buildings
    float oreK = max(ore.r, max(ore.g, ore.b)), cov = .47 + uCvP.x + (m1.r - .5) * 1.25 + (m2.g - .5) * .85 + (mw.b - .5) * .55 + (sa.b - .5) * .3 + uCover;
    cov -= yard * .34 + tar0 * .3; cov += vG.z + berm * .55 * uExt.w + smoothstep(3., 9., vWP.y) * .22 * uKind.w - traffic * .42 - tk.x * .42 - oreK * 1.1 - ore.a * .45;
    cov = mix(cov, max(cov, .95 - traffic * .55 - oreK * 1.2), uExt.x); float slope = smoothstep(.994, .935, up) * midK; cov -= slope * mix(.62, .34, uExt.x) * smoothstep(.36, .74, m2.a * .55 + m3.g * .5); // hillsides wear through to the stones under the sand and snow
    float snow = smoothstep(-.09, .13, cov - gh * .72 - .13), frost = smoothstep(-.55, .12, cov - gh * .5 - .1);
    // --- frozen melt water
    float ice = max(smoothstep(uPool.x, uPool.x + .055, m2.r * .55 + m1.g * .5 + (m3.a - .5) * .06) * (1. - yard), lake * smoothstep(.30, .40, m1.r * .4 + m2.g * .35 + mw.b * .25 + lake * .12)) * flatK * inMap * (1. - oreK) * (1. - ore.a) * offRoad * (1. - smoothstep(.2, .8, berm)); ice = mix(ice, lake, uExt.y);
    snow *= 1. - ice * smoothstep(.95, .4, cov) * .96;
    // --- colour
    float tone = ga.a * .62 + gb.a * .38; vec3 gravel = mix(uGrA, uGrB, tone * tone * 1.35) * (.72 + .56 * m3.r); gravel = mix(gravel, uEarth * (.5 + tone), smoothstep(.6, .95, m2.b) * .22);
    gravel *= mix(.55, 1., smoothstep(.06, .36, gh)); gravel = mix(gravel, uDust, frost * mix(.42, .02, smoothstep(.08, .36, gh)) * (1. - traffic * .55)); // snow dust packed between the stones
    if (yard > .003) { vec3 e = mix(uEarth, vec3(.17, .145, .115), .55) * (.55 + .8 * gb.a) * (.75 + .5 * m3.r); e = mix(e, vec3(.235, .225, .205) * (.5 + .9 * ga.a), smoothstep(.45, .7, m2.r * .6 + m3.b * .4) * .7); gravel = mix(gravel, e, yard * .88); }
    vec3 snowC = mix(uCvA, uCvB, smoothstep(.25, .7, sa.b * .5 + sb.b * .5)); snowC = mix(snowC, snowC * mix(.45, 1.5, ga.b) * (.7 + .6 * m3.r), uCvP.y); { vec4 gv = texture2D(uMacro, p * .041 + .17); snowC *= mix(1., .62 + .75 * gv.g, uExt.z); snowC = mix(snowC, uEarth * (.7 + tone), uExt.z * smoothstep(.52, .78, gv.r) * .7); } snowC = mix(snowC, uCvD, clamp(traffic * .75 + berm * .3 - .1, 0., 1.) * (.35 + .5 * m3.g));
    vec3 col = mix(gravel, snowC, snow);
    tk *= 1. - ice * .85; col = mix(col, col * vec3(.40, .41, .43) + .004, tk.x * .78); col *= 1. - tk.y * .16 * nearK;
    vec4 cr = texture2D(uRock, p * .13 + (m3.rg - .5) * .03), cr2 = texture2D(uRock, p.yx * .41); float crack = max(smoothstep(.11, .0, cr.a), smoothstep(.08, .0, cr2.a) * .4), bub = smoothstep(.62, .8, m3.a);
    col = mix(col, mix(uPdA, uPdB, clamp(crack * uPool.z + bub * .4 * uPool.y + frost * .16 + sb.b * .12, 0., 1.)), ice * (1. - snow));
    // --- ore staining the ground
    float on = smoothstep(.16, .52, oreK + (gb.b - .45) * .5 + (m3.r - .5) * .5); vec3 o3 = ore.rgb; float oSt = min(o3.r, o3.g), oBx = min(o3.g, o3.b), oCr = min(o3.r, o3.b); o3 = max(o3 - vec3(oSt + oCr, oSt + oBx, oBx + oCr), 0.); vec3 oreC = (oSt * mix(vec3(.40, .37, .31), vec3(.26, .245, .22), smoothstep(.4, .7, m3.g)) + oBx * mix(vec3(.36, .085, .035), vec3(.50, .20, .09), smoothstep(.5, .75, m3.g)) + oCr * vec3(.0045, .0042, .0055) + o3.r * mix(vec3(.115, .155, .205), vec3(.27, .105, .045), smoothstep(.52, .72, m3.g + ga.a * .25 - .1)) + o3.g * mix(vec3(.46, .170, .062), vec3(.075, .27, .215), smoothstep(.55, .72, m3.g + gb.a * .2 - .08)) + o3.b * vec3(.0075, .008, .010)) / max(.001, oSt + oBx + oCr + o3.r + o3.g + o3.b); float tar = smoothstep(.30, .62, oCr + (gb.b - .5) * .35);
    col = mix(col, oreC * (.45 + tone * 1.1), on * .93); snow *= 1. - on * .85; col *= 1. - ore.a * .42;
    // --- asphalt: patched, cracked, polished where the wheels go, with what is left of a line down the middle
    float tarRough = .86;
    if (tar0 > .003) {
      vec4 fa = texture2D(uGravel, p * 1.7), pt = texture2D(uMacro, p * .057 + .37); vec2 cell = floor(vec2(RD.g * .19 + pt.r * .6, RD.r * .36 + .5)), fr = abs(fract(vec2(RD.g * .19 + pt.r * .6, RD.r * .36 + .5)) - .5); float hs = fract(sin(dot(cell, vec2(41.3, 17.9))) * 4375.85), sureK = smoothstep(.7, .98, vG.w), pat = step(.80, hs) * sureK, seam = pat * smoothstep(.455, .485, max(fr.x, fr.y));
      vec3 a = vec3(.060, .060, .062) * (.62 + .85 * fa.a) * (.8 + .45 * m3.r); a = mix(a, vec3(.115, .110, .100) * (.6 + .8 * fa.a), smoothstep(.42, .75, pt.g) * .55); a = mix(a, vec3(.030, .030, .032) * (.7 + .6 * fa.a), pat * .8); a = mix(a, vec3(.018), seam * .8 * nearK);
      float cs = max(smoothstep(.10, .0, texture2D(uRock, p * .21).a), smoothstep(.07, .0, texture2D(uRock, p.yx * .55 + .3).a) * .6) * smoothstep(.45, .7, pt.b); a *= 1. - .62 * cs; float wh = smoothstep(.55, .15, abs(abs(RD.r) - 1.0)) * sureK; a *= 1. - .16 * wh;
      float ln = smoothstep(.075, .05, abs(RD.r)) * step(fract(RD.g * .16), .52) * sureK * smoothstep(.30, .55, fa.b * .5 + pt.a * .7) * (1. - pat); a = mix(a, vec3(.46, .45, .41), ln * .8); a = mix(a, uEarth * (.45 + tone * .8), smoothstep(.60, .85, m2.a * .55 + m3.g * .5) * .55 * smoothstep(1.4, 3.4, abs(RD.r))); // dirt washed to the sides
      col = mix(col, a, tar0 * (1. - snow * .85)); tarRough = mix(.88, .72, wh);
    }
    // --- grit and grain underfoot, on open country more than on the worn floor of a basin
    float fineK = (1. - smoothstep(7., 24., gDist)) * (1. - tar0) * (1. - ice) * (1. - yard * .5); vec2 fn = vec2(0.);
    if (fineK > .01) { vec4 gd = texture2D(uGravel, vec2(p.x * .28 - p.y * .96, p.x * .96 + p.y * .28) * 1.27), sd = texture2D(uSnowT, wp * 1.9 + .2); float grit = 1. - snow * mix(.48, .95, uKind.w), pebble = smoothstep(.40, .62, gd.b) * smoothstep(.40, .70, m3.a * .6 + m2.b * .5) * grit;
      col *= mix(1., (.62 + .80 * gd.a) * (.80 + .45 * smoothstep(.15, .55, gd.b)), fineK * grit); col = mix(col, mix(uGrA, uGrB, gd.a) * 1.15, pebble * fineK * .55); col *= mix(1., (.80 + .42 * sd.b) * (.93 + .14 * sd.a), fineK * snow * uKind.w); fn = ((gd.rg - .5) * (.85 + .7 * pebble) * grit + (sd.rg - .5) * .8 * snow) * fineK; }
    // --- relief
    vec2 gn = (ga.rg - .5) * 1.1 * midK + (gb.rg - .5) * .42, sn = (sa.rg - .5) * .75 * midK + (sb.rg - .5) * .8 + (sc.rg - .5) * .35 * nearK; sn = mix(sn, gn * 1.3 + (sc.rg - .5) * .8 * nearK, uCvP.y); vec4 rp = texture2D(uSnowT, wp * vec2(.62, .30) + (m3.rg - .5) * .06), rq = texture2D(uSnowT, wp * vec2(.17, .06) + .3); sn = sn * (1. - .7 * uExt.x) + ((rp.rg - .5) * 1.25 * nearK + (rq.rg - .5) * 1.5 * midK) * uExt.x; snowC = mix(snowC, mix(uCvA, uCvB, .55 + (rq.b - .5) * .9 + (m1.g - .5) * .5), uExt.x); sn = vec2(sn.x * WIND.x - sn.y * WIND.y, sn.x * WIND.y + sn.y * WIND.x);
    vec2 tn = mix(mix(gn, sn, snow), vec2(sb.rg - .5) * .05 + (texture2D(uSnowT, p * .7 + uT * .11).rg + texture2D(uSnowT, p.yx * .9 - uT * .13).rg - 1.) * uRain * .16 * nearK, ice * (1. - snow)); tn += fn; tn *= (1. - tk.x * .4) * (1. - yard * .45 * (1. - snow)) * (1. - tar0 * .72);
    vec3 base = gN; gN = normalize(vec3(base.x + tn.x, base.y, base.z + tn.y));
    gBump = (tk.y * .008 - tk.x * .032 + berm * .10) * nearK; gBumpK = 1.;
    gRough = mix(mix(mix(.93, .78, frost), .34 + .3 * m3.a, uKind.z), mix(uCvP.z, uCvP.w, sa.b), snow); col *= 1. - uKind.z * .28 * (1. - snow); gRough = mix(gRough, .5, tk.x * .6); gRough = mix(gRough, mix(uPool.w, uPool.w + .25, clamp(bub * uPool.y + crack * .6 + frost * .3, 0., 1.)), ice * (1. - snow)); gRough = mix(gRough, .38, o3.b * on); gRough = mix(gRough, .55, (o3.r + o3.g) * on * .7); gRough = mix(gRough, .06, tar); gRough = mix(gRough, tarRough, tar0 * (1. - snow));
    // --- bare rock on the steep parts and far ridges
    if (steep > .003) {
      vec3 w = pow(abs(base), vec3(5.)); w /= w.x + w.y + w.z; float fs = gDist > 260. ? .03 : .16; vec4 rx = texture2D(uRock, vWP.zy * fs), rz = texture2D(uRock, vWP.xy * fs), ry = texture2D(uRock, p * fs), rr = rx * w.x + rz * w.z + ry * w.y;
      vec3 rc = mix(uRkA * 1.3, uRkB, rr.a) * (.7 + .6 * m2.r); rc = mix(rc, uRkS, smoothstep(.45, .7, texture2D(uMacro, vec2(vWP.y * .037 + m1.r * .12, .3)).r) * uKind.x * .5); rc = mix(rc, uCvA, smoothstep(.45, .75, rr.b * .5 + base.y * .8 + (m3.r - .5) * .4) * .6 * (1. - farR) * uRkP.x);
      vec3 rn = normalize(base + vec3((rz.r - .5) * w.z, (rx.g - .5) * w.x + (rz.g - .5) * w.z, (rx.r - .5) * w.x) * 1.6);
      col = mix(col, rc, steep); gN = normalize(mix(gN, rn, steep)); gRough = mix(gRough, .88, steep); snow *= 1. - steep;
    }
    // --- spindrift: loose snow snaking downwind over the floor
    vec2 fl = wp - uFlow; float sp = texture2D(uMacro, vec2(fl.x * .021, wp.y * .13 + sin(fl.x * .1256637) * .02)).b * texture2D(uMacro, vec2(fl.x * .043 + .3, wp.y * .055)).r; sp = smoothstep(.30, .72, sp) * uDrift * flatK * (.5 + .5 * midK);
    col = mix(col, uSpin, clamp(sp, 0., .8)); gRough = mix(gRough, .9, sp); gN = normalize(mix(gN, base, clamp(sp, 0., .8)));
    gAO = vB1.w * mix(1., .55 + .45 * smoothstep(.05, .5, gh), (1. - snow) * (1. - ice) * nearK) * (1. - ore.a * .45);
    diffuseColor.rgb = col; gEmit = vec3(1., .93, .82) * glitter(p * 1.7, gN, gV) * snow * nearK * uSparkle * gSun * uKind.w;
    float vein = smoothstep(.30, .05, cr2.a) * .7 + smoothstep(.55, .15, cr.a), pulse = .8 + .2 * sin(uT * .7 + m1.r * 20.); gEmit += uExt.y * lake * (vec3(3.4, .62, .06) * vein * pulse + vec3(.55, .05, .004)) * smoothstep(.25, .75, lake);
    #ifdef FAR_MESH
      if (texture2D(uMask, (floor(p / 120.) + .5) / 32.).r > .5) discard;
    #endif`, GROUND_VERT, 'if (vB0.x > .004) look(0, vB0.x); if (vB0.y > .004) look(1, vB0.y); if (vB0.z > .004) look(2, vB0.z); if (vB0.w > .004) look(3, vB0.w); if (vB1.x > .004) look(4, vB1.x); if (vB1.y > .004) look(5, vB1.y); if (vB1.z > .004) look(6, vB1.z);');
}

// Columns, boulders, drifts. Per-instance aInst = seed, snow amount, kind (0 boulder, 1 column, 2 snow drift), base height.
export function rockMaterial() {
  return patch(new THREE.MeshStandardMaterial({ color: 0xffffff }), 'rock4', 'vShade = aSh; vInst = vec4(aInst.xy, mod(aInst.z + .5, 4.) - .5, aInst.w); vBio = floor((aInst.z + .5) * .25); vFace = vec2(uv.x, (1. - uv.y) * length(instanceMatrix[1].xyz));', 'varying vec4 vInst; varying vec2 vFace; varying float vBio;', /* glsl */`
    float column = step(.5, vInst.z) * step(vInst.z, 1.5), drift = step(1.5, vInst.z), nearK = 1. - smoothstep(10., 50., gDist); if (drift > .5 && vWP.y - vInst.w < .02 + .26 * texture2D(uMacro, vWP.xz * .37).a * texture2D(uSnowT, vWP.xz * .9).b) discard; vec3 base = gN, w = pow(abs(base), vec3(4.)); w /= w.x + w.y + w.z;
    vec3 q = vWP * .27 + vInst.x * 7.3; vec4 rx = texture2D(uRock, q.zy), ry = texture2D(uRock, q.xz), rz = texture2D(uRock, q.xy), rr = rx * w.x + ry * w.y + rz * w.z, mc = texture2D(uMacro, vec2(vWP.x + vWP.z, vWP.y * .6) * .045 + vInst.x), md = texture2D(uMacro, vec2(vWP.x - vWP.z, vWP.y) * .21);
    float strata = uKind.x, slab = uKind.y; vec3 col = mix(uRkA, uRkB, rr.a * .75 + md.r * .3) * mix(.62 + .76 * fract(vInst.x * 13.7), .88 + .24 * fract(vInst.x * 13.7), strata);
    float wy = vWP.y + (texture2D(uMacro, vWP.xz * .011).r - .5) * 5., bandA = texture2D(uMacro, vec2(wy * .062, .30)).r, bandB = texture2D(uMacro, vec2(wy * .21, .71)).g, bandC = texture2D(uMacro, vec2(wy * .093, .52)).b; // sediment: the same layers run through every block
    col = mix(col, uRkS * (.6 + .6 * rr.a), strata * smoothstep(.56, .70, bandA) * .75); col = mix(col, uRkA * (1.6 + 1.2 * rr.a), strata * smoothstep(.62, .78, bandC) * .7); col *= mix(1., .58 + .8 * bandB, strata); col = mix(col, uRkS * (.4 + rr.a), (1. - strata) * smoothstep(.60, .85, mc.g) * .42);
    float lam = texture2D(uMacro, vec2(dot(vWP, vec3(.62, .30, -.51)) * .9, vInst.x)).b; col *= mix(1., .62 + .62 * lam, slab * nearK); // cleavage lines
    // cooling joints across each column, dark crevices between neighbours, chipped pale arrises
    float per = mix(.75 + fract(vInst.x * 5.1) * .8, 1.35, strata), jy = mix(vWP.y / per + vInst.x * 9. + (md.g - .5) * .22, wy / per + (md.g - .5) * .12, strata), jf = abs(fract(jy) - .5) * 2., joint = smoothstep(.93, .99, jf) * smoothstep(.35, .6, fract(floor(jy + .5) * .618 + vInst.x * 7.)) * (.35 + .9 * md.a) * column * (1. - smoothstep(60., 130., gDist)), side = 1. - smoothstep(.5, .8, base.y); joint *= mix(1., smoothstep(.4, .7, mc.r), strata);
    float e = abs(vFace.x), crev = smoothstep(.72, 1., e) * column * side, arris = smoothstep(.80, .9, e) * smoothstep(1., .94, e) * column * side;
    col *= 1. - joint * .45; col *= 1. - crev * .5; col = mix(col, col * 1.9 + .012, arris * (.25 + .6 * rr.b) * nearK); col *= .90 + .2 * fract(floor(jy + .5) * .37 + vInst.x * 3.);
    base = normalize(base + cross(vec3(0., 1., 0.), base) * -vFace.x * .62 * strata * column * side); vec3 rn = vec3((ry.r - .5) * w.y + (rz.r - .5) * w.z, (rx.g - .5) * w.x + (rz.g - .5) * w.z, (rx.r - .5) * w.x + (ry.g - .5) * w.y); { float cl = 1. - smoothstep(5., 26., gDist); if (cl > .01) { vec3 q2 = vWP * 1.13 + vInst.x * 3.; vec4 sx = texture2D(uRock, q2.zy), sy = texture2D(uRock, q2.xz), sz = texture2D(uRock, q2.xy), s4 = sx * w.x + sy * w.y + sz * w.z; col *= mix(1., .55 + .95 * s4.a, cl); rn = mix(rn, rn * .6 + vec3((sy.r - .5) * w.y + (sz.r - .5) * w.z, (sx.g - .5) * w.x + (sz.g - .5) * w.z, (sx.r - .5) * w.x + (sy.g - .5) * w.y) * .9, cl); } } gN = normalize(base + rn * mix(1.25, .8, column)); crev *= 1. - strata * .5; gBump = (-joint * mix(.05, .09, strata) - crev * .03 + (bandB * .16 + smoothstep(.56, .70, bandA) * .12) * strata + lam * .02 * slab) * nearK; gBumpK = 1.;
    // snow on ledges and tops, rime on the windward side
    vec4 sa = texture2D(uSnowT, windUv(vWP.xz) * .19); float lie = smoothstep(.52, .78, gN.y * .6 + base.y * .55 + (md.r - .5) * .5 + (vInst.y - .5) * .5), rime = smoothstep(.42, .8, dot(base.xz, -WIND) * .45 + mc.r * .7 + md.a * .25 - .12) * side * .42 * vInst.y; lie *= uRkP.x; rime *= uRkP.z; float snow = max(max(lie, rime), max(drift, joint * smoothstep(.45, .6, md.a) * .5 * uRkP.y));
    snow = max(snow, max(column, 1. - drift) * side * smoothstep(mix(.35, 1.1, column), 0., vWP.y - vInst.w) * smoothstep(.35, .6, md.a + mc.r * .3) * .8 * uRkP.w);
    snow = max(snow, column * side * smoothstep(.55, -.1, vFace.y - (vInst.y - .22) * 2.3 + (md.r - .5) * 1.7 + (md.a - .5) * 1.1) * .92 * uRkP.y); // cornice hanging over each bench
    float seep = column * side * smoothstep(.70, .80, texture2D(uMacro, vec2((vWP.x + vWP.z) * .021, (vWP.x - vWP.z) * .017)).g * .8 + texture2D(uMacro, vec2(vWP.x - vWP.z, vWP.y * .12) * .11).r * .36 - .02); // frozen seepage
    col = mix(col, mix(uSeA, uSeB, md.a * .6 + rr.b * .4), seep * .85); gN = normalize(mix(gN, base + vec3(md.r - .5, 0., md.g - .5) * .9, seep)); snow *= 1. - seep * .6;
    vec3 snowC = mix(uCvA, uCvB, smoothstep(.25, .7, sa.b)); snowC = mix(snowC, snowC * (.55 + .9 * rr.a), uCvP.y); col = mix(col, snowC, snow); vec3 sN = normalize(base + vec3(sa.r - .5, 0., sa.g - .5) * .8); gN = normalize(mix(gN, sN, snow * (1. - side * .7)));
    gRough = mix(mix(mix(mix(.86, .62, rr.b * .6), .54, uKind.z), .26, seep * (1. - strata * .8) * (1. - uKind.z * .6)), uCvP.w, snow); gAO = mix(1., .35 + .65 * smoothstep(-.3, 2.6, vWP.y - vInst.w), .75 * (1. - drift)) * (1. - crev * .4);
    diffuseColor.rgb = col; gEmit = vec3(1., .93, .82) * glitter(vWP.xz * 1.7, gN, gV) * snow * nearK * uSparkle * gSun * step(.6, base.y) * uKind.w;`, '\n attribute vec4 aInst; attribute vec2 aSh; varying vec4 vInst; varying vec2 vFace; varying float vBio;', 'look(int(vBio + .5), 1.);');
}

// Which of the three stain channels an ore writes. The later three use two at once, and the ground shader takes them apart again.
const STAIN = { iron_ore: [0], copper_ore: [1], coal: [2], stone: [0, 1], bauxite: [1, 2], crude: [0, 2] };
// Ore chunks. Per-material uOreK 0 iron, 1 copper, 2 coal, 3 stone, 4 bauxite.
export function oreMaterial(kind) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff }); m.userData.uniforms = { uOreK: { value: kind } };
  return patch(m, 'ore4', 'vShade = vec2(-50.); vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.98, 78.23))) * 43758.5);', 'uniform float uOreK; uniform vec4 uHereA; varying float vSeed;', /* glsl */`
    vec3 base = gN, w = pow(abs(base), vec3(4.)); w /= w.x + w.y + w.z; vec3 q = vWP * .55 + vSeed * 3.; vec4 rx = texture2D(uRock, q.zy), ry = texture2D(uRock, q.xz), rz = texture2D(uRock, q.xy), rr = rx * w.x + ry * w.y + rz * w.z, md = texture2D(uMacro, vWP.xz * .9 + vWP.y * .7 + vSeed), mf = texture2D(uMacro, vWP.zy * 2.3 + vWP.x * 1.1);
    float iron = step(uOreK, .5), cop = step(.5, uOreK) * step(uOreK, 1.5), coal = step(1.5, uOreK) * step(uOreK, 2.5), sto = step(2.5, uOreK) * step(uOreK, 3.5), bau = step(3.5, uOreK), nearK = 1. - smoothstep(12., 60., gDist);
    vec3 a = iron * vec3(.235, .315, .41) + cop * vec3(.80, .275, .085) + coal * vec3(.010, .0105, .0125) + sto * vec3(.56, .52, .44) + bau * vec3(.52, .115, .045), b = iron * vec3(.40, .135, .045) + cop * vec3(.075, .37, .285) + coal * vec3(.022, .023, .027) + sto * vec3(.33, .315, .285) + bau * vec3(.70, .34, .16);
    float mixB = iron * smoothstep(.52, .70, md.r * .6 + mf.r * .45 + (vSeed - .5) * .25) * .85 + cop * smoothstep(.55, .66, md.g * .6 + mf.g * .45 + (vSeed - .5) * .3) + coal * smoothstep(.5, .8, rr.a) + (sto + bau) * smoothstep(.5, .72, md.r * .6 + mf.r * .45 + (vSeed - .5) * .25);
    vec3 col = mix(a, b, mixB) * (.45 + .75 * rr.a + .25 * vSeed) * (.75 + .5 * mf.a); vec3 rn = vec3((ry.r - .5) * w.y + (rz.r - .5) * w.z, (rx.g - .5) * w.x + (rz.g - .5) * w.z, (rx.r - .5) * w.x + (ry.g - .5) * w.y); gN = normalize(base + rn * (coal > .5 ? .35 : .9));
    float snow = smoothstep(.80, .98, base.y * .8 + (md.a - .5) * .7 + uCover * .6) * (coal > .5 ? .2 : .28) * uHereA.w; col = mix(col, vec3(.8, .85, .9), snow);
    gRough = mix(iron * mix(.34, .8, mixB) + cop * mix(.36, .85, mixB) + coal * mix(.13, .42, rr.b) + sto * .82 + bau * .74, .8, snow); gMetal = (iron * .30 + cop * .28) * (1. - mixB) * (1. - snow); gAO = .35 + .65 * smoothstep(0., .35, vWP.y);
    diffuseColor.rgb = col; float gl = glitter(vWP.xz * 1.3 + vWP.y, gN, gV); gEmit = (iron * vec3(.6, .8, 1.) + cop * vec3(1., .6, .3) + coal * vec3(.7, .8, 1.) * .7) * gl * nearK * gSun * 1.2 + col * uSparkle * .016;`, '\n varying float vSeed;');
}

// Dresses a hullMaterial for the props batch: per-instance placement, frost, dust or rain-darkening of the place.
export function batchHull(mat, key) {
  const inner = mat.onBeforeCompile; mat.onBeforeCompile = sh => { inner(sh); Object.assign(sh.uniforms, { uHereA: envUniforms.uHereA, uHereB: envUniforms.uHereB });
    sh.vertexShader = sh.vertexShader.replace('vWN = mat3(modelMatrix) * wn;', `
      mat4 pw = mat4(1.);
      #ifdef USE_BATCHING
        pw = batchingMatrix;
      #endif
      vWN = mat3(modelMatrix) * mat3(pw) * wn;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n uniform vec4 uHereA, uHereB;')
      .replace('base = mix(base, vec3(.80, .86, .92), hSnow);', 'base = mix(base, uHereA.rgb, max(hSnow, uHereB.x * (1. - glowing) * smoothstep(.35, .95, normalize(vWN).y + (nz.r - .5) * .9))); base *= 1. - uHereB.y * .25;'); };
  mat.customProgramCacheKey = () => key; return mat;
}

const hexPrism = () => { // unit prism, y 0..1, uv.x runs -1..1 across each face
  const P = [], N = [], U = [], c = i => [cos(i * PI / 3), sin(i * PI / 3)];
  for (let i = 0; i < 6; i++) { const [ax, az] = c(i), [bx, bz] = c(i + 1), n = [cos((i + .5) * PI / 3), 0, sin((i + .5) * PI / 3)]; for (const [x, y, z, u] of [[ax, 0, az, -1], [ax, 1, az, -1], [bx, 1, bz, 1], [ax, 0, az, -1], [bx, 1, bz, 1], [bx, 0, bz, 1]]) { P.push(x, y, z); N.push(...n); U.push(u, y); } }
  for (const t of [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 5, 4]]) for (const i of t) { const [x, z] = c(i); P.push(x, 1, z); N.push(0, 1, 0); U.push(0, 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); return g;
};
// ---------------------------------------------------------------- ground meshes
// Both meshes use one vertex layout. aB0/aB1 seven biome weights + occlusion, aG traffic, pool, drift, spare,
// aOre stain per ore, aRoad lateral and running distance on the nearest road, aSh height under which sun / moon are hidden.
const layout = n => { const g = new THREE.BufferGeometry(), f = (k, s, T, norm) => { const a = new THREE.BufferAttribute(new T(n * s), s, norm); g.setAttribute(k, a); return a; }; f('position', 3, Float32Array); f('normal', 4, Int8Array, true); f('aB0', 4, Uint8Array, true); f('aB1', 4, Uint8Array, true); f('aG', 4, Uint8Array, true); f('aOre', 4, Uint8Array, true); f('aRoad', 2, Float32Array); f('aSh', 2, Float32Array); g.boundingBox = new THREE.Box3(); g.boundingSphere = new THREE.Sphere(); return g; };
const touch = g => { for (const k in g.attributes) g.attributes[k].needsUpdate = true; };
const FT = 480, FS = 7.5, FN = 67, FV = 65; // far tiles: 64 cells of 7.5 m, one-vertex apron
const V1 = TN + 1, SK = V1 * 4; // fine tile vertices a side, skirt vertices

export class Ground {
  constructor(store, quality) {
    this.root = new THREE.Group(); this.root.name = 'ground'; this.store = store; this.fine = new Map(); this.far = new Map(); this.pool = []; this.farPool = []; this.colPool = []; this.queue = []; this.cur = null; this.quality = quality; this.stamp = 0; this.coarse = new Map();
    this.mat = terrainMaterial(false); this.farMat = terrainMaterial(true); this.rockMat = rockMaterial(); this.hex = hexPrism();
    this.maskData = new Uint8Array(32 * 32); this.mask = new THREE.DataTexture(this.maskData, 32, 32, THREE.RedFormat); this.mask.wrapS = this.mask.wrapT = THREE.RepeatWrapping; this.mask.needsUpdate = true; envUniforms.uMask.value = this.mask; this.reach = quality < .6 ? 250 : 320; this.x = this.z = 1e9; this.changes = 0;
  }
  setStore(st) { this.store = st; for (const m of [...this.fine.values()]) this.dropFine(m); for (const m of [...this.far.values()]) this.dropFar(m); this.coarse.clear(); this.queue.length = 0; this.cur = null; this.x = 1e9; }
  setMask(tx, tz, v) { this.maskData[((tz % 32 + 32) % 32) * 32 + (tx % 32 + 32) % 32] = v; this.mask.needsUpdate = true; }
  dropFine(e) { this.changes++; this.fine.delete(e.key); this.setMask(e.tx, e.tz, 0); e.mesh.visible = false; this.pool.push(e.mesh); if (e.cols) { e.cols.visible = false; e.cols.count = 0; this.colPool.push(e.cols); } }
  dropFar(e) { this.far.delete(e.key); e.mesh.visible = false; this.farPool.push(e.mesh); }

  // --- coarse land, 7.5 m grid, in 480 m squares: drawn in the distance and used to trace the shadow of the land
  *coarseGen(fx, fz) { const k = tkey(fx, fz); let c = this.coarse.get(k); if (c) { c.used = this.stamp; return c; } const g = yield* evalGrid(this.store.W, fx * FT - FS, fz * FT - FS, FS, FN), H = new Float32Array(FN * FN); for (let q = 0; q < FN * FN; q++) H[q] = profile(g.F, q * CH); c = { g, H, used: this.stamp, fx, fz }; this.coarse.set(k, c); return c; }
  heightC(x, z) { const fx = floor(x / FT), fz = floor(z / FT), c = this._c && this._c.fx === fx && this._c.fz === fz ? this._c : this.coarse.get(tkey(fx, fz)); if (!c) return 0; this._c = c; const u = (x - fx * FT) / FS + 1, v = (z - fz * FT) / FS + 1, i = u | 0, j = v | 0, a = u - i, b = v - j, H = c.H, q = j * FN + i; return (H[q] * (1 - a) + H[q + 1] * a) * (1 - b) + (H[q + FN] * (1 - a) + H[q + FN + 1] * a) * b; }
  hidden(x, z, d) { const h = hypot(d.x, d.z), t = d.y / h, ux = d.x / h, uz = d.z / h; let s = -50; for (let i = 1; i <= 17; i++) { const l = i * i * .32 + i * 4.2; s = max(s, this.heightC(x + ux * l, z + uz * l) - l * t); } return s; } // height below which the light is hidden
  shadeAt(x, z) { return [this.hidden(x, z, SUN_DIR), this.hidden(x, z, MOON_DIR)]; }

  fill(g, i, F, q, lat, along, bio, sun, moon) { // everything but position and normal
    const e = q * CH, A = g.attributes, D = F[e]; for (let b = 0; b < 4; b++) A.aB0.array[i * 4 + b] = bio[q * 8 + b]; for (let b = 0; b < 3; b++) A.aB1.array[i * 4 + b] = bio[q * 8 + 4 + b];
    let ao = 1, steep = F[e + 2] > 1; if (steep) for (let k = 0; k < 4; k++) { const st = F[e + 2 + k] - (k ? F[e + 1 + k] : 0), d = F[e + 6 + k] + .6 - D; if (st > .5 && d > -1) { ao = 1 - .62 * st / (st + 3 + max(0, d) * 2.1); break; } } A.aB1.array[i * 4 + 3] = ao * 255;
    const al = abs(lat[q]), pool = F[e + 11]; A.aG.array[i * 4] = 255 * smooth(5.4, 1.5, al) * (1 - pool); A.aG.array[i * 4 + 1] = 255 * pool; A.aG.array[i * 4 + 2] = steep ? 127 * smooth(-9, -1, D - F[e + 6]) : 0; A.aG.array[i * 4 + 3] = this._sure[q] ?? 255;
    A.aRoad.array[i * 2] = clamp(lat[q], -30, 30); A.aRoad.array[i * 2 + 1] = along[q]; A.aSh.array[i * 2] = sun; A.aSh.array[i * 2 + 1] = moon;
  }
  *farGen(fx, fz) {
    const c = yield* this.coarseGen(fx, fz); yield; const { F, lat, along, bio } = c.g, H = c.H; this._sure = c.g.sure; const mesh = this.farPool.pop() ?? (() => { const g = layout(FV * FV); g.setIndex(new THREE.BufferAttribute(new Uint16Array(64 * 64 * 6), 1)); const m = new THREE.Mesh(g, this.farMat); m.matrixAutoUpdate = false; m.receiveShadow = true; m.renderOrder = 5; this.root.add(m); return m; })(), g = mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array; let lo = 1e9, hi = -1e9;
    for (let j = 0, i = 0; j < FV; j++) for (let k = 0; k < FV; k++, i++) { const q = (j + 1) * FN + k + 1, y = H[q], nx = H[q - 1] - H[q + 1], nz = H[q - FN] - H[q + FN], l = 127 / hypot(nx, FS * 2, nz); P[i * 3] = fx * FT + k * FS; P[i * 3 + 1] = y; P[i * 3 + 2] = fz * FT + j * FS; N[i * 4] = nx * l; N[i * 4 + 1] = FS * 2 * l; N[i * 4 + 2] = nz * l; this.fill(g, i, F, q, lat, along, bio, -50, -50); lo = min(lo, y); hi = max(hi, y); }
    const Hq = (i, j) => H[(j + 1) * FN + i + 1], M = new Uint8Array(1024), I = g.index.array; let n = 0; // 2 x 2 blocks that bend less than 1.2 m collapse; rims stay whole
    for (let b = 0; b < 32; b++) for (let a = 0; a < 32; a++) { const i = a * 2, j = b * 2, p = Hq(i, j), q = Hq(i + 2, j), r = Hq(i, j + 2), s = Hq(i + 2, j + 2); M[b * 32 + a] = max(abs(Hq(i + 1, j) - (p + q) / 2), abs(Hq(i, j + 1) - (p + r) / 2), abs(Hq(i + 2, j + 1) - (q + s) / 2), abs(Hq(i + 1, j + 2) - (r + s) / 2), abs(Hq(i + 1, j + 1) - (p + q + r + s) / 4)) < 1.2 ? 1 : 0; }
    for (let b = 0; b < 32; b++) for (let a = 0; a < 32; a++) { const o = b * 2 * FV + a * 2, mid = o + FV + 1, m = (x, y) => x >= 0 && y >= 0 && x < 32 && y < 32 && M[b * 32 + a] && M[y * 32 + x], side = (v, d, whole) => { I[n++] = mid; I[n++] = v; if (!whole) { I[n++] = v + d; I[n++] = mid; I[n++] = v + d; } I[n++] = v + d * 2; }; if (M[b * 32 + a] && m(a, b - 1) && m(a - 1, b) && m(a, b + 1) && m(a + 1, b)) { I[n++] = o; I[n++] = o + 2 * FV; I[n++] = o + 2; I[n++] = o + 2; I[n++] = o + 2 * FV; I[n++] = o + 2 * FV + 2; } else { side(o + 2, -1, m(a, b - 1)); side(o, FV, m(a - 1, b)); side(o + 2 * FV, 1, m(a, b + 1)); side(o + 2 * FV + 2, -FV, m(a + 1, b)); } }
    g.index.needsUpdate = true; g.setDrawRange(0, n); g.boundingBox.min.set(fx * FT, lo, fz * FT); g.boundingBox.max.set(fx * FT + FT, hi, fz * FT + FT); g.boundingBox.getBoundingSphere(g.boundingSphere); touch(g); mesh.visible = true; return { mesh, fx, fz, key: tkey(fx, fz) };
  }
  *fineGen(T) {
    const { f, Hv: H, x0, z0 } = T, F = f.F; const mesh = this.pool.pop() ?? (() => { const g = layout(V1 * V1 + SK), near = new THREE.BufferAttribute(new Uint16Array(TN * TN * 6), 1), far = new THREE.BufferAttribute(new Uint16Array(TN * TN * 6 + TN * 48), 1); g.userData = { near, far, nN: 0, nF: 0 }; g.setIndex(near); const m = new THREE.Mesh(g, this.mat); m.matrixAutoUpdate = false; m.receiveShadow = true; this.root.add(m); return m; })(), g = mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array; let lo = 1e9, hi = -1e9;
    // shadow of the land on a 7.5 m lattice, then spread to the vertices
    const S = 17, sh = new Float32Array(S * S * 2); for (let j = 0; j < S; j++) { for (let i = 0; i < S; i++) { const x = x0 + i * 7.5, z = z0 + j * 7.5; sh[(j * S + i) * 2] = this.hidden(x, z, SUN_DIR); sh[(j * S + i) * 2 + 1] = this.hidden(x, z, MOON_DIR); } if (j % 6 === 5) yield; } T.sh = sh;
    for (let j = 0, i = 0; j < V1; j++) { for (let k = 0; k < V1; k++, i++) {
      const q = (j + AP) * GN + k + AP, e = q * CH, d = F[e]; this._sure = f.sure; let x = x0 + k * CELL, z = z0 + j * CELL, y = H[q], dx = H[q - 1] - H[q + 1], dz = H[q - GN] - H[q + GN]; const l = 127 / hypot(dx, CELL * 2, dz); N[i * 4] = dx * l; N[i * 4 + 1] = CELL * 2 * l; N[i * 4 + 2] = dz * l;
      if (F[e + 2] > .7) for (let t = 0; t < 4; t++) { // where a riser passes between this vertex and a neighbour, slide onto its foot or lip
        const o = d - F[e + 6 + t] - 1; if (abs(o) > 3 || F[e + 2 + t] - (t ? F[e + 1 + t] : 0) < .7) continue; const fn = a => F[a] - F[a + 6 + t] - 1, w = GN * CH; let cross = abs(o) < .5; for (const c of [CH, -CH, w, -w, w + CH, w - CH, -w + CH, -w - CH]) if (fn(e + c) * o < 0) { cross = true; break; } if (!cross) continue;
        const gx = fn(e + CH) - fn(e - CH), gz = fn(e + w) - fn(e - w), gl = hypot(gx, gz) || 1, m = ((o < 0 ? -.46 : .46) - o) * clamp(2 * CELL / gl, .6, 1.5); x += gx / gl * m; z += gz / gl * m; y = this.store.height(x, z); const e2 = this.store.D(x, z) - F[e + 6 + t] - 1, foot = o < 0; if (foot && e2 > -.4) y = min(y, H[q]); else if (!foot && e2 < .4) y = max(y, H[q]); break; }
      P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; lo = min(lo, y); hi = max(hi, y); const u = k / 4, v = j / 4, a = min(S - 2, u | 0), b = min(S - 2, v | 0), fu = u - a, fv = v - b, s0 = (b * S + a) * 2, mixS = c => (sh[s0 + c] * (1 - fu) + sh[s0 + 2 + c] * fu) * (1 - fv) + (sh[s0 + S * 2 + c] * (1 - fu) + sh[s0 + S * 2 + 2 + c] * fu) * fv; this.fill(g, i, F, q, f.lat, f.along, f.bio, mixS(0), mixS(1));
    } if (j % 13 === 12) yield; }
    this.paintOre(T, g); yield;
    for (let s = 0, i = V1 * V1; s < 4; s++) for (let k = 0; k < V1; k++, i++) { const v = s === 0 ? k : s === 1 ? TN * V1 + k : s === 2 ? k * V1 : k * V1 + TN; for (const n in g.attributes) { const a = g.attributes[n], w = a.itemSize; for (let c = 0; c < w; c++) a.array[i * w + c] = a.array[v * w + c]; } P[i * 3 + 1] -= 4; }
    // two index sets: near, and far with gentle blocks collapsed to fans. A block's rim always keeps the vertices its neighbours use.
    const u = g.userData, build = (tol, I) => { let k = 0; const M = new Uint8Array(256); for (let b = 0; b < 16; b++) for (let a = 0; a < 16; a++) { const o = (b * 4 + AP) * GN + a * 4 + AP, h00 = H[o], h10 = H[o + 4], h01 = H[o + 4 * GN], h11 = H[o + 4 * GN + 4]; let err = 0; for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) { const p = i / 4, r = j / 4; err = max(err, abs(H[o + j * GN + i] - ((h00 * (1 - p) + h10 * p) * (1 - r) + (h01 * (1 - p) + h11 * p) * r))); } M[b * 16 + a] = err <= tol ? 1 : 0; }
      for (let b = 0; b < 16; b++) for (let a = 0; a < 16; a++) { const o = b * 4 * V1 + a * 4; if (!M[b * 16 + a]) { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const v = o + j * V1 + i; I[k++] = v; I[k++] = v + V1; I[k++] = v + 1; I[k++] = v + 1; I[k++] = v + V1; I[k++] = v + V1 + 1; } continue; }
        const mid = o + 2 * V1 + 2, side = (v, d, whole) => { if (whole) { I[k++] = mid; I[k++] = v; I[k++] = v + d * 4; } else for (let i = 0; i < 4; i++) { I[k++] = mid; I[k++] = v + d * i; I[k++] = v + d * (i + 1); } }; side(o + 4, -1, b > 0 && M[(b - 1) * 16 + a]); side(o, V1, a > 0 && M[b * 16 + a - 1]); side(o + 4 * V1, 1, b < 15 && M[(b + 1) * 16 + a]); side(o + 4 * V1 + 4, -V1, a < 15 && M[b * 16 + a + 1]); } return k; };
    u.nN = build(.035, u.near.array); yield; let k = build(.85, u.far.array); const I = u.far.array; for (let s = 0; s < 4; s++) for (let i = 0; i < TN; i++) { const v = s === 0 ? i : s === 1 ? TN * V1 + i : s === 2 ? i * V1 : i * V1 + TN, st = s < 2 ? 1 : V1, w = V1 * V1 + s * V1 + i; const q = [v, v + st, w, v + st, w + 1, w]; for (const t of q) I[k++] = t; for (const t of [0, 2, 1, 3, 5, 4]) I[k++] = q[t]; } u.nF = k; u.near.needsUpdate = u.far.needsUpdate = true;
    g.boundingBox.min.set(x0 - 2, lo - 4, z0 - 2); g.boundingBox.max.set(x0 + TILE + 2, hi, z0 + TILE + 2); g.boundingBox.getBoundingSphere(g.boundingSphere); touch(g); yield;
    const e = { mesh, T, tx: T.tx, tz: T.tz, key: tkey(T.tx, T.tz), lod: -1, cols: null, all: 0, main: 0 }; if (T.colN) this.fillColumns(e); yield; yield* this.onReady(T); return e;
  }
  paintOre(T, g) { const A = g.attributes.aOre.array; A.fill(0); if (T.ore.size) for (const c of T.ore.values()) { const [ch, ch2] = STAIN[c.item] ?? STAIN.coal, v = c.left <= 0 ? 0 : (.45 + .55 * c.left / c.full) * smooth(1.25, .55, c.d) * (c.cover ? .5 : 1), px = (c.gx + .5 - T.x0) / CELL, pz = (c.gz + .5 - T.z0) / CELL; for (let j = max(0, floor(pz)); j <= min(TN, floor(pz) + 1); j++) for (let i = max(0, floor(px)); i <= min(TN, floor(px) + 1); i++) { const k = (j * V1 + i) * 4, w = v * 255 * (1 - .35 * max(abs(px - i), abs(pz - j))); A[k + ch] = max(A[k + ch], w); if (ch2 !== undefined) A[k + ch2] = max(A[k + ch2], w); } } if (T.town) for (let j = 0; j < V1; j++) for (let i = 0; i < V1; i++) A[(j * V1 + i) * 4 + 3] = T.town[(j + AP) * GN + i + AP]; g.attributes.aOre.needsUpdate = true; }
  repaintKey(k) { const e = this.fine.get(k); if (e) this.paintOre(e.T, e.mesh.geometry); }
  *onReady(T) {}
  // The same squares over again after the land has changed: built out of sight, then swapped in one go.
  *relevel(tiles, coarse, commit) {
    for (const [fx, fz] of coarse) this.coarse.delete(tkey(fx, fz)); this._c = null; for (const [fx, fz] of coarse) { yield* this.coarseGen(fx, fz); yield; } const fresh = []; for (const T of tiles) if (this.fine.has(tkey(T.tx, T.tz))) { fresh.push(yield* this.fineGen(T)); yield; }
    const far = []; for (const [fx, fz] of coarse) if (this.far.has(tkey(fx, fz))) { const e = yield* this.farGen(fx, fz); e.mesh.visible = false; far.push(e); yield; }
    while (!commit()) yield true; for (const e of fresh) { const o = this.fine.get(e.key); if (o) this.dropFine(o); this.fine.set(e.key, e); this.setMask(e.tx, e.tz, 255); this.detail(e, true); this.changes++; } for (const e of far) { const o = this.far.get(e.key); if (o) this.dropFar(o); e.mesh.visible = true; this.far.set(e.key, e); } this._ch = -1;
  }

  // --- rock columns: whole ones first, so a far tile can draw only those
  fillColumns(e) {
    const { T } = e, C = T.columns, CAP = 1100, im = this.colPool.pop() ?? (() => { const g = new THREE.BufferGeometry(); for (const k in this.hex.attributes) g.setAttribute(k, this.hex.attributes[k]); g.setAttribute('aInst', new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4)); g.setAttribute('aSh', new THREE.InstancedBufferAttribute(new Float32Array(CAP * 2), 2)); const m = new THREE.InstancedMesh(g, this.rockMat, CAP); m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(); m.name = 'columns'; this.root.add(m); return m; })(), A = im.geometry.attributes.aInst.array, B = im.geometry.attributes.aSh.array, M = im.instanceMatrix.array; let n = 0, lo = 99, hi = -99;
    for (const pass of [1, 2, 0]) { const front = pass ? 0 : 1; for (let i = 0; i < T.colN && n < CAP; i++) { const o = i * COL; if (C[o + 9] !== pass || C[o] < T.x0 || C[o] >= T.x0 + TILE || C[o + 1] < T.z0 || C[o + 1] >= T.z0 + TILE) continue; const r = C[o + 2], h = C[o + 4] - C[o + 3], yaw = C[o + 5], lx = C[o + 6], lz = C[o + 7], c = cos(yaw), s = sin(yaw), sq = C[o + 10] * r, t = n * 16; // lean is small: shear instead of a full rotation
      M[t] = c * r; M[t + 1] = 0; M[t + 2] = -s * r; M[t + 3] = 0; M[t + 4] = (c * lz + s * lx) * h; M[t + 5] = h; M[t + 6] = (-s * lz + c * lx) * h; M[t + 7] = 0; M[t + 8] = s * sq; M[t + 9] = 0; M[t + 10] = c * sq; M[t + 11] = 0; M[t + 12] = C[o]; M[t + 13] = C[o + 3]; M[t + 14] = C[o + 1]; M[t + 15] = 1;
      A[n * 4] = C[o + 8]; A[n * 4 + 1] = front ? .12 + C[o + 8] * .2 : .4 + C[o + 8] * .5; A[n * 4 + 2] = 1 + 4 * C[o + 11]; A[n * 4 + 3] = C[o + 3] + 1.5; const sh = this.shadeOf(T, C[o], C[o + 1]); B[n * 2] = sh[0]; B[n * 2 + 1] = sh[1]; lo = min(lo, C[o + 3]); hi = max(hi, C[o + 4]); n++; } if (pass === 1) e.face = n; else if (pass === 2) e.main = n; }
    e.all = n; e.cols = im; im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = im.geometry.attributes.aInst.needsUpdate = im.geometry.attributes.aSh.needsUpdate = true; im.boundingSphere.center.set(T.x0 + 60, (lo + hi) / 2, T.z0 + 60); im.boundingSphere.radius = hypot(87, (hi - lo) / 2);
  }
  shadeOf(T, x, z) { const S = 17, o = this._s ??= [0, 0]; if (!T.sh) { o[0] = o[1] = -50; return o; } const i = clamp(round((x - T.x0) / 7.5), 0, S - 1), j = clamp(round((z - T.z0) / 7.5), 0, S - 1), k = (j * S + i) * 2; o[0] = T.sh[k]; o[1] = T.sh[k + 1]; return o; }

  // --- streaming. work() spends at most ms; update() picks detail for what exists
  plan(x, z) {
    this.x = x; this.z = z; this.stamp++; const Q = [], R = this.reach, n = ceil(R / TILE), cx = floor(x / TILE), cz = floor(z / TILE), want = new Set(), dist = (a, b, s) => hypot(max(0, a * s - x, x - (a + 1) * s), max(0, b * s - z, z - (b + 1) * s));
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const fx = floor(x / FT) + a, fz = floor(z / FT) + b, d = dist(fx, fz, FT); if (d > 820) continue; const k = tkey(fx, fz); want.add('f' + k); if (!this.far.has(k)) Q.push({ far: true, key: k, a: fx, b: fz, d: d < 300 ? d - 400 : d * .9 }); }
    for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) { const tx = cx + a, tz = cz + b, d = dist(tx, tz, TILE); if (d > R) continue; const k = tkey(tx, tz); want.add('n' + k); if (!this.fine.has(k)) Q.push({ far: false, key: k, a: tx, b: tz, d }); }
    for (const e of [...this.fine.values()]) if (dist(e.tx, e.tz, TILE) > R + 70) this.dropFine(e); for (const e of [...this.far.values()]) if (!want.has('f' + e.key)) this.dropFar(e); if (this.coarse.size > 40) for (const [k, c] of this.coarse) if (!want.has('f' + k)) this.coarse.delete(k);
    Q.sort((a, b) => a.d - b.d || a.key - b.key); this.queue = Q; if (this.cur && !want.has((this.cur.far ? 'f' : 'n') + this.cur.key)) this.cancel();
  }
  cancel() { this.cur = null; }
  work(ms) { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (!this.cur) { let i = 0; while (i < this.queue.length && !this.queue[i].far && !this.store.peek(this.queue[i].a, this.queue[i].b)) i++; const j = this.queue[i]; if (!j) return false; this.queue.splice(i, 1); if ((j.far ? this.far : this.fine).has(j.key)) continue; const st = this.store; this.cur = { ...j, st, it: j.far ? this.farGen(j.a, j.b) : this.fineGen(st.peek(j.a, j.b)) }; } const c = this.cur, r = c.it.next(); if (r.done) { this.cur = null; if (c.st !== this.store) continue; const e = r.value; if (c.far) { this.far.set(e.key, e); this._ch = -1; } else { this.fine.set(e.key, e); this.setMask(e.tx, e.tz, 255); this.detail(e, true); this.changes++; } } } return true; }
  detail(e, force) { const d = hypot(max(0, e.T.x0 - this.x, this.x - e.T.x0 - TILE), max(0, e.T.z0 - this.z, this.z - e.T.z0 - TILE)), lod = d < 62 ? 0 : 1, g = e.mesh.geometry, u = g.userData; e.d = d; if (lod !== e.lod || force) { e.lod = lod; g.setIndex(lod ? u.far : u.near); g.setDrawRange(0, lod ? u.nF : u.nN); e.mesh.visible = true; } e.mesh.castShadow = d < 40; if (e.cols) { e.cols.count = d < 55 ? e.all : d < 125 ? e.main : e.face; e.cols.castShadow = d < 36; e.cols.visible = e.cols.count > 0; } }
  update(x, z) { this.x = x; this.z = z; for (const e of this.fine.values()) this.detail(e, false); if (this.changes !== this._ch) { this._ch = this.changes; for (const e of this.far.values()) { let all = true; for (let j = 0; j < 4 && all; j++) for (let i = 0; i < 4; i++) if (!this.fine.has(tkey(e.fx * 4 + i, e.fz * 4 + j))) { all = false; break; } e.mesh.visible = !all; } } }
}

// ---------------------------------------------------------------- angular rocks
// Convex polyhedron cut from a cube by random planes. Flat facets; closes itself.
export function cutRock(seed, planes, squash = [1, 1, 1], flatBottom = true) {
  const rnd = seeded(seed), S = 1.4; let faces = [[[-S, -S, S], [S, -S, S], [S, S, S], [-S, S, S]], [[S, -S, -S], [-S, -S, -S], [-S, S, -S], [S, S, -S]], [[S, -S, S], [S, -S, -S], [S, S, -S], [S, S, S]], [[-S, -S, -S], [-S, -S, S], [-S, S, S], [-S, S, -S]], [[-S, S, S], [S, S, S], [S, S, -S], [-S, S, -S]], [[-S, -S, -S], [S, -S, -S], [S, -S, S], [-S, -S, S]]];
  for (let i = 0; i < planes; i++) {
    const y = 1 - 2 * (i + .5) / planes, a = i * 2.39996 + rnd() * .9, k = sqrt(max(0, 1 - y * y)), n = [cos(a) * k + (rnd() - .5) * .4, y + (rnd() - .5) * .3, sin(a) * k + (rnd() - .5) * .4], l = hypot(...n), d = .72 + rnd() * .3; n.forEach((v, j) => n[j] = v / l);
    const cap = [], next = [], side = v => v[0] * n[0] + v[1] * n[1] + v[2] * n[2] - d;
    for (const f of faces) { const o = []; for (let j = 0; j < f.length; j++) { const u = f[j], v = f[(j + 1) % f.length], su = side(u), sv = side(v); if (su <= 0) o.push(u); if (su * sv < 0) { const t = su / (su - sv), c = [0, 1, 2].map(q => u[q] + (v[q] - u[q]) * t); o.push(c); cap.push(c); } } if (o.length > 2) next.push(o); }
    if (cap.length > 2) { const c = [0, 1, 2].map(q => cap.reduce((s, v) => s + v[q], 0) / cap.length), u = [cap[0][0] - c[0], cap[0][1] - c[1], cap[0][2] - c[2]], ul = hypot(...u) || 1; u.forEach((v, j) => u[j] = v / ul); const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], ang = v => atan2((v[0] - c[0]) * w[0] + (v[1] - c[1]) * w[1] + (v[2] - c[2]) * w[2], (v[0] - c[0]) * u[0] + (v[1] - c[1]) * u[1] + (v[2] - c[2]) * u[2]); cap.sort((A, B) => ang(A) - ang(B)); next.push(cap.filter((v, j) => { const q = cap[(j + 1) % cap.length]; return hypot(v[0] - q[0], v[1] - q[1], v[2] - q[2]) > 1e-4; })); }
    faces = next;
  }
  const P = [], N = [], U = [], A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (const f of faces) for (let j = 1; j < f.length - 1; j++) { const t = [f[0], f[j], f[j + 1]].map(v => [v[0] * squash[0], v[1] * squash[1], v[2] * squash[2]]); A.fromArray(t[0]); B.fromArray(t[1]).sub(A); C.fromArray(t[2]).sub(A); B.cross(C); if (B.lengthSq() < 1e-9) continue; B.normalize(); if (flatBottom && B.y < -.8) continue; for (const v of t) { P.push(...v); N.push(B.x, B.y, B.z); U.push(0, 0); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); return g;
}


// ---------------------------------------------------------------- water: one plane at -0.45 m that shows wherever the land dips under it
export function makeWater() {
  const g = new THREE.PlaneGeometry(900, 900, 1, 1); g.rotateX(-PI / 2); const m = new THREE.MeshStandardMaterial({ color: 0x0b1a1c, roughness: .05, metalness: 0, transparent: true, opacity: .86 });
  m.onBeforeCompile = sh => { Object.assign(sh.uniforms, { uSnowT: envUniforms.uSnowT, uT: envUniforms.uT, uRain: envUniforms.uRain });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vP = (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vP; uniform sampler2D uSnowT; uniform float uT, uRain;').replace('#include <normal_fragment_maps>', `vec2 n1 = texture2D(uSnowT, vP.xz * .055 + uT * vec2(.011, .006)).rg + texture2D(uSnowT, vP.zx * .13 - uT * vec2(.014, .009)).rg - 1.; n1 = n1 * .22 + (texture2D(uSnowT, vP.xz * .8 + uT * .15).rg - .5) * (.05 + uRain * .3) * smoothstep(40., 8., distance(cameraPosition, vP)); normal = normalize((viewMatrix * vec4(n1.x, 1., n1.y, 0.)).xyz);`); };
  m.customProgramCacheKey = () => 'water'; const w = new THREE.Mesh(g, m); w.position.y = -.45; w.name = 'water'; w.receiveShadow = true; w.renderOrder = 10; return w;
}
