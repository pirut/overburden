// Air and light: moods, sky dome, height fog shared by every material in the game, environment map,
// sun and moon with texel-snapped shadows, snowfall, ground haze and light shafts.
import * as THREE from 'three';
import { SUN_DIR, MOON_DIR, envUniforms } from './terrain.js';
import { clamp, lerp, smooth, seeded, BIOMES } from './worldgen.js';
import { MOODS as ALL, FALL, fallFor } from './biomes.js';

// ---------------------------------------------------------------- fog
// Three's fog chunk is replaced once, before anything compiles, so machines, guns, enemies and terrain
// all fade into the same air. The arrays below are shared by reference (cloneUniforms copies only THREE types).
// Materials that never receive these uniforms fall back to plain exponential fog.
export const fogU = { fogP: new Float32Array(4), fogSunDir: new Float32Array(3), fogSunCol: new Float32Array(3), fogCol: new Float32Array(3) }; // fogP = height falloff, max opacity, base height, on
export function installFog() {
  const C = THREE.ShaderChunk; if (C.fog_pars_vertex.includes('vFogRay')) return;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogRay;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n vFogDepth = -mvPosition.z; vFogRay = mvPosition.xyz * mat3(viewMatrix);\n#endif';
  C.fog_pars_fragment = /* glsl */`
  #ifdef USE_FOG
    uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogRay;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #else
      uniform float fogNear, fogFar;
    #endif
    uniform vec4 fogP; uniform vec3 fogSunDir, fogSunCol, fogCol;
    vec3 applyFog(vec3 c) {
      #ifdef FOG_EXP2
        if (fogP.w > .5) {
          float d = length(vFogRay); vec3 r = vFogRay / max(d, 1e-3); float cy = -(viewMatrix[3].xyz * mat3(viewMatrix)).y - fogP.z, k = fogP.x, dy = vFogRay.y * k;
          float od = fogDensity * d * exp(-k * max(cy, 0.)) * (abs(dy) > 1e-3 ? (1. - exp(-dy)) / dy : 1.), f = (1. - exp(-od)) * fogP.y, s = max(dot(r, fogSunDir), 0.);
          return mix(c, fogCol + fogSunCol * (pow(s, 4.) * .35 + pow(s, 22.) * .65), f);
        }
        return mix(c, fogColor, 1. - exp(-fogDensity * vFogDepth));
      #else
        return mix(c, fogColor, smoothstep(fogNear, fogFar, vFogDepth));
      #endif
    }
  #endif`;
  C.opaque_fragment += '\n#ifdef USE_FOG\n gl_FragColor.rgb = applyFog(gl_FragColor.rgb);\n #define FOG_DONE\n#endif\n'; // in linear light, before tone mapping
  C.fog_fragment = '#if defined(USE_FOG) && !defined(FOG_DONE)\n gl_FragColor.rgb = applyFog(gl_FragColor.rgb);\n#endif';
  const add = u => { for (const k in fogU) u[k] = { value: fogU[k] }; };
  add(THREE.UniformsLib.fog); for (const k in THREE.ShaderLib) if (THREE.ShaderLib[k].uniforms.fogColor) add(THREE.ShaderLib[k].uniforms);
}

// ---------------------------------------------------------------- moods
// Colours are linear light. moon 1 swaps the key light to the moon. cloud = [cover, softness, brightness].
const copyMood = m => { const o = {}; for (const k in m) o[k] = Array.isArray(m[k]) ? [...m[k]] : m[k]; return o; };

// ---------------------------------------------------------------- dome
const SKY_FRAG = /* glsl */`
  varying vec3 vDir; uniform vec3 zenith, mid, horizon, warm, cloudLit, cloudDark, fogTint, fogSunC, uDir; uniform vec3 cloud; uniform float disc, stars, aurora, uT, uMoonK, uEnv; uniform vec2 uWind; uniform sampler2D uMacro;
  float hash(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float dens(vec2 p) { float a = texture2D(uMacro, p * .11 + uWind * .06).r, b = texture2D(uMacro, p * .27 + uWind * .11 + .3).g, c = texture2D(uMacro, p * .9 + uWind * .16).a; return a * .56 + b * .30 + c * .14; }
  void main() {
    vec3 d = normalize(vDir); float y = d.y, h = max(y, 0.), sd = dot(d, uDir), az = clamp(.5 + .5 * dot(normalize(d.xz + 1e-5), normalize(uDir.xz)), 0., 1.); // clamped: a hair below zero makes pow() NaN and poisons the whole environment map
    float low = exp(-h * 5.5); vec3 c = mix(horizon, mid, smoothstep(0., .20, h)); c = mix(c, zenith, smoothstep(.12, .85, h));
    c += warm * (pow(az, 5.) * low * .30 + pow(max(sd, 0.), 10.) * .30 + pow(max(sd, 0.), 70.) * .55) * (uMoonK > .5 ? .5 : 1.);
    if (uEnv < .5) {
      if (stars > .01 && y > 0.) { vec3 g = d * 170.; vec3 id = floor(g); float s = hash(id); vec3 o = fract(g) - .5 - (vec3(hash(id + 7.), hash(id + 13.), hash(id + 29.)) - .5) * .5; float tw = .7 + .3 * sin(uT * (2. + s * 5.) + s * 40.); c += stars * smoothstep(.985, 1., s) * smoothstep(.34, .0, length(o)) * tw * vec3(.8, .92, 1.) * 1.6 * smoothstep(.02, .3, y); }
      float r = acos(clamp(sd, -1., 1.)); // sun: soft-edged disc with a corona. moon: small marked disc
      if (uMoonK < .5) c += disc * vec3(1., .72, .42) * (smoothstep(.0155, .0125, r) * 30. + exp(-r * 38.) * 3.2 + exp(-r * 9.) * .55); else c += disc * vec3(.75, .88, 1.) * (smoothstep(.0215, .0195, r) * (1.5 + 1.6 * texture2D(uMacro, d.xy * 6.).r) + exp(-r * 20.) * .22);
    }
    if (aurora > .01 && y > .03) { // curtains: a folded sheet sampled at rising altitudes
      vec3 au = vec3(0.); float jit = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))); for (int i = 0; i < 9; i++) { float t = (float(i) + jit) / 9.; vec2 q = d.xz / (y + .10) * (1. + t * .55); float fold = texture2D(uMacro, vec2(q.x * .10 + q.y * .03, q.y * .17) + vec2(uT * .0016, .2)).r * .84 + texture2D(uMacro, q * .33 - vec2(uT * .003, 0.)).g * .16, b0 = abs(fold - .50); float band = exp(-b0 * 34.) + .7 * exp(-abs(fold - .64) * 46.), ray = .35 + .65 * texture2D(uMacro, vec2(atan(d.z, d.x) * 2.2, .5 + uT * .0012)).a; au += band * ray * exp(-t * 2.4) * mix(vec3(.10, 1., .52), vec3(.06, .42, .85), t); }
      c += au * aurora * .10 * smoothstep(.03, .22, y) * smoothstep(1., .45, y);
    }
    if (uEnv < .5 && y > 0.) {
      vec2 p = d.xz / (y + .13) * 1.15; float fade = smoothstep(.0, .16, y), e = dens(p), cov = 1. - cloud.x; // main deck, lit from the sun side
      float a = smoothstep(cov - cloud.y * .5, cov + cloud.y, e), sh = clamp((e - dens(p + normalize(uDir.xz) * .20)) * 3.2 + .42, 0., 1.);
      vec3 cl = mix(cloudDark, cloudLit * mix(.42, 1., az * az), sh * (1. - a * .45)); cl += warm * pow(max(sd, 0.), 12.) * (1. - a) * 1.1; c = mix(c, cl, a * fade * cloud.z * .92);
      vec2 q = vec2(dot(d.xz, vec2(.8, .6)), dot(d.xz, vec2(-.6, .8)) * 2.1) / (y + .26); float ci = texture2D(uMacro, q * .13 - uWind * .02).b * (texture2D(uMacro, q * .31 + .3).a * .7 + texture2D(uMacro, q * .83 + .6).b * .3); // high streaks
      c += cloudLit * smoothstep(.22, .62, ci) * .30 * (1. - a) * smoothstep(.04, .3, y) * (.25 + .75 * az);
    }
    vec3 ft = fogTint + fogSunC * (pow(max(sd, 0.), 4.) * .35 + pow(max(sd, 0.), 22.) * .65); c = mix(c, ft, exp(-max(y, 0.) * 14.) * .85); { float a0 = atan(d.z, d.x); for (int i = 0; i < 3; i++) { float fi = float(i), h1 = (.016 + .040 * texture2D(uMacro, vec2(a0 * (.35 + fi * .12) / 1.5708 + fi * .37, .13 + fi * .21)).r + .012 * texture2D(uMacro, vec2(a0 * (1.6 + fi * .4) / 1.5708, .6 + fi * .1)).b) * (1.32 - fi * .33) - .012; float m = smoothstep(.0018, -.0018, y - h1); c = mix(c, mix(c, ft * (.86 - fi * .10), .42 + fi * .16), m); } } if (y < 0.) c = mix(ft, ft * vec3(.55, .52, .50), smoothstep(0., -.35, y));
    gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function createSky(G, tex) {
  const scene = G.scene, renderer = G.renderer, Q = () => G.cfg.QUALITY[G.settings.quality] ?? G.cfg.QUALITY.high, ultra = G.settings.quality === 'low' ? .5 : 1;
  // The sky is a blend twice over: across moods in time, and across biomes in space.
  const LIST = BIOMES.map(id => ALL[id]), wts = new Float32Array(BIOMES.length); wts[0] = 1; let fall = FALL.frost, biome = 'frost', fallK = 1, fromMood = 'dawn';
  const cur = copyMood(ALL.frost.dawn), mixA = copyMood(ALL.frost.dawn), mixB = copyMood(ALL.frost.dawn);
  const over = (out, mood) => { for (const k in out) { if (Array.isArray(out[k])) out[k].fill(0); else out[k] = 0; } for (let b = 0; b < LIST.length; b++) { const w = wts[b]; if (w < .002) continue; const m = LIST[b][mood]; for (const k in out) { const v = m[k]; if (Array.isArray(v)) for (let i = 0; i < v.length; i++) out[k][i] += v[i] * w; else out[k] += v * w; } } };
  const blend = k => { over(mixA, fromMood); over(mixB, name); for (const q in cur) { const a = mixA[q], c = mixB[q]; if (Array.isArray(a)) for (let i = 0; i < a.length; i++) cur[q][i] = lerp(a[i], c[i], k); else cur[q] = lerp(a, c, k); } };
  renderer.domElement.addEventListener('webglcontextrestored', () => { envDirty = true; });
  let name = 'dawn', t = 1, dur = 1, clock = 0, envAge = 0, envDirty = true, dirA = SUN_DIR, dirB = SUN_DIR;
  const dir = SUN_DIR.clone(), wind = new THREE.Vector3(2, 0, 1.2), off = new THREE.Vector3(), flow = envUniforms.uFlow.value, W = new THREE.Vector2(.848, .53);

  // --- dome
  const V3 = () => ({ value: new THREE.Vector3() });
  const skyU = { zenith: V3(), mid: V3(), horizon: V3(), warm: V3(), cloudLit: V3(), cloudDark: V3(), fogTint: V3(), fogSunC: V3(), cloud: V3(), uDir: { value: dir }, disc: { value: 1 }, stars: { value: 0 }, aurora: { value: 0 }, uT: { value: 0 }, uMoonK: { value: 0 }, uEnv: { value: 0 }, uWind: { value: new THREE.Vector2() }, uMacro: { value: tex.macro } };
  const skyMat = (env) => new THREE.ShaderMaterial({ uniforms: { ...skyU, uEnv: { value: env } }, side: THREE.BackSide, depthWrite: false, depthTest: !env, fog: false, toneMapped: !env,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; gl_Position.z *= .99999; }', fragmentShader: SKY_FRAG });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(860, 40, 24), skyMat(0)); dome.frustumCulled = false; dome.renderOrder = 1000; dome.name = 'sky'; dome.matrixAutoUpdate = false; dome.userData.sky = true; scene.add(dome); // drawn last among opaques: only uncovered pixels pay

  // --- environment map, re-filtered from a tiny cube into the same target so materials never recompile
  const envScene = new THREE.Scene(), cubeRT = new THREE.WebGLCubeRenderTarget(64, { type: THREE.HalfFloatType, generateMipmaps: false }), cube = new THREE.CubeCamera(.1, 200, cubeRT), pmrem = new THREE.PMREMGenerator(renderer); let envRT = null;
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), skyMat(1)));
  function bakeEnv() {
    const auto = renderer.shadowMap.autoUpdate, tm = renderer.toneMapping; renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping;
    cube.update(renderer, envScene); envRT = pmrem.fromCubemap(cubeRT.texture, envRT);
    renderer.shadowMap.autoUpdate = auto; renderer.toneMapping = tm; if (scene.environment !== envRT.texture) { scene.environment = envRT.texture; G.vmScene.environment = envRT.texture; }
  }

  // --- key light, bounce, gun light
  const sun = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1), gun = new THREE.DirectionalLight(0xffffff, 1), gunFill = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(Q().shadow); sun.shadow.bias = -.0004; sun.shadow.normalBias = .035; sun.name = 'sun'; const sc = sun.shadow.camera; sc.near = 1; sc.far = 260;
  scene.add(sun, sun.target, hemi); G.vmScene.add(gun, gun.target, gunFill);
  scene.fog = new THREE.FogExp2(0x000000, .005); scene.background = null; fogU.fogP[3] = 1;

  let box = 0; const L = { right: new THREE.Vector3(), up: new THREE.Vector3(), c: new THREE.Vector3(), f: new THREE.Vector3() }, Y = new THREE.Vector3(0, 1, 0);
  function aimShadow() {
    const cam = G.camera, k = G.director?.t ?? 0, foc = G.director?.focus ?? cam.position; L.f.set(0, 0, -1).applyQuaternion(cam.quaternion); const fl = Math.hypot(L.f.x, L.f.z) || 1, h = Math.max(0, cam.position.y);
    // First person: a 52 m box pushed ahead of the eye. Overhead: grows with height in fixed steps so zooming never shimmers.
    const want = k > .02 || h > 12 ? Math.min(150, 40 + Math.ceil(h * 1.55 / 12) * 12) : 52, ahead = want === 52 ? 15 : 0; if (Math.abs(want - box) > .5) { box = want; sc.left = sc.bottom = -box / 2; sc.right = sc.top = box / 2; sc.updateProjectionMatrix(); }
    L.c.set(foc.x + L.f.x / fl * ahead, 0, foc.z + L.f.z / fl * ahead); L.c.y = G.world?.heightAt ? Math.min(12, G.world.heightAt(foc.x, foc.z)) : 0; if (G.state.mode === 'menu') L.c.set(cam.position.x * .45, 0, cam.position.z * .45);
    L.right.crossVectors(Y, dir).normalize(); L.up.crossVectors(dir, L.right); const px = box / sun.shadow.mapSize.x, a = Math.round(L.c.dot(L.right) / px) * px, b = Math.round(L.c.dot(L.up) / px) * px, c = L.c.dot(dir);
    sun.target.position.set(0, 0, 0).addScaledVector(L.right, a).addScaledVector(L.up, b).addScaledVector(dir, c); sun.position.copy(sun.target.position).addScaledVector(dir, 130); sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
  }

  let dryT = 0, seat = null, lamp = 0; const indoors = [], WARM = new THREE.Color(1, .80, .56);
  // --- snowfall: every flake is a quad wrapped around the camera on the GPU
  const FL = Math.round(6400 * Q().particles * ultra), snowG = new THREE.InstancedBufferGeometry(), rnd = seeded(9), seeds = new Float32Array(FL * 4).map(rnd); snowG.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); snowG.setIndex([0, 1, 2, 0, 2, 3]); snowG.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  const snowU = { uOff: { value: off }, uVel: V3(), uBox: V3(), uCol: V3(), uSunC: V3(), uDir: { value: dir }, uT: skyU.uT, uA: { value: 1 }, uSize: { value: .02 }, uPt: { value: new THREE.Vector4(1, .3, 1, 1) }, uDry: { value: new THREE.Vector4(0, 0, 1, 0) }, uDryH: { value: new THREE.Vector4(0, 0, 0, 0) } }; // dry: the house you are in or next to, x z cos sin, and half its depth, half its width, floor and ceiling
  const snow = new THREE.Mesh(snowG, new THREE.ShaderMaterial({ uniforms: snowU, transparent: true, depthWrite: false, fog: false, vertexShader: /* glsl */`
    attribute vec4 seed; uniform vec3 uOff, uVel, uBox; uniform float uT, uSize, uA; uniform vec4 uPt, uDry, uDryH; varying vec2 vQ; varying float vA; varying vec3 vRay;
    void main() { vec3 p = seed.xyz * uBox + uOff * (.75 + .5 * seed.w); p.xz += vec2(sin(uT * (1. + seed.w) + seed.x * 40.), cos(uT * (.8 + seed.y) + seed.z * 40.)) * .22 * step(uPt.y, 2.); p = mod(p - cameraPosition, uBox) - uBox * .5; vRay = p; float d = length(p);
      vec4 v = viewMatrix * vec4(p + cameraPosition, 1.); vec3 vel = mat3(viewMatrix) * uVel; float sp = length(vel.xy), s = uSize * uPt.x * (.55 + .9 * seed.w) * (1. + d * .045); vec2 ax = sp > .001 ? vel.xy / sp : vec2(0., 1.);
      v.xy += ax * position.y * s * (1. + sp * uPt.y) + vec2(ax.y, -ax.x) * position.x * s * uPt.w * mix(1., .55, smoothstep(3., 10., sp)); vQ = position.xy; vA = uA * smoothstep(.35, 1.6, d) * smoothstep(uBox.x * .5, uBox.x * .3, d) * smoothstep(-.02, .4, p.y + cameraPosition.y); gl_Position = projectionMatrix * v; { vec3 q = p + cameraPosition; vec2 e = q.xz - uDry.xy, l = abs(vec2(e.x * uDry.z - e.y * uDry.w, e.x * uDry.w + e.y * uDry.z)); if (l.x < uDryH.x && l.y < uDryH.y && q.y > uDryH.z && q.y < uDryH.w) vA = 0.; } if (vA < .01) gl_Position = vec4(0., 0., 9., 1.); }`,
    fragmentShader: /* glsl */`varying vec2 vQ; varying float vA; varying vec3 vRay; uniform vec3 uCol, uSunC, uDir; void main() { float a = smoothstep(1., .15, length(vQ)) * vA; float s = pow(max(dot(normalize(vRay), uDir), 0.), 6.); gl_FragColor = vec4(uCol + uSunC * s, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })); snow.frustumCulled = false; snow.renderOrder = 60; snow.name = 'snowfall'; snow.userData.noAO = true; scene.add(snow);

  // --- shafts between the sun-side rim and the floor, and low haze banks sliding downwind. One material, two instanced draws.
  const cardMat = (kind) => new THREE.ShaderMaterial({ uniforms: { uCol: V3(), uA: { value: 0 }, uT: skyU.uT, uMacro: { value: tex.macro }, uDir: { value: dir }, uFl: { value: flow }, uAt: { value: new THREE.Vector2() } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: kind ? THREE.NormalBlending : THREE.AdditiveBlending,
    vertexShader: kind ? /* glsl */`attribute vec4 inst; uniform vec2 uFl, uAt; varying vec2 vU; varying float vA, vS; void main() { vU = uv; vS = inst.w; vec2 c = mod(inst.xy + uFl * .57 - uAt + 95., 190.) - 95.; vec3 to = cameraPosition - vec3(c.x + uAt.x, 0., c.y + uAt.y); float d = length(to.xz); vec2 r = vec2(to.z, -to.x) / max(d, .1); float len = 26. * inst.z, hh = 5.5 * inst.z;
        vec3 p = vec3(c.x + r.x * position.x * len, position.y * hh + hh * .42, c.y + r.y * position.x * len); vA = smoothstep(7., 24., d) * smoothstep(95., 70., length(c)); c += uAt; to = cameraPosition - vec3(c.x, 0., c.y); r = vec2(to.z, -to.x) / max(length(to.xz), .1); p = vec3(c.x + r.x * position.x * len, position.y * hh + hh * .42, c.y + r.y * position.x * len); vA *= 1. * smoothstep(20., 9., cameraPosition.y); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`
      : /* glsl */`attribute vec4 inst; uniform vec3 uDir; varying vec2 vU; varying float vA, vS; void main() { vU = uv; vS = inst.w; vec3 side = normalize(cross(uDir, vec3(0., 1., 0.))), top = vec3(uDir.x, 0., uDir.z) / length(uDir.xz) * 71. + side * inst.x + vec3(0., inst.y, 0.); float len = top.y / uDir.y;
        vec3 p = top - uDir * (1. - uv.y) * len, toC = cameraPosition - p, w = normalize(cross(uDir, toC)); p += w * position.x * inst.z; vec3 v = normalize(-toC); float k = dot(v, uDir); vA = smoothstep(.15, .7, k) * smoothstep(.985, .86, k) * smoothstep(2., 12., length(toC)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: kind ? /* glsl */`varying vec2 vU; varying float vA, vS; uniform vec3 uCol; uniform float uA, uT; uniform sampler2D uMacro; void main() { vec2 q = vU * 2. - 1.; float n = texture2D(uMacro, vec2(vU.x * .45 + vS - uT * .006, vU.y * .22 + vS * 3.)).r * .65 + texture2D(uMacro, vec2(vU.x * 1.1 + vS - uT * .013, vU.y * .5)).a * .35; float a = smoothstep(.30, .85, n) * smoothstep(1., .25, abs(q.x)) * smoothstep(1., -.35, q.y) * smoothstep(-1., -.45, q.y); gl_FragColor = vec4(uCol, a * uA * vA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` : /* glsl */`varying vec2 vU; varying float vA, vS; uniform vec3 uCol; uniform float uA, uT; uniform sampler2D uMacro; void main() { float x = vU.x * 2. - 1., n = texture2D(uMacro, vec2(vU.x * .55 + vS + uT * .0012, vS * 7.)).r * .6 + texture2D(uMacro, vec2(vU.x * 1.7 + vS * 3. - uT * .0017, vS)).g * .4, dust = .7 + .3 * texture2D(uMacro, vec2(vU.x * .8 + vS + uT * .008, vU.y * .5 + uT * .005)).a; float a = pow(1. - x * x, 1.5) * smoothstep(0., .5, vU.y) * smoothstep(1., .6, vU.y) * smoothstep(.40, .78, n) * dust; gl_FragColor = vec4(uCol * a * uA * vA, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const cards = (kind, list) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('inst', new THREE.InstancedBufferAttribute(new Float32Array(list.flat()), 4)); const m = new THREE.Mesh(g, cardMat(kind)); m.frustumCulled = false; m.renderOrder = kind ? 40 : 45; m.name = kind ? 'haze' : 'shafts'; m.userData.noAO = true; scene.add(m); return m; };
  const shafts = cards(0, [...Array(7)].map((_, i) => [(i - 3) * 15 + (rnd() - .5) * 8, 17 + rnd() * 12, 15 + rnd() * 9, rnd()])), haze = cards(1, [...Array(12)].map(() => [rnd() * 190, rnd() * 190, .7 + rnd() * .7, rnd()]));

  // --- blending
  const setV = (u, a) => u.value.set(a[0], a[1], a[2]);
  function apply() {
    const m = cur, flip = dirA !== dirB, k = t < .5 ? 0 : 1, d = flip ? (k ? dirB : dirA) : dirB, dip = flip ? Math.pow(Math.abs(1 - 2 * t), .7) : 1; dir.copy(d); const moon = d === MOON_DIR ? 1 : 0;
    for (const key of ['zenith', 'mid', 'horizon', 'warm', 'cloudLit', 'cloudDark', 'cloud']) setV(skyU[key], m[key]); setV(skyU.fogTint, m.fog); setV(skyU.fogSunC, m.fogSun); skyU.disc.value = m.disc * dip; skyU.stars.value = m.stars; skyU.aurora.value = m.aurora; skyU.uMoonK.value = moon;
    sun.color.setRGB(...m.key); sun.intensity = m.keyI * dip; hemi.color.setRGB(...m.hemiUp); hemi.groundColor.setRGB(...m.hemiDn); hemi.intensity = m.hemiI; scene.environmentIntensity = m.env; G.vmScene.environmentIntensity = m.env; gunFill.color.copy(hemi.color); gunFill.groundColor.copy(hemi.groundColor); gunFill.intensity = m.hemiI;
    scene.fog.density = m.fogD; scene.fog.color.setRGB(...m.fog); fogU.fogP[0] = m.fogK; fogU.fogP[1] = m.fogMax; fogU.fogP[2] = 0; fogU.fogCol.set(m.fog); fogU.fogSunCol.set(m.fogSun); dir.toArray(fogU.fogSunDir);
    envUniforms.uMoon.value = moon; envUniforms.uSunW.value.copy(dir); envUniforms.uDrift.value = m.drift; envUniforms.uCover.value = m.cover; envUniforms.uLampOn.value = m.lamps; envUniforms.uSparkle.value = m.keyI * dip * .5;
    const amb = m.hemiI; const ti = fall.tint; setV(snowU.uCol, m.hemiUp.map((v, i) => (v * amb * 1.35 + m.key[i] * m.keyI * .06) * ti[i])); setV(snowU.uSunC, m.key.map((v, i) => v * m.keyI * .16 * ti[i])); envUniforms.uRain.value = fall.rain ? Math.min(1, m.snow * 1.2) * fallK : 0; const G4 = envUniforms.uHereB.value; G4.x = wts[1] * .55 + wts[3] * .6 + wts[6] * .5; G4.y = wts[5]; setV(haze.material.uniforms.uCol, m.fog.map((v, i) => v * 1.25 + m.key[i] * m.keyI * .008)); haze.material.uniforms.uA.value = .30 * m.haze; setV(shafts.material.uniforms.uCol, [1, .60, .30]); shafts.material.uniforms.uA.value = .20 * m.shafts * dip; 
  }
  const goal = new Float32Array(wts.length); goal[0] = 1; let moved = 0; const shade = { v: 1, to: 1, n: 0 }, qv = new THREE.Quaternion(), qi = new THREE.Quaternion(), e = new THREE.Euler(), eye = new THREE.Vector3();
  const S = {
    sun, wind, dir, get mood() { return name; }, get params() { return cur; }, get where() { return biome; }, lit: null, dome,
    // A new world or a new place: weights per biome, light directions already aimed by aimLights.
    settle(w) { wts.set(w); name = fromMood = 'dawn'; t = 1; dirA = dirB = SUN_DIR; S.pickFall(1); blend(1); apply(); envDirty = true; moved = 0; },
    follow(w) { let d = 0; for (let i = 0; i < wts.length; i++) d = Math.max(d, Math.abs(w[i] - goal[i])); if (d > .004) { goal.set(w); moved = 1; } },
    pickFall(snap) { let b = 0; for (let i = 1; i < wts.length; i++) if (wts[i] > wts[b]) b = i; const f = fallFor(BIOMES[b], name); if (f !== fall && !snap && fallK > .02) return; biome = BIOMES[b]; fall = f; snowU.uPt.value.set(...f.p); },
    setMood(n, sec = 6) {
      if (!ALL.frost[n]) return; if (n === name && sec > 0) return; const mid = t < 1 && dirA !== dirB; fromMood = t < .5 ? fromMood : name; if (t < 1 && t >= .5 || t === 1) fromMood = name;
      dirA = mid && t < .5 ? dirA : dirB; name = n; dirB = ALL.frost[n].moon ? MOON_DIR : SUN_DIR; t = sec > 0 ? 0 : 1; dur = Math.max(.01, sec); if (t === 1) { dirA = dirB; fromMood = n; S.pickFall(1); blend(1); apply(); envDirty = true; }
    },
    update(dt) {
      clock += dt;
      if (t < 1 || moved) { // moods over `dur`, biomes eased over about two seconds as you cross a border
        if (t < 1) t = Math.min(1, t + dt / dur); if (moved) { let d = 0; const q = 1 - Math.exp(-dt * 1.6); for (let i = 0; i < wts.length; i++) { wts[i] += (goal[i] - wts[i]) * q; d = Math.max(d, Math.abs(goal[i] - wts[i])); } if (d < .003) { wts.set(goal); moved = 0; } }
        blend(t * t * (3 - 2 * t)); apply(); envAge += dt; if (envAge > .4 || t === 1 && !moved) { envAge = 0; envDirty = true; } if (t === 1) { dirA = dirB; fromMood = name; } }
      S.pickFall(0); const same = fallFor(BIOMES[wts.indexOf(Math.max(...wts))], name) === fall; fallK += ((same ? 1 : 0) - fallK) * Math.min(1, dt * 2.5);
      const gust = 1 + .35 * Math.sin(clock * .43) * Math.sin(clock * .19 + 1) + .15 * Math.sin(clock * 1.7), w = cur.wind * gust; wind.set(W.x * w, 0, W.y * w);
      flow.x += w * dt * 1.6; flow.y += w * dt * .4; flow.x %= 1000; flow.y %= 1000; skyU.uT.value = clock % 3600; skyU.uWind.value.addScaledVector(W, (.4 + w * .12) * dt * .05);
      if ((dryT -= dt) < 0) { dryT = .4; const c = G.camera.position; indoors.length = 0; let h = null, d = 1e9; for (const q of G.world?.houses?.(c.x, c.z, 15, indoors) ?? []) if (q.open || q.palace) { const l = Math.hypot(q.x - c.x, q.z - c.z); if (l < d) { d = l; h = q; } } if (h) { snowU.uDry.value.set(h.x, h.z, h.C, h.S); h.palace ? snowU.uDryH.value.set(9, 10.8, h.y, h.y + 14) : snowU.uDryH.value.set(3.7, 4.9, h.y, h.y + 6.3); } else snowU.uDryH.value.set(0, 0, 0, 0); seat = h?.palace ? h : null; }
      { // in the palace the lamps light people and guns as well: its walls do that for themselves (KIND.ROOM), these need a brighter, warmer sky
        const c = G.camera.position, a = seat ? c.x - seat.x : 0, b = seat ? c.z - seat.z : 0, inside = seat && Math.abs(a * seat.C - b * seat.S) < 8.8 && Math.abs(a * seat.S + b * seat.C) < 10.6 && c.y > seat.y + 2.4 && c.y < seat.y + 13.8 ? 1 : 0, was = lamp; lamp += (inside - lamp) * Math.min(1, dt * 4); if (lamp < .004 && !inside) lamp = 0;
        if (lamp > 0 || was > 0) for (const l of [hemi, gunFill]) { l.color.setRGB(...cur.hemiUp).lerp(WARM, lamp * .8); l.groundColor.setRGB(...cur.hemiDn).lerp(WARM, lamp * .4); l.intensity = cur.hemiI + lamp * 1.5; }
      }
      off.x += wind.x * dt; off.z += wind.z * dt; const fs = fall.p[2] + w * (fall.rain ? .1 : fall === FALL.frost ? .1 : .02); off.y -= fs * dt; if (off.lengthSq() > 4e8) off.set(0, 0, 0); snowU.uVel.value.set(wind.x, -fs, wind.z); const tact = G.director?.t ?? 0, span = lerp(26, 60, tact); snowU.uBox.value.set(span, lerp(18, 46, tact), span); snowU.uSize.value = lerp(.0165, .034, tact); snowU.uA.value = lerp(.35 + cur.snow * .5, .5, tact) * fall.a * fallK; const fo = G.director?.focus; if (fo) haze.material.uniforms.uAt.value.set(tact > .5 ? fo.x : G.camera.position.x, tact > .5 ? fo.z : G.camera.position.z); envUniforms.uT.value = clock % 3600; snowG.instanceCount = Math.round(FL * Math.min(1, cur.snow) * lerp(1, .55, tact));
      haze.visible = tact < .5; shafts.visible = cur.shafts > .02 && G.camera.position.lengthSq() < 9000;
      if (envDirty) { envDirty = false; bakeEnv(); }
      aimShadow(); dome.updateMatrixWorld();
      // Gun light: same sun seen from the gun's own space, dimmed when something stands between the eye and the sun.
      const cam = G.camera; qv.copy(cam.quaternion).multiply(qi.copy(G.vmCamera.quaternion).invert()); e.setFromQuaternion(qv, 'XYZ'); G.vmScene.environmentRotation.set(-e.x, -e.y, -e.z, 'XYZ'); gun.position.copy(dir).applyQuaternion(qv.invert()).multiplyScalar(4); gun.color.copy(sun.color);
      if (++shade.n % 7 === 0) { eye.copy(cam.position); shade.to = S.lit ? S.lit(eye, dir.y > .5) : 1; if (shade.to > .1 && (G.world?.raycast?.(eye, dir, 60) || G.factory?.raycast?.(eye, dir, 30))) shade.to = .06; }
      shade.v += (shade.to - shade.v) * Math.min(1, dt * 9); gun.intensity = sun.intensity * shade.v * .5; // the view model adds its own self-shadowed half
    },
  };
  apply(); return S;
}
