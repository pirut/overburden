// Draws the factory: every building, belt item, wire, ghost, lamp and damage state.
//
// One InstancedMesh per building model and level of detail. Moving parts are posed in the vertex shader
// from four numbers per instance (iA), and lights, heat, damage and power from four more (iB), so a whole
// machine is one draw and an animated one costs eight floats a frame. Matrices are written only when a
// building appears, turns, or enters or leaves view. Shadows use the far models in their own pass.
//
// Additions to the contract:
//   preload()             builds every model now instead of on first use (called once at boot)
//   setNight(v|null)      force lamp level 0..1, null = follow the world
//   stats                 {calls, tris, ents, items, ms}
import * as THREE from 'three';
import { hullMaterial } from './kit.js';
import { buildModel, rigUniforms, labGlass, ARM, GUN } from './buildingmodels.js';
import { CANNON } from './bigmodels.js';
import { buildItem } from './itemmodels.js';

const PI = Math.PI, HP = PI / 2, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, smooth = x => x * x * (3 - 2 * x);
const OFF = 0, GOOD = 1, LOW = 2, BAD = 3; // status light codes
const FAR = { core: 60, belt: 15, beltL: 15, beltR: 15, splitter: 17, tunnel: 17, inserter: 19, chest: 19, pole: 24, wallcore: 22, wallarm: 22, bastcore: 22, bastarm: 22, bagcore: 20, bagarm: 20, razcore: 18, razarm: 18, locker: 18, lamp: 24, radio: 34, motorpool: 40, pump: 34, refinery: 40, hall: 46, turbine: 36, pylon: 40, warehouse: 34, terminal: 48, depot: 46, station: 52, cannon: 30, howitzer: 60, cbradar: 40, cram: 32, solar: 30, dronehub: 34, workbench: 22, flak: 30, helipad: 40 }; // metres at which the light model takes over (default 26)
const HOLO = new THREE.Color(.42, .80, 1), LINE = new THREE.Color(.16, .60, 1), BADC = new THREE.Color(1, .13, .06);

// ---- shaders ----------------------------------------------------------------------------------------------
const RIG = /* glsl */`
  attribute vec4 aExt, iA, iB; uniform vec4 uJP[8], uJA[8], uJC[8];
  void rig(inout vec3 p, inout vec3 n) {
    int j = int(aExt.y + .5);
    for (int i = 0; i < 5; i++) {
      if (j == 0) break; vec4 P = uJP[j], A = uJA[j]; float v = dot(iA, uJC[j]);
      if (A.w < .5) { float c = cos(v), s = sin(v); vec3 a = A.xyz, q = p - P.xyz; p = P.xyz + q * c + cross(a, q) * s + a * dot(a, q) * (1. - c); n = n * c + cross(a, n) * s + a * dot(a, n) * (1. - c); }
      else p += A.xyz * (A.w < 1.5 ? v : A.w < 2.5 ? sin(v) : max(v, 0.));
      j = int(P.w + .5);
    }
  }`;
const U = { uT: { value: 0 }, uScroll: { value: 0 }, uNight: { value: 0 } };
function machineMaterial(type, opts) {
  const mt = hullMaterial({ snow: true, unique: true, scale: 1.5, ...opts }), kit = mt.onBeforeCompile, rig = rigUniforms(type);
  mt.onBeforeCompile = (sh, r) => {
    kit(sh, r); Object.assign(sh.uniforms, rig, U); const swap = (k, a, b) => { if (!sh[k].includes(a)) console.warn('[factoryview] shader hook missing:', a.slice(0, 40)); sh[k] = sh[k].replace(a, b); };
    swap('vertexShader', 'void main() {', RIG + ' uniform float uScroll; varying vec4 vExt, vI; varying float vSeed;\nvoid main() {');
    swap('vertexShader', '#include <beginnormal_vertex>', 'vec3 rigP = position, rigN = normal; rig(rigP, rigN); vec3 objectNormal = rigN;');
    swap('vertexShader', '#include <begin_vertex>', `vec3 transformed = rigP; vExt = aExt; vI = iB; vSeed = 0.;
      #ifdef USE_INSTANCING
        vSeed = fract(instanceMatrix[3].x * .37 + instanceMatrix[3].z * .61);
      #endif
      if (aExt.x > 5.5 && aExt.x < 6.5) vExt.z -= uScroll * (1. - 2. * iA.x);`);
    swap('vertexShader', 'vec3 wn = normal;', 'vec3 wn = rigN;');
    swap('fragmentShader', 'void main() {', 'uniform float uT, uNight; varying vec4 vExt, vI; varying float vSeed; float gCh, gBurn;\nvoid main() {');
    swap('fragmentShader', 'diffuseColor.rgb = mix(base, vec3(0.02), glowing);', /* glsl */`
      diffuseColor.rgb = mix(mix(base, paint, hSnow * step(.5, vExt.y) * .75), vec3(0.02), glowing); gCh = floor(vExt.x + .5); gBurn = 0.;
      if (gCh == 6.) { // moving belt: rubber with chevron cleats, one pale arrow per tile
        float av = abs(vExt.w), w = vExt.z * 6. + av * .95, aw = fwidth(w), f = abs(fract(w) - .5) * 2., ridge = mix(smoothstep(.5 - aw, .5 + aw + .12, f), .45, clamp(aw * 1.6 - .5, 0., 1.));
        vec3 rub = mix(vec3(.014, .015, .017), vec3(.062, .064, .067), ridge) * (.7 + .6 * nz.r); rub = mix(rub, vec3(.11, .095, .075), smoothstep(.45, .8, nf.r) * .3);
        float m = fract(vExt.z + av * .2) - .5, am = fwidth(vExt.z + av * .2), mark = smoothstep(.055 + am, .055 - am * .2, abs(m)) * smoothstep(.56, .5, av); rub = mix(rub, vec3(.62, .30, .10), mark * .62 * (.55 + .45 * nf.b));
        diffuseColor.rgb = rub * (1. - .45 * smoothstep(.86, 1., av)); hH = ridge * 1.6; hWear = 0.; hSnow = 0.;
      } else { float d = fract(vI.z), s = smoothstep(.2, 1., d); gBurn = smoothstep(.95 - s * .72, 1.12 - s * .62, nz.a * .62 + nz.r * .3 + nf.r * .34) * step(.001, s); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.022, .019, .017), gBurn * .9); hH -= gBurn * .5; }`);
    swap('fragmentShader', 'roughnessFactor = mix(roughnessFactor, .85, hSnow);', 'roughnessFactor = mix(roughnessFactor, .85, max(hSnow, gBurn));');
    swap('fragmentShader', 'metalnessFactor *= 1. - hSnow;', 'metalnessFactor *= 1. - max(hSnow, gBurn * .7);');
    swap('fragmentShader', 'totalEmissiveRadiance = vColor.rgb * vSurf.z * uGlow + vec3(1., .85, .7) * uFlash;', /* glsl */`
      { vec3 em = vColor.rgb * vSurf.z, amber = vec3(1., .40, .03); float P = vI.w, H = vI.y, st = vI.x;
        if (vSurf.z > .001) {
          if (gCh < .5) em = mix(amber * vSurf.z * .55, em, smoothstep(.55, .95, P)) * smoothstep(.01, .12, P) * (P > .95 ? 1. : .55 + .45 * step(.22, fract(sin(floor(uT * 12.) + vSeed * 57.) * 43758.5)));
          else if (gCh < 1.5) em = vSurf.z * (st < .5 ? vec3(0.) : st < 1.5 ? vec3(.16, 1., .42) : st < 2.5 ? amber * (.75 + .45 * sin(uT * 5. + vSeed * 9.)) : vec3(1.5, .06, .03) * step(.45, fract(uT * 1.25 + vSeed)));
          else if (gCh < 2.5) em *= H * (.84 + .16 * sin(uT * 9. + vOP.y * 13. + vSeed * 20.));
          else if (gCh < 3.5) em *= uNight * P;
          else if (gCh < 4.5) em *= .88 + .12 * sin(uT * 2.4 + vOP.y * 3.);
          else if (gCh < 5.5) em *= H * (.72 + .28 * sin(uT * 37. + vOP.y * 11.));
          else if (gCh > 6.5) em *= step(vExt.z, H);
        }
        float d = fract(vI.z), ember = smoothstep(.68, .97, d) * smoothstep(.03, .0, abs(nf.r - .5)) * smoothstep(.5, .72, nz.r) * gBurn; em += vec3(1.8, .38, .04) * ember * (.6 + .4 * sin(uT * 6. + vOP.x * 9.));
        totalEmissiveRadiance = em * uGlow + vec3(1., .3, .18) * floor(vI.z) * .07; }`);
  };
  mt.customProgramCacheKey = () => 'overburden-machine'; return mt;
}
function machineDepth(type) {
  const mt = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), rig = rigUniforms(type);
  mt.onBeforeCompile = sh => { Object.assign(sh.uniforms, rig); sh.vertexShader = sh.vertexShader.replace('void main() {', RIG + '\nvoid main() {').replace('#include <begin_vertex>', 'vec3 rigP = position, rigN = vec3(0., 1., 0.); rig(rigP, rigN); vec3 transformed = rigP;'); };
  mt.customProgramCacheKey = () => 'overburden-machine-depth'; return mt;
}
const HOLO_VS = RIG + /* glsl */`
  varying vec3 vN, vV, vW; varying float vOk, vE; attribute vec4 aSurf;
  void main() { vec3 p = position, n = normal; rig(p, n); vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * n); vV = cameraPosition - w.xyz; vOk = iB.x; vE = aSurf.z + step(1.5, dot(color, vec3(1.)) ) * .0; gl_Position = projectionMatrix * viewMatrix * w; }`;
const HOLO_FS = /* glsl */`
  uniform float uT; uniform vec3 uGood, uBad; varying vec3 vN, vV, vW; varying float vOk, vE;
  void main() { vec3 n = normalize(vN), v = normalize(vV), c = mix(uBad, uGood, vOk); float f = pow(1. - abs(dot(n, v)), 2.2), up = .5 + .5 * n.y, scan = .5 + .5 * sin(vW.y * 46. - uT * 5.), band = smoothstep(.93, 1., fract(vW.y * .35 - uT * .45));
    float a = .52 + .12 * up + f * .6 + band * .3; a *= .84 + .16 * scan; vec3 deep = c * c * mix(.55, 1., up); gl_FragColor = vec4(mix(deep * .5, mix(c, vec3(1.), .45) * 1.5, clamp(f * 1.25 + band * .7 + step(.01, vE) * .6, 0., 1.)), min(a, .94));
    #include <colorspace_fragment>
  }`;
// Flat overlays: tiles, rings, arrows, the build grid. iA = colour + alpha, iB = shape, width, depth, parameter.
const FLAT_VS = `attribute vec4 iA, iB; varying vec4 vC, vS; varying vec2 vP; varying vec3 vW; void main() { vC = iA; vS = iB; vP = position.xz * iB.yz; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z -= .00004 * gl_Position.w; }`;
const FLAT_FS = /* glsl */`
  uniform float uT; varying vec4 vC, vS; varying vec2 vP; varying vec3 vW;
  float line(float d, float w) { float a = fwidth(d); return smoothstep(w + a, w - a * .3, abs(d)); }
  void main() {
    float s = vS.x, a = 0.; vec2 h = vS.yz * .5;
    if (s < .5) { vec2 q = h - abs(vP); float e = min(q.x, q.y); a = .16 * vS.w + .95 * line(e - .045, .022) * (vS.w > .6 ? 1. : .4) + .25 * smoothstep(.35, 0., e) * vS.w; vec2 c = min(q, vec2(.0)) ; }
    else if (s < 1.5) { float r = length(vP), R = h.x - .15, an = atan(vP.y, vP.x), dash = smoothstep(.12, .2, abs(fract(an * R * .32 + uT * .12) - .5) * 1.); a = line(r - R, .035) * mix(1., dash, .75) + .07 * smoothstep(R, R * .55, R - r + R * .5) * step(r, R) + .22 * smoothstep(.9, 0., R - r) * step(r, R); }
    else if (s < 2.5) { float t = vP.x / vS.y + .5, w = fract(t * vS.w - uT * 1.1 + abs(vP.y) / vS.z * .9), k = smoothstep(.0, .08, w) * smoothstep(.5, .42, w); a = k * smoothstep(.5, .44, abs(vP.y) / vS.z) * smoothstep(0., .18, t) * smoothstep(1., .82, t); }
    else if (s < 3.5) { vec2 g = abs(fract(vW.xz + .5) - .5), w = fwidth(vW.xz); vec2 L = smoothstep(w * 1.3 + .008, w * .3, g); vec2 g5 = abs(fract(vW.xz / 5. + .5) - .5) * 5.; vec2 L5 = smoothstep(w * 1.6 + .012, w * .3, g5); a = (max(L.x, L.y) * .34 + max(L5.x, L5.y) * .3) * smoothstep(1., .15, length(vP) / h.x); }
    else if (s < 4.5) { vec2 q = h - abs(vP); float e = min(q.x, q.y); a = line(e - .05, .03) * .9 + .12 * smoothstep(1.6, 0., e); }
    else { vec2 q = vP / h; a = smoothstep(1., 0., length(q)); a *= a; gl_FragColor = vec4(vC.rgb * vC.a * a, 0.); 
      #include <colorspace_fragment>
      gl_FragColor.a = 0.; return; }
    a = min(a * vC.a, 1.2); gl_FragColor = vec4(vC.rgb * a * 1.15, min(a * .92, 1.));
  }`;
const GLOW_VS = `attribute vec4 iA, iB; varying vec3 vC; varying vec2 vP; void main() { vP = position.xy * 2.; vec4 c = viewMatrix * vec4(iA.xyz, 1.); float d = -c.z; vC = iB.rgb * smoothstep(.4, 2.5, d); c.xy += position.xy * 2. * iA.w; c.xyz *= 1. - min(.5, iA.w * .6) / max(d, .6); gl_Position = projectionMatrix * c; }`;
const GLOW_FS = `varying vec3 vC; varying vec2 vP; void main() { float r = length(vP), a = max(0., 1. - r); a = a * a * (.35 + .65 * a) + .5 * pow(max(0., 1. - r * 2.6), 2.); gl_FragColor = vec4(vC * a, 0.); }`;
const CONE_VS = `attribute vec4 iA; varying float vH, vF, vA; void main() { vH = 1. - uv.y; vec4 w = instanceMatrix * vec4(position, 1.); vec3 n = normalize(mat3(instanceMatrix) * normal), v = normalize(cameraPosition - w.xyz); vF = abs(dot(n, v)); vA = iA.x; gl_Position = projectionMatrix * viewMatrix * w; }`;
const CONE_FS = `uniform vec3 uCol; varying float vH, vF, vA; void main() { float a = pow(1. - vH, 1.6) * smoothstep(0., .9, vF) * vA; gl_FragColor = vec4(uCol * a, 0.); }`;
const BEAM_VS = `varying vec2 vU; varying float vF; void main() { vU = uv; vec4 w = modelMatrix * vec4(position, 1.); vF = abs(dot(normalize(mat3(modelMatrix) * normal), normalize(cameraPosition - w.xyz))); gl_Position = projectionMatrix * viewMatrix * w; }`;
const BEAM_FS = `uniform float uT, uK; varying vec2 vU; varying float vF; void main() { float y = vU.y, p = .55 + .45 * sin(y * 90. - uT * 7.) * sin(y * 37. - uT * 11.); float a = pow(vF, 2.2) * pow(1. - y, 2.4) * (.55 + .45 * p) * uK; gl_FragColor = vec4(vec3(.42, .78, 1.) * a, 0.); }`;
const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true, toneMapped: false, fog: false };

const inst = (n, s, fill = 0) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * s).fill(fill), s); a.setUsage(THREE.DynamicDrawUsage); return a; };
const flush = (a, n) => { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; };
const REST = new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 0, 0]), 4, false, 1e6), RESTB = new THREE.InstancedBufferAttribute(new Float32Array([1, 0, 0, 1]), 4, false, 1e6); // one value shared by every instance

// A growing InstancedMesh with optional pose/state streams.
class Pool {
  constructor(root, geo, mat, { cap = 16, state = true, shadow = 0, receive = true } = {}) { this.root = root; this.src = geo; this.mat = mat; this.state = state; this.shadow = shadow; this.receive = receive; this.n = 0; this.order = []; this.make(cap); }
  make(cap) {
    const old = this.mesh, g = new THREE.BufferGeometry(); for (const k in this.src.attributes) g.setAttribute(k, this.src.attributes[k]); g.setIndex(this.src.index); g.boundingSphere = this.src.boundingSphere;
    if (this.state) { this.A = inst(cap, 4); this.B = inst(cap, 4); g.setAttribute('iA', this.A); g.setAttribute('iB', this.B); } else { g.setAttribute('iA', REST); g.setAttribute('iB', RESTB); }
    const m = this.mesh = new THREE.InstancedMesh(g, this.mat, 1); m.instanceMatrix = inst(cap, 16); this.M = m.instanceMatrix; this.cap = cap; m.frustumCulled = false; m.count = 0; m.visible = false; m.matrixAutoUpdate = false; m.receiveShadow = this.receive; m.renderOrder = old?.renderOrder ?? 0;
    if (this.shadow) { // drawn only into the shadow map: zero instances whenever the camera pass asks
      m.castShadow = true; m.customDepthMaterial = this.shadow; m.onBeforeShadow = () => { m.count = this.n; }; m.onAfterShadow = () => { m.count = 0; }; m.onBeforeRender = () => { m.count = 0; };
    }
    if (old) { this.M.array.set(old.instanceMatrix.array); if (this.state) { this.A.array.set(old.geometry.attributes.iA.array); this.B.array.set(old.geometry.attributes.iB.array); } this.root.remove(old); old.geometry.dispose(); old.dispose(); }
    this.root.add(m);
  }
  fit(n) { if (n > this.cap) this.make(Math.max(n, this.cap * 2)); }
  done(matrices = true) { const m = this.mesh, n = this.n; m.visible = n > 0; m.count = this.shadow ? 0 : n; if (n && matrices) flush(this.M, n); if (n && this.state) { flush(this.A, n); flush(this.B, n); } }
}

export function createFactoryview(G) {
  const root = new THREE.Group(); root.name = 'factory'; root.matrixAutoUpdate = false; G.scene.add(root);
  const F = () => G.factory, DIRS = G.cfg.DIRS, V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), tmp = V3(), tmp2 = V3(), eye = V3(), focus = V3(), frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), planes = new Float32Array(24);
  const T = {}, views = new Map(), list = []; let clock = 0, topo = 0, sweep = 0, forced = null, night = 0, wiresDirty = true;

  // ---- models and their pools --------------------------------------------------------------------------------
  function kind(key) {
    if (T[key]) return T[key]; let geo, far = null, lite = null, mat, depth = null;
    if (key === 'labglass') { const g = labGlass(), n = g.attributes.position.count; g.setAttribute('aExt', new THREE.BufferAttribute(new Float32Array(n * 4), 4)); g.computeBoundingSphere(); g.computeBoundingBox(); geo = g; mat = new THREE.MeshStandardMaterial({ color: 0xbfe2f2, metalness: 0, roughness: .04, transparent: true, opacity: .17, depthWrite: false, envMapIntensity: 2.2 }); }
    else { geo = buildModel(key, 0); far = buildModel(key, 1); lite = buildModel(key, 2); mat = machineMaterial(key); depth = machineDepth(key); }
    const t = T[key] = { key, geo, far, mat, r: geo.boundingSphere.radius + geo.boundingSphere.center.length() * .15, cy: geo.boundingSphere.center.y, lod: FAR[key] ?? 26, insts: [], dirty: false, live: false, near: new Pool(root, geo, mat), dist: far ? new Pool(root, far, mat) : null, cast: lite ? new Pool(root, lite, mat, { shadow: depth }) : null };
    if (!far) t.near.mesh.renderOrder = 4; return t;
  }
  // Barriers: a post in every cell and half a panel toward each neighbour of the same family.
  const SEG = { wall: ['wallcore', 'wallarm'], bastion: ['bastcore', 'bastarm'], sandbag: ['bagcore', 'bagarm'], razor: ['razcore', 'razarm'] }, BD = G.cfg.BUILDINGS, kin = (type, e) => !!e && !!BD[type].links && BD[e.type]?.links === BD[type].links;
  const joints = (type, rot, has) => { let m = 0, n = 0; for (let d = 0; d < 4; d++) if (has(d)) { m |= 1 << d; n++; } if (!n) m = rot % 2 ? 5 : 10; else if (n === 1) m |= m > 3 ? m >> 2 : m << 2; return m; };
  const across = (type, gx, gz, rot, cells) => { const h = d => kin(type, F().at(gx + DIRS[d][0], gz + DIRS[d][1])) || cells?.some(q => q.gx === gx + DIRS[d][0] && q.gz === gz + DIRS[d][1]); return h(0) || h(2) ? 1 : h(1) || h(3) ? 0 : rot & 1 ? 0 : 1; }; // 1: a gate that runs east to west
  const keyOf = e => e.type === 'belt' ? (e.from === 'left' ? 'beltL' : e.from === 'right' ? 'beltR' : 'belt') : SEG[e.type]?.[0] ?? e.type;

  function addInst(v, key) { const t = kind(key), i = { t, v, m: new Float32Array(16), x: 0, y: 0, z: 0, code: 0 }; t.insts.push(i); t.dirty = true; v.insts.push(i); return i; }
  function dropInsts(v) { for (const i of v.insts) { const l = i.t.insts, k = l.indexOf(i); if (k >= 0) { l[k] = l[l.length - 1]; l.pop(); } i.t.dirty = true; } v.insts.length = 0; }
  const setM = (i, x, y, z, yaw, sx = 1, sy = 1, sz = 1) => { const m = i.m, c = Math.cos(yaw), s = Math.sin(yaw); m[0] = c * sx; m[1] = 0; m[2] = -s * sx; m[3] = 0; m[4] = 0; m[5] = sy; m[6] = 0; m[7] = 0; m[8] = s * sz; m[9] = 0; m[10] = c * sz; m[11] = 0; m[12] = x; m[13] = y; m[14] = z; m[15] = 1; i.x = x; i.y = y + i.t.cy; i.z = z; };

  // ---- one view per building --------------------------------------------------------------------------------
  function makeView(e) {
    const v = { e, id: e.id, type: e.type, insts: [], a: new Float32Array(4), b: new Float32Array([0, 0, 0, 1]), rot: e.rot, from: e.from, end: e.end, topo, sp: 0, ph: (e.id * 1.7) % 6, heat: 0, pw: 1, idle: 0, hit: 0, smoke: (e.id * .37) % 1, pop: -1, arms: 0, reach: null, x: 0, y: 0, z: 0, lag: 0 };
    if (G.time.now - e.born < .6 && e.born >= 0 && e.type !== 'core') v.pop = 0; return v;
  }
  function shape(v) { // (re)create the instances of a building
    const e = v.e; dropInsts(v); v.rot = e.rot; v.from = e.from; v.end = e.end; v.topo = topo; v.key = keyOf(e); addInst(v, v.key); v.reach = null;
    if (e.type === 'lab') addInst(v, 'labglass'); if (SEG[e.type]) { v.arms = armsOf(e); for (let d = 0; d < 4; d++) if (v.arms >> d & 1) addInst(v, SEG[e.type][1]).dir = d; } if (e.type === 'gate') v.arms = across('gate', e.gx, e.gz, e.rot);
    place(v, 1);
  }
  function armsOf(e) { return e.type === 'gate' ? across('gate', e.gx, e.gz, e.rot) : joints(e.type, e.rot, d => kin(e.type, F().at(e.gx + DIRS[d][0], e.gz + DIRS[d][1]))); }
  // k: 0 just placed .. 1 settled
  function place(v, k) {
    const e = v.e; let y = 0, sy = 1, sx = 1; if (k < 1) { const q = 1 - k, b = 1 + 2.2 * -(q ** 3) + 1.2 * q * q; y = -(1 - clamp(b, 0, 1.06)) * Math.max(.5, e.def.height * .75); sy = 1 + Math.sin(k * PI) * .05; sx = 1 - Math.sin(k * PI) * .025; }
    const yaw = -e.rot * HP + (e.type === 'tunnel' && e.end === 'out' ? PI : 0); for (const i of v.insts) { setM(i, e.cx, y, e.cz, i.dir !== undefined ? -i.dir * HP : SEG[e.type] || e.type === 'step' || e.type === 'mine' ? 0 : e.type === 'gate' ? (v.arms ? 0 : HP) : yaw, sx, sy, sx); i.t.dirty = true; }
  }
  function sync() { // match views to factory.entities, whatever happened to them
    const E = F().entities; if (!E) return;
    quiet.forEach(id => { if (!E.has(id)) quiet.delete(id); }); for (const v of list) v.seen = false;
    for (const e of E.values()) { let v = views.get(e.id); if (v && v.e !== e) { if (v.type === e.type) { v.e = e; shape(v); } else { dropInsts(v); views.delete(e.id); list.splice(list.indexOf(v), 1); v = null; } } if (!v) { v = makeView(e); views.set(e.id, v); list.push(v); shape(v); } v.seen = true; }
    for (let i = list.length - 1; i >= 0; i--) if (!list[i].seen) { const v = list[i]; dropInsts(v); views.delete(v.id); list[i] = list[list.length - 1]; list.pop(); }
  }

  // ---- poses: ent → iA (joints) and iB (status, heat, damage, power) ----------------------------------------------
  const near = (a, b, r) => (a - b) * (a - b) < r * r, tau = (v, to, k, dt) => v + (to - v) * (1 - Math.exp(-k * dt)), wrap = a => a > 6283 ? a - 6283.18530718 : a;
  const tipY = .72; // wrist height with the claw on a belt item
  function armEnd(e, s) { const q = DIRS[e.rot], o = F().at?.(e.gx + q[0] * s, e.gz + q[1] * s); return !o || !o.def.solid ? [1, tipY] : o.type === 'chest' ? [.96, 1.2] : [.72, tipY + .06]; }
  function armPose(v, e, a) { // two-link reach from pickup (behind) over the top to drop (ahead)
    v.reach ??= [armEnd(e, -1), armEnd(e, 1)]; const p = clamp(F().armAt ? F().armAt(e) || 0 : e.arm ?? 0, 0, 1), q = smooth(p), s = Math.sin(q * PI), [A, B] = v.reach; const r = lerp(A[0], B[0], q) - .3 * s, y = lerp(A[1], B[1], q) + .34 * s;
    const d2 = r * r + (y - ARM.h) ** 2, c = clamp((d2 - ARM.l1 ** 2 - ARM.l2 ** 2) / (2 * ARM.l1 * ARM.l2), -1, 1), el = Math.acos(c); a[0] = PI * (1 - q); a[1] = Math.atan2(y - ARM.h, r) + Math.atan2(ARM.l2 * Math.sin(el), ARM.l1 + ARM.l2 * c); a[2] = -el; a[3] = e.held ? -.022 : .02;
    v.cr = r; v.cy = y; v.cq = q;
  }
  const POSE = {
    belt() {}, tunnel(v, e, a) { a[0] = e.end === 'out' ? 1 : 0; }, splitter(v, e, a, dt) { v.sp = tau(v.sp, e.items?.length ? 1 : 0, 4, dt); v.ph += dt * v.sp * 3; a[1] = v.ph; },
    chest(v, e) { v.heat = clamp((e.count ?? 0) / (e.def.capacity || 200), 0, 1); }, wall() {}, pole() {}, lamp() {},
    inserter(v, e, a) { armPose(v, e, a); },
    drill(v, e, a, dt) { v.ph = wrap(v.ph + dt * v.sp * 8); a[0] = v.ph; a[1] = lerp(.42, .02 + Math.sin(v.ph * .11) * .09, v.sp); a[2] = v.sp > .05 ? Math.sin(clock * 91 + v.id) * .0055 * v.sp : 0; a[3] = e.outCell && Math.abs(e.rot % 2 ? e.outCell[0] - (e.gx + (e.rot === 1 ? 1 : 0)) : e.outCell[1] - (e.gz + (e.rot === 2 ? 1 : 0))) > .5 ? 1 : 0; },
    furnace(v, e, a, dt) { a[0] = -.13 * v.heat + (v.sp > .1 ? Math.sin(clock * 3.1 + v.id) * .02 : .05); const p = e.progress ?? 0; v.heat = tau(v.heat, e.active ? (.42 + .58 * p) * Math.max(.25, e.sat) : .05, e.active ? 6 : .7, dt); },
    assembler(v, e, a, dt) {
      const on = v.sp; v.ph = wrap(v.ph + dt * on * 2.6); const t = v.ph, dip = Math.max(0, Math.sin(t * 2.3)); a[0] = lerp(-.62, .05 + Math.sin(t) * .52, on); a[1] = lerp(0, Math.sin(t * 1.63 + 1) * .5, on); a[2] = lerp(.34, .22 - dip * .34, on); v.sn = wrap((v.sn ?? 0) + dt * on * 14); a[3] = v.sn; v.heat = on * (dip > .6 ? .5 + .5 * Math.sin(clock * 71) * Math.sin(clock * 43) : 0);
    },
    generator(v, e, a, dt) { v.ph = wrap(v.ph + dt * v.sp * 5.5); a[0] = v.ph; v.heat = tau(v.heat, e.active ? .45 + .55 * (e.load ?? 1) : 0, 2, dt); },
    gate(v, e, a, dt) { a[0] = -1.72 * (v.op = tau(v.op ?? 0, e.ajar ? 1 : 0, 9, dt)); },
    radio(v, e) { v.heat = !(e.sat >= .4) ? 0 : (clock * .8 + v.id * .37) % 1 < .12 ? 1 : .1; },
    mine(v, e, a, dt) { v.heat = .4 + .6 * (Math.sin(clock * 3 + v.id) > .7); },
    lab(v, e, a, dt) { v.ph = wrap(v.ph + dt * (.08 + .5 * v.sp)); a[0] = v.ph; a[1] = -v.ph * .8 + Math.sin(clock * .7 + v.id) * .7 * v.sp; a[2] = Math.sin(clock * 1.9 + v.id) * .07 * v.sp; v.heat = v.sp * (.6 + .4 * Math.sin(clock * 6)); },
    turret(v, e, a, dt) { gunPose(v, e, a); const s = v.gs; a[2] = s ? s.recoil * (s.side || 1) * .2 : 0; a[3] = s ? s.spin : 0; },
    mortar(v, e, a) { gunPose(v, e, a); a[2] = v.gs ? v.gs.recoil * .3 : 0; },
    tesla(v, e, a, dt) { const c = v.gs?.charge ?? .35, k = e.sat ?? 1; v.ph = wrap(v.ph + dt * (.3 + 3.2 * c) * k); a[0] = v.ph; v.heat = tau(v.heat, c * k, 14, dt); },
    locker(v, e, a, dt) { let open = 0; const L = G.players?.list; if (L) for (const p of L) if (p?.alive && near(p.pos.x, e.cx, e.def.radius) && near(p.pos.z, e.cz, e.def.radius)) open = 1; v.sp = tau(v.sp, open, 7, dt); a[0] = v.sp * 1.95; },
    pump(v, e, a, dt) { v.ph = wrap(v.ph + dt * v.sp * 2.1); a[0] = Math.sin(v.ph) * .22; a[1] = v.ph; },
    refinery(v, e, a, dt) { v.heat = tau(v.heat, e.active ? .55 + .45 * e.sat : .06, 1.6, dt); },
    hall(v, e, a, dt) { v.ph = wrap(v.ph + dt * v.sp * .55); a[0] = Math.sin(v.ph) * 1.5 - .2; v.sn = wrap((v.sn ?? 0) + dt * v.sp * 5); a[1] = v.sn; },
    turbine(v, e, a, dt) { v.sn = wrap((v.sn ?? 0) + dt * v.sp * 26); a[0] = v.sn; v.heat = tau(v.heat, e.active ? .35 + .65 * (e.load ?? 1) : 0, 1.2, dt); },
    warehouse(v, e) { v.heat = clamp((e.count ?? 0) / (e.def.capacity || 2400), 0, 1); },
    terminal(v, e, a, dt) { v.ph = wrap(v.ph + dt * v.sp * .5); a[0] = Math.sin(v.ph) * 1.5; a[1] = Math.sin(v.ph * 1.7) * 1.2; a[2] = -.9 - Math.sin(v.ph * 3.1) * .9; },
    station(v, e, a, dt) { v.ph = wrap(v.ph + dt * (G.rails?.busy?.(e) ? 1.5 : 0)); a[0] = Math.sin(v.ph) * 2.2; }, depot() {}, pylon() {}, solar() {},
    cannon(v, e, a) { gunPose(v, e, a); a[2] = v.gs ? v.gs.recoil * .5 : 0; },
    howitzer(v, e, a) { gunPose(v, e, a); a[2] = v.gs ? Math.min(1, v.gs.recoil * 1.6) ** 2 * .75 : 0; }, cram(v, e, a, dt) { gunPose(v, e, a); a[3] = v.gs ? v.gs.spin : 0; v.heat = v.gs?.heat ?? 0; }, cbradar(v, e, a, dt) { v.ph = wrap(v.ph + dt * 1.5 * v.pw); a[0] = v.ph; },
    flak(v, e, a) { gunPose(v, e, a); a[2] = v.gs ? v.gs.recoil * .16 : 0; },
    core(v, e, a, dt) { a[0] = Math.sin(clock * .13) * 1.1 + .6; v.ph = wrap(v.ph + dt * .9); a[1] = v.ph; },
  };
  function gunPose(v, e, a) { v.gs = G.turrets?.view?.(e) ?? null; a[0] = (e.yaw ?? 0) + HP + e.rot * HP; a[1] = e.pitch ?? 0; }
  function statusOf(v, e) {
    const d = e.def; if (e.type === 'pole' || e.type === 'pylon') { const n = e.net; return n === undefined ? GOOD : !n || !(n.cap > 0 || n.supply > 0) ? OFF : n.sat < .9 ? LOW : GOOD; }
    if (d.power > 0) { if (!(e.sat > .02)) return OFF; if (d.makes && !e.recipe) return BAD; if (e.type === 'terminal' || e.type === 'depot' || e.type === 'station') return e.sat < .9 ? LOW : GOOD; if (e.type === 'inserter' || e.type === 'lamp' || e.type === 'tesla' || e.type === 'radio') return e.sat < .9 ? LOW : GOOD; if (v.idle > .7) return BAD; return e.sat < .9 ? LOW : GOOD; }
    if (d.free) return GOOD; if (e.type === 'generator' || e.type === 'turbine') return e.active || e.fuel > 0 || e.inv?.coal > 0 || e.inv?.fuel > 0 ? GOOD : BAD; if (d.ammo) { const n = d.ammoCap * (G.cfg.AMMO_PER_BOX[d.ammo] ?? 1); return !(e.ammo > 0) ? BAD : e.ammo < n * .2 ? LOW : GOOD; } return GOOD;
  }
  function pose(v, dt) { // returns true when anything visible changed
    const e = v.e, a = v.a, b = v.b, a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3];
    v.idle = e.active ? 0 : v.idle + dt; const powered = e.def.power > 0, sat = powered ? clamp(e.sat ?? 1, 0, 1) : 1; if (e.type !== 'splitter' && e.type !== 'locker') v.sp = tau(v.sp, e.active ? (powered ? .25 + .75 * sat : e.load ?? 1) : 0, e.active ? 3.5 : 1.8, dt);
    v.pw = e.type === 'pole' || e.type === 'pylon' ? (statusOf(v, e) ? 1 : 0) : tau(v.pw, sat < .02 ? 0 : sat, 9, dt); POSE[e.type]?.(v, e, a, dt); v.hit = Math.max(0, v.hit - dt * 4);
    b[0] = statusOf(v, e); b[1] = v.heat; b[2] = Math.min(.99, Math.max(0, 1 - e.hp / e.maxHp)) + Math.ceil(v.hit * 9); b[3] = v.pw > .985 ? 1 : v.pw;
    return a0 !== a[0] || a1 !== a[1] || a2 !== a[2] || a3 !== a[3] || b0 !== b[0] || b1 !== b[1] || b2 !== b[2] || b3 !== b[3];
  }

  // ---- visibility and upload ---------------------------------------------------------------------------------
  let shadowR = 60, lodK = 1;
  function see() {
    const cam = G.camera; eye.setFromMatrixPosition(cam.matrixWorld); pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(pv); for (let i = 0; i < 6; i++) { const p = frustum.planes[i]; planes[i * 4] = p.normal.x; planes[i * 4 + 1] = p.normal.y; planes[i * 4 + 2] = p.normal.z; planes[i * 4 + 3] = p.constant; }
    lodK = .55 + .45 * Math.tan(cam.fov * PI / 360) / .84; focus.copy(G.view === 'tactical' ? G.director.focus : eye); shadowR = G.view === 'tactical' ? 42 + eye.y : 58;
  }
  const inView = (x, y, z, r) => { for (let i = 0; i < 20; i += 4) if (planes[i] * x + planes[i + 1] * y + planes[i + 2] * z + planes[i + 3] < -r) return false; return true; };
  function upload() {
    for (const key in T) {
      const t = T[key], L = t.insts; let dirty = t.dirty; const lod = t.lod / lodK, l0 = (lod * .94) ** 2, l1 = (lod * 1.06) ** 2, r = t.r;
      for (let n = 0; n < L.length; n++) {
        const i = L[n], dx = i.x - eye.x, dy = i.y - eye.y, dz = i.z - eye.z, d2 = dx * dx + dy * dy + dz * dz; let c = 0;
        if (inView(i.x, i.y, i.z, r + 1 + Math.sqrt(d2) * .03)) c = !t.dist || d2 < ((i.code & 3) === 1 ? l1 : l0) ? 1 : 2; if (t.cast) { const sx = i.x - focus.x, sz = i.z - focus.z; if (sx * sx + sz * sz < shadowR * shadowR) c |= 4; }
        if (c !== i.code) { i.code = c; dirty = true; }
      }
      if (dirty) { fill(t.near, L, 3, 1); if (t.dist) fill(t.dist, L, 3, 2); if (t.cast) fill(t.cast, L, 4, 4); }
      else if (t.live) { state(t.near); if (t.dist) state(t.dist); if (t.cast) state(t.cast); }
      t.dirty = t.live = false;
    }
  }
  function fill(p, L, mask, want) { let n = 0; for (let k = 0; k < L.length; k++) if ((L[k].code & mask) === want) n++; p.fit(n); const o = p.order; o.length = n; n = 0; const M = p.M.array; for (let k = 0; k < L.length; k++) if ((L[k].code & mask) === want) { M.set(L[k].m, n * 16); o[n++] = L[k]; } p.n = n; write(p); p.done(); }
  function write(p) { const o = p.order, A = p.A.array, B = p.B.array; for (let n = 0, k = 0; n < p.n; n++, k += 4) { const v = o[n].v, a = v.a, b = v.b; A[k] = a[0]; A[k + 1] = a[1]; A[k + 2] = a[2]; A[k + 3] = a[3]; B[k] = b[0]; B[k + 1] = b[1]; B[k + 2] = b[2]; B[k + 3] = b[3]; } }
  function state(p) { if (p.n) { write(p); p.done(false); } }

  // ---- items ---------------------------------------------------------------------------------------------------
  const itemMat = machineMaterial('item', { snow: false }), IT = {}, itemIds = Object.keys(G.cfg.ITEMS); let itemCount = 0;
  const itemKind = id => IT[id] ?? (G.cfg.ITEMS[id] ? IT[id] = { near: new Pool(root, buildItem(id, 0), itemMat, { cap: 64, state: false }), far: new Pool(root, buildItem(id, 1), itemMat, { cap: 64, state: false }) } : null);
  function putItem(id, x, y, z, yaw, s) {
    const k = itemKind(id); if (!k) return; const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z, p = (dx * dx + dy * dy + dz * dz) * lodK * lodK < 130 * s * s ? k.near : k.far; if (p.n >= p.cap) p.make(p.cap * 2);
    const M = p.M.array, o = p.n++ * 16, c = Math.cos(yaw) * s, q = Math.sin(yaw) * s; M[o] = c; M[o + 1] = 0; M[o + 2] = -q; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = s; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = q; M[o + 9] = 0; M[o + 10] = c; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1; itemCount++;
  }
  // What a rule names turns above the arm or the splitter, so you can read a sorting line by looking at it.
  function tag(e, L, y) { if (!L || G.view !== 'tactical' && Math.hypot(e.cx - eye.x, e.cz - eye.z) > 26) return; putItem(L[Math.floor(clock / 1.6) % L.length], e.cx, y + Math.sin(clock * 2 + e.id) * .03, e.cz, clock * .9, 1.15); }
  function items() {
    itemCount = 0; for (const id of itemIds) if (IT[id]) IT[id].near.n = IT[id].far.n = 0; const fac = F(), lim = G.view === 'tactical' ? 1e9 : 70 * 70;
    for (let n = 0; n < list.length; n++) {
      const v = list[n], e = v.e, ty = e.type, tun = ty === 'tunnel', it = e.items; if (ty === 'splitter' && e.pick && (v.insts[0].code & 3)) { const q = DIRS[(e.rot + (e.side === 1 ? 3 : e.side === 2 ? 1 : 0)) & 3]; tag(e, e.pick, 1.0); putItem(e.pick[0], e.cx + q[0] * .42, .78, e.cz + q[1] * .42, -e.rot * HP, .6); }
      if (it && it.length && (tun || (v.insts[0].code & 3))) {
        const ex = e.cx - eye.x, ez = e.cz - eye.z; if (ex * ex + ez * ez < lim) for (let k = 0; k < it.length; k++) { const s = it[k], yaw = fac.itemPos(e, s, tmp) || 0; if (tun && (tmp.y < .12 || !inView(tmp.x, tmp.y, tmp.z, .6))) continue; putItem(s.id, tmp.x, tmp.y, tmp.z, yaw, 1); }
        continue;
      }
      if (!(v.insts[0].code & 3)) continue;
      if (ty === 'inserter') { if (e.held) { const yaw = v.a[0] - e.rot * HP; putItem(e.held, e.cx + Math.cos(yaw) * v.cr, v.cy - .3, e.cz - Math.sin(yaw) * v.cr, yaw, 1); } tag(e, e.pick ?? (e.item ? [e.item] : null), 1.42); }
      else if (ty === 'hall' || ty === 'refinery') { const r = e.recipe && G.cfg.RECIPES[e.recipe]; if (r) { v.out ??= {}; const id = v.out[e.recipe] ??= Object.keys(r.out)[0], q = DIRS[e.rot], big = ty === 'hall'; putItem(id, e.cx + q[0] * (big ? 1.7 : 1.28), big ? 1.05 : 1.2, e.cz + q[1] * (big ? 1.7 : 1.28), -e.rot * HP + clock * .3, big ? 4.2 : 2); } }
      else if (ty === 'terminal' || ty === 'warehouse' || ty === 'depot') { const id = ty === 'terminal' ? G.orders?.wants?.[0] : null; if (id) putItem(id, e.cx, 4.75 + Math.sin(clock * 1.3) * .08, e.cz, clock * .5, 4); }
      else if (ty === 'assembler') { const r = e.recipe && G.cfg.RECIPES[e.recipe]; if (r) { v.out ??= {}; const id = v.out[e.recipe] ??= Object.keys(r.out)[0], p = clamp(e.progress ?? 0, 0, 1), yaw = -e.rot * HP + clock * .25; if (p > .02 || e.outN > 0) { const c = Math.cos(e.rot * HP), s = Math.sin(e.rot * HP); putItem(id, e.cx + .05 * c, 1.03 + .16 * (e.outN > 0 && !e.active ? 1 : p), e.cz + .05 * s, yaw, .5 + 1.5 * (e.outN > 0 && !e.active ? 1 : p)); } } }
      else if (ty === 'drill' && e.ore) { const c = Math.cos(e.rot * HP), s = Math.sin(e.rot * HP); for (let k = 0; k < 4; k++) { const an = k * 1.7 + e.id, r = .5 + (k % 2) * .08, x = .05 + Math.cos(an) * r, z = Math.sin(an) * r; putItem(e.ore, e.cx + x * c - z * s, .1, e.cz + x * s + z * c, an, 1.35 + (k % 3) * .3); } if (e.outN > 0 || e.active) { const z = v.a[3] > .5 ? .5 : -.5, x = .72 + .1 * Math.sin(e.id); putItem(e.ore, e.cx + x * c - z * s, .66, e.cz + x * s + z * c, e.id, 1.1); } }
    }
    for (const id of itemIds) { const k = IT[id]; if (k) { k.near.done(); k.far.done(); } }
  }

  // ---- wires ---------------------------------------------------------------------------------------------------
  const wireMat = c => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: .6, metalness: .2 }); m.onBeforeCompile = sh => { sh.uniforms.uT = U.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aSway; uniform float uT;').replace('#include <begin_vertex>', `vec3 transformed = position; float wd = distance(position, cameraPosition); transformed += normal * max(.02, wd * .00105); transformed.xz += vec2(.9, .55) * aSway.x * (sin(uT * 1.3 + aSway.y) * .07 + sin(uT * 3.1 + aSway.y * 2.) * .02); transformed.y += aSway.x * sin(uT * 1.7 + aSway.y) * .025;`); }; m.customProgramCacheKey = () => 'overburden-wire'; return m; };
  const wireMesh = new THREE.Mesh(new THREE.BufferGeometry(), wireMat(0x101214)), wirePre = new THREE.Mesh(new THREE.BufferGeometry(), Object.assign(wireMat(0x9fdcff), { emissive: new THREE.Color(.3, .75, 1), emissiveIntensity: 1.6 })); for (const m of [wireMesh, wirePre]) { m.frustumCulled = false; m.visible = false; m.matrixAutoUpdate = false; root.add(m); }
  function strands(L) { // each link becomes two conductors between the insulators, or one where a pole has no arm
    const P = [], N = [], S = [], I = [], seg = 12, sides = 3;
    const one = (a, b, ph) => { const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, sag = Math.min(1.1, .06 + l * l * .0065), px = -(b[2] - a[2]) / l, pz = (b[0] - a[0]) / l, base = P.length / 3; for (let i = 0; i <= seg; i++) { const t = i / seg, h = 4 * t * (1 - t); for (let s = 0; s < sides; s++) { const an = s / sides * PI * 2 + HP; P.push(lerp(a[0], b[0], t), lerp(a[1], b[1], t) - h * sag, lerp(a[2], b[2], t)); N.push(px * Math.cos(an), Math.sin(an), pz * Math.cos(an)); S.push(h * Math.min(1, l / 8), ph); } } for (let i = 0; i < seg; i++) for (let s = 0; s < sides; s++) { const q = base + i * sides + s, r = base + i * sides + (s + 1) % sides; I.push(q, r, q + sides, r, r + sides, q + sides); } };
    for (const w of L) { const d = [w.b[0] - w.a[0], w.b[2] - w.a[2]], A = cross(w.a, d), B = cross(w.b, d); for (const s of [-1, 1]) one([w.a[0] + A[0] * s, w.a[1] + A[2], w.a[2] + A[1] * s], [w.b[0] + B[0] * s, w.b[1] + B[2], w.b[2] + B[1] * s], w.a[0] * 1.7 + w.b[2] + s * .3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aSway', new THREE.Float32BufferAttribute(S, 2)); g.setIndex(I); return g;
  }
  const poleYaw = new Map(); // which way each pole's crossarm points, picked from its links
  function cross(p, d) { const k = Math.round(p[0] * 2) + ',' + Math.round(p[2] * 2), y = poleYaw.get(k); if (y === undefined) { const l = Math.hypot(...d) || 1; return [-d[1] / l * .16, d[0] / l * .16, 0]; } const x = Math.sin(y) * .56, z = Math.cos(y) * .56, s = (-d[1] * x + d[0] * z) < 0 ? -1 : 1; return [x * s, z * s, .22]; }
  function wires() {
    wiresDirty = false; const L = F().wires ?? []; poleYaw.clear();
    for (const v of list) if (v.type === 'pole' || v.type === 'pylon') { let sx = 0, sy = 0; for (const w of L) for (const [p, q] of [[w.a, w.b], [w.b, w.a]]) if (near(p[0], v.e.cx, .3) && near(p[2], v.e.cz, .3)) { const a = Math.atan2(q[2] - p[2], q[0] - p[0]) * 2; sx += Math.cos(a); sy += Math.sin(a); } const y = Math.hypot(sx, sy) > .05 ? -Math.atan2(sy, sx) / 2 : -v.e.rot * HP; poleYaw.set(Math.round(v.e.cx * 2) + ',' + Math.round(v.e.cz * 2), y); if (v.insts[0]) { setM(v.insts[0], v.e.cx, 0, v.e.cz, y); v.insts[0].t.dirty = true; } }
    wireMesh.geometry.dispose(); wireMesh.geometry = strands(L); wireMesh.visible = L.length > 0;
  }

  // ---- ghost, grid, ranges, selection ----------------------------------------------------------------------------
  const quadG = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, -.5, -.5, 0, .5, .5, 0, .5, .5, 0, -.5], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
  const over = new THREE.ShaderMaterial({ uniforms: { uT: U.uT }, vertexShader: FLAT_VS, fragmentShader: FLAT_FS, ...ADD }), flat = new Pool(root, quadG(), over, { cap: 128, receive: false }); flat.mesh.renderOrder = 5;
  const holoU = { uT: U.uT, uGood: { value: HOLO }, uBad: { value: BADC }, uJP: { value: null }, uJA: { value: null }, uJC: { value: null } }, holoPre = new THREE.ShaderMaterial({ uniforms: holoU, vertexShader: HOLO_VS, fragmentShader: 'void main() { gl_FragColor = vec4(0.); }', colorWrite: false, vertexColors: true }), holoMat = new THREE.ShaderMaterial({ uniforms: holoU, vertexShader: HOLO_VS, fragmentShader: HOLO_FS, transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth, vertexColors: true });
  let ghosts = {}, ghostKey = '', coverKey = '', covered = [], preKey = '';
  let ink = flat; function flatAdd(shape, x, y, z, w, d, yaw, c, alpha, par = 1) { if (ink.n >= ink.cap) ink.make(ink.cap * 2); const n = ink.n++, o = n * 16, M = ink.M.array, cs = Math.cos(yaw), sn = Math.sin(yaw), A = ink.A.array, B = ink.B.array; M.fill(0, o, o + 16); M[o] = cs * w; M[o + 2] = -sn * w; M[o + 5] = 1; M[o + 8] = sn * d; M[o + 10] = cs * d; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1; A[n * 4] = c.r; A[n * 4 + 1] = c.g; A[n * 4 + 2] = c.b; A[n * 4 + 3] = alpha; B[n * 4] = shape; B[n * 4 + 1] = w; B[n * 4 + 2] = d; B[n * 4 + 3] = par; }
  const ghostPools = {}; const ghostPool = (key, far, bank = ghostPools) => { const id = key + (far ? '~' : ''); return bank[id] ??= (() => { const t = kind(key), g = far && t.far ? t.far : t.geo, u = rigUniforms(key), un = { ...holoU, ...u }, a = holoPre.clone(), b = holoMat.clone(); a.uniforms = b.uniforms = un; const p = new Pool(root, g, b, { cap: 8, receive: false }); p.under = a; p.id = id; return p; })(); };
  const fake = { belt: {} }; function fakeEnt(type, c) { const def = G.cfg.BUILDINGS[type], f = c.rot % 2, w = def.size[f], d = def.size[1 - f]; return { id: 0, type, def, gx: c.gx, gz: c.gz, rot: c.rot, w, d, cx: c.gx + w / 2, cz: c.gz + d / 2, hp: 1, maxHp: 1, sat: 1, active: false, progress: 0, arm: .5, parm: .5, items: [], held: null, from: 'back', yaw: Math.atan2(-DIRS[c.rot][0], -DIRS[c.rot][1]), pitch: .12, ammo: 1, end: 'in' }; }
  function beltFrom(c, cells) { // the corner a new belt would make
    const feeds = (d) => { const x = c.gx - DIRS[d][0], z = c.gz - DIRS[d][1]; const g = cells.look ? cells.look(x, z) : cells.find(q => q.gx === x && q.gz === z); if (g) return !g.type || g.type === 'belt' ? g.rot === d : g.type === 'splitter' ? g.rot !== (d + 2) % 4 : false; const o = F().at(x, z); return !!o && ((o.type === 'belt' && o.rot === d) || (o.type === 'splitter' && o.rot !== (d + 2) % 4) || (o.type === 'tunnel' && o.end === 'out' && o.rot === d)); };
    const r = c.rot, b = feeds(r), l = feeds((r + 1) % 4), q = feeds((r + 3) % 4); return b || l === q ? 'back' : l ? 'left' : 'right';
  }
  // Many different buildings at once: a blueprint in hand, or plans waiting for materials. Built again only when `sig` changes.
  const banks = { todo: { pools: {}, sig: '' }, paste: { pools: {}, sig: '' }, pick: { pools: {}, sig: '' } };
  function planSet(K, cells, sig, soft, box) {
    if (K.sig === sig) return; K.sig = sig; for (const id in K.pools) K.pools[id].n = 0; if (!cells.length && !box && !K.flat) return; if (!K.flat) { K.flat = new Pool(root, quadG(), over, { cap: 128, receive: false }); K.flat.mesh.renderOrder = 5; } K.flat.n = 0; ink = K.flat; const map = new Map(); for (const c of cells) map.set(c.gx + ',' + c.gz, c); cells = Object.assign([...cells], { look: (x, z) => map.get(x + ',' + z) });
    for (const c of cells) {
      const type = c.type, ok = c.ok !== false, e = fakeEnt(type, c), col = ok ? LINE : BADC; if (c.same) continue; if (hypot2(e.cx - eye.x, e.cz - eye.z) > 240 * 240) continue; if (soft < 1 && hypot2(e.cx - eye.x, e.cz - eye.z) > 90 * 90) { flatAdd(0, e.cx, .05, e.cz, e.w, e.d, 0, col, .7, .8); continue; } let key = SEG[type]?.[0] ?? type; if (type === 'belt') { e.from = beltFrom(c, cells); key = keyOf(e); } if (type === 'tunnel') e.end = F().tunnelEnd?.(c.gx, c.gz, c.rot)?.end ?? 'in';
      const v = { e, type, a: new Float32Array(4), b: new Float32Array([ok ? 1 : 0, .6, 0, 1]), insts: [], sp: 0, ph: 0, heat: 0, pw: 1, idle: 0, hit: 0, id: 0, reach: null }; if (type === 'inserter') { v.reach = [armEnd(e, -1), armEnd(e, 1)]; e.arm = e.parm = .82; } POSE[type]?.(v, e, v.a, 0); if (type === 'drill') { v.a[1] = .2; v.a[3] = 0; }
      const add = (k, yaw) => { const p = ghostPool(k, true, K.pools); if (p.n >= p.cap) p.make(p.cap * 2); const i = { t: { cy: 0 }, m: p.M.array.subarray(p.n * 16, p.n * 16 + 16) }; setM(i, e.cx, .012, e.cz, yaw, 1.004, 1.004, 1.004); p.A.array.set(v.a, p.n * 4); p.B.array.set(v.b, p.n * 4); p.n++; };
      add(key, SEG[type] || type === 'step' || type === 'mine' ? 0 : type === 'gate' ? (across('gate', c.gx, c.gz, c.rot, cells) ? 0 : HP) : -c.rot * HP + (e.end === 'out' ? PI : 0));
      if (SEG[type]) { const m = joints(type, c.rot, d => { const x = c.gx + DIRS[d][0], z = c.gz + DIRS[d][1], q = cells.look(x, z); return kin(type, F().at(x, z)) || !!q && BUILD(q.type).links === BUILD(type).links; }); for (let d = 0; d < 4; d++) if (m >> d & 1) add(SEG[type][1], -d * HP); }
      flatAdd(0, e.cx, .05, e.cz, e.w, e.d, 0, col, .9 * soft, ok ? .8 : 1); if (type === 'belt' && (c.gx + c.gz & 1)) flatAdd(2, e.cx, .47, e.cz, .95, .5, -c.rot * HP, col, 1.5 * soft, 2); else if (type === 'inserter') flatAdd(2, e.cx + DIRS[c.rot][0], .5, e.cz + DIRS[c.rot][1], .9, .45, -c.rot * HP, col, 1.3 * soft, 2);
    }
    if (box) flatAdd(4, (box.x0 + box.x1 + 1) / 2, .08, (box.z0 + box.z1 + 1) / 2, Math.abs(box.x1 - box.x0) + 1, Math.abs(box.z1 - box.z0) + 1, 0, box.cut ? BADC : WARM, 1.4);
    ink = flat; for (const id in K.pools) { const p = K.pools[id]; p.done(); underlay(p); } K.flat.done();
  }
  const hypot2 = (x, z) => x * x + z * z, BUILD = t => G.cfg.BUILDINGS[t];
  function planned() {
    const P = G.plans; if (!P) return; const far = `${Math.round(eye.x / 24)},${Math.round(eye.z / 24)}`; planSet(banks.todo, P.todo.size ? [...P.todo.values()] : [], P.todo.size ? `${P.rev},${topo},${far}` : '', .55); planSet(banks.paste, P.mode === 'paste' ? P.view.cells : [], P.mode === 'paste' ? `${P.view.rev}` : '', 1);
    const b = P.box, L = P.mode && P.mode !== 'paste' ? P.picked : [], K = banks.pick, sig = b || L.length ? `${b ? [b.x0, b.z0, b.x1, b.z1] : ''}|${L.length},${L[0]?.id}|${P.mode}` : ''; if (K.sig === sig) return; planSet(K, [], sig, 1, b ? { ...b, cut: P.mode === 'cut' } : null); if (!K.flat) return; ink = K.flat; for (const e of L) flatAdd(0, e.cx, .09, e.cz, e.w + .1, e.d + .1, 0, P.mode === 'cut' ? BADC : WARM, 1.2, 1); ink = flat; K.flat.done();
  }
  function ghost() {
    const B = G.build, g = B?.active ? B.ghost : null; flat.n = 0; for (const k in ghosts) ghosts[k].n = 0; const cells = g?.cells?.length ? g.cells : null, type = g?.type;
    if (cells && G.cfg.BUILDINGS[type]) {
      const def = G.cfg.BUILDINGS[type], far = cells.length > 5, last = cells[cells.length - 1], me = fakeEnt(type, last), one = cells.length === 1, now = {};
      flatAdd(3, Math.floor(me.cx) + .5, .035, Math.floor(me.cz) + .5, 26, 26, 0, LINE, G.view === 'tactical' ? 1 : 1.25);
      for (const c of cells) {
        const e = fakeEnt(type, c), col = c.ok ? LINE : BADC; let key = SEG[type]?.[0] ?? type; if (type === 'belt') { e.from = beltFrom(c, cells); key = keyOf(e); } if (type === 'tunnel') e.end = F().tunnelEnd?.(c.gx, c.gz, c.rot)?.end ?? 'in';
        const v = { e, type, a: new Float32Array(4), b: new Float32Array([c.ok ? 1 : 0, .6, 0, 1]), insts: [], sp: 0, ph: 0, heat: 0, pw: 1, idle: 0, hit: 0, id: 0, reach: null }; if (type === 'inserter') { v.reach = [armEnd(e, -1), armEnd(e, 1)]; e.arm = e.parm = .82; } POSE[type]?.(v, e, v.a, 0); if (type === 'drill') { v.a[1] = .2; v.a[3] = 0; }
        const add = (k, yaw) => { const p = ghostPool(k, far); ghosts[p.id] = p; now[p.id] = p; if (p.n >= p.cap) p.make(p.cap * 2); const i = { t: { cy: 0 }, m: p.M.array.subarray(p.n * 16, p.n * 16 + 16) }; setM(i, e.cx, .012, e.cz, yaw, 1.004, 1.004, 1.004); p.A.array.set(v.a, p.n * 4); p.B.array.set(v.b, p.n * 4); p.n++; };
        const yaw = -c.rot * HP + (e.end === 'out' ? PI : 0); add(key, SEG[type] || type === 'step' || type === 'mine' ? 0 : type === 'gate' ? (across('gate', c.gx, c.gz, c.rot, cells) ? 0 : HP) : yaw);
        if (SEG[type]) { const m = joints(type, c.rot, d => { const x = c.gx + DIRS[d][0], z = c.gz + DIRS[d][1]; return kin(type, F().at(x, z)) || cells.some(q => q.gx === x && q.gz === z); }); for (let d = 0; d < 4; d++) if (m >> d & 1) add(SEG[type][1], -d * HP); }
        flatAdd(0, e.cx, .05, e.cz, e.w, e.d, 0, col, .9, c.ok ? .8 : 1);
        if (type === 'belt' || type === 'splitter' || type === 'tunnel') { if (one || cells.indexOf(c) % 2 === 0) flatAdd(2, e.cx, type === 'belt' ? .47 : .74, e.cz, .95, .5, -c.rot * HP, col, 1.6, 2); }
        else if (one) { const q = DIRS[c.rot]; if (type === 'inserter') { flatAdd(2, e.cx - q[0], .5, e.cz - q[1], .9, .45, -c.rot * HP, col, 1.2, 2); flatAdd(2, e.cx + q[0], .5, e.cz + q[1], .9, .45, -c.rot * HP, col, 1.6, 2); } else { const o = F().outCell?.(type, c.gx, c.gz, c.rot, [0, 0]) ?? null; if (o) flatAdd(2, o[0] + .5 + q[0] * .1, .2, o[1] + .5 + q[1] * .1, 1.15, .8, -c.rot * HP, col, 1.6, 2); else if (def.ammo || type === 'lamp' || type === 'locker') flatAdd(2, e.cx + q[0] * (e.w / 2 + .5), .1, e.cz + q[1] * (e.d / 2 + .5), .8, .6, -c.rot * HP, col, 1.1, 2); } }
        if (type === 'drill') for (let x = 0; x < 2; x++) for (let z = 0; z < 2; z++) { const o = G.world.oreAt?.(c.gx + x, c.gz + z); flatAdd(0, c.gx + x + .5, .06, c.gz + z + .5, .86, .86, 0, o?.left > 0 ? tint(G.cfg.ITEMS[o.item].hud) : BADC, .85, 1); }
      }
      ghosts = now; const R = def.range ?? def.radius; if (R && one) { flatAdd(1, me.cx, .07, me.cz, R * 2 + .3, R * 2 + .3, 0, last.ok ? LINE : BADC, 1); if (def.minRange) flatAdd(1, me.cx, .08, me.cz, def.minRange * 2 + .3, def.minRange * 2 + .3, 0, BADC, .5); }
      const wired = type === 'pole' || type === 'pylon', wy = type === 'pylon' ? 8.75 : 4.65; if (def.power || wired) { cover(type, last); for (const q of covered) flatAdd(0, q[0] + .5, .042, q[1] + .5, 1, 1, 0, WARM, .5, .5); } if (wired && one) { const r = def.supply; flatAdd(4, me.cx, .075, me.cz, r * 2 + me.w, r * 2 + me.d, 0, last.ok ? LINE : BADC, 1); }
      const pk = wired && one ? `${type}${last.gx},${last.gz},${topo}` : ''; if (pk !== preKey) { preKey = pk; const L = pk && F().poleLinks ? F().poleLinks(last.gx, last.gz, type) : []; wirePre.visible = L.length > 0; if (L.length) { wirePre.geometry.dispose(); wirePre.geometry = strands(L.map(p => ({ a: [me.cx, wy, me.cz], b: p.type === 'core' ? [p.cx + Math.sign(me.cx - p.cx || 1) * 1.9, 5.2, p.cz + Math.sign(me.cz - p.cz || 1) * 1.9] : [p.cx, p.type === 'pylon' ? 8.75 : 4.65, p.cz] }))); } }
    } else { ghosts = {}; if (preKey) { preKey = ''; wirePre.visible = false; } }
    let h = B?.active || G.view === 'tactical' ? B?.hover : B?.openable; if (!h?.def || !F().entities.has(h.id)) h = null; if (flagged && (flagT -= G.time.real || .016) <= 0 || flagged && !F().entities.has(flagged.id)) flagged = null; if (flagged) { const w = flagged.w * 1.2 + 1.5 + (clock * 2.2 % 1) * 3; flatAdd(1, flagged.cx, .09, flagged.cz, w, w, 0, HOLO, 1.4); } bracket(h ?? flagged, h ? B : null); if ((h?.type === 'pole' || h?.type === 'pylon') && B.active && !cells) flatAdd(4, h.cx, .06, h.cz, h.def.supply * 2 + h.w, h.def.supply * 2 + h.d, 0, LINE, .8); if (h && !cells && (h.def.range || h.def.radius)) { const r = h.def.range ?? h.def.radius; flatAdd(1, h.cx, .07, h.cz, r * 2 + .3, r * 2 + .3, 0, LINE, .8); }
    lampPools(); for (const id in ghostPools) { const p = ghostPools[id]; if (!ghosts[id]) p.n = 0; p.done(); underlay(p); } flat.done();
  }
  function underlay(p) { // same instances, depth only, drawn first so the hologram never shows its insides
    if (!p.pre || p.pre.src !== p.mesh) { if (p.pre) root.remove(p.pre); const m = p.pre = new THREE.InstancedMesh(p.mesh.geometry, p.under, 1); m.instanceMatrix = p.M; m.src = p.mesh; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 2; p.mesh.renderOrder = 3; root.add(m); } p.pre.count = p.n; p.pre.visible = p.n > 0;
  }
  const WARM = new THREE.Color(1, .62, .22), tintC = {}, tint = h => tintC[h] ??= new THREE.Color(h);
  function cover(type, c) { // tiles that already have power near the cursor
    const k = `${c.gx >> 2},${c.gz >> 2},${topo}`; if (k === coverKey) return; coverKey = k; const S = new Set(); covered = []; const add = (cx, cz, r, w = 1) => { if (Math.abs(cx - c.gx) > 40 || Math.abs(cz - c.gz) > 40) return; for (let x = cx - r; x < cx + r + w; x++) for (let z = cz - r; z < cz + r + w; z++) { if (Math.abs(x - c.gx) > 24 || Math.abs(z - c.gz) > 24) continue; const q = (x + 200) * 400 + z; if (!S.has(q)) { S.add(q); covered.push([x, z]); } } };
    const K = F().core; if (K) add(K.gx + (K.w >> 1), K.gz + (K.d >> 1), K.def.supply | 0); for (const p of F().byType('pole')) add(p.gx, p.gz, p.def.supply | 0); for (const p of F().byType('pylon')) add(p.gx, p.gz, p.def.supply | 0, 2);
  }
  // Corner brackets around whatever the player is looking at
  const brMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .95, depthWrite: false, fog: false, toneMapped: false }), brk = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), brMat, 24), bm = new THREE.Matrix4(), bs = V3(), bz = V3(), bq = new THREE.Quaternion(); brk.frustumCulled = false; brk.visible = false; brk.renderOrder = 6; root.add(brk); let brT = 0, brE = null;
  function bracket(e, B) {
    brk.visible = !!e; if (!e) { brE = null; return; } if (e !== brE) { brE = e; brT = 0; } brT = Math.min(1, brT + (G.time.real || .016) * 6);
    const rm = B?.mode === 'remove', dist = Math.hypot(e.cx - eye.x, eye.y - 1, e.cz - eye.z), w = clamp(dist * .0034 * lodK, .006, .07), len = Math.min(.16 + e.w * .07, .12 + dist * .03), o = .06 + (1 - smooth(brT)) * .35 + Math.sin(clock * 5) * .012, h = Math.min(e.def.height, 5.4) + .06; brMat.color.setRGB(rm ? 1.6 : 1.1, rm ? .22 : 1.5, rm ? .12 : 1.8); bq.identity();
    for (let i = 0; i < 24; i++) { const c = i >> 2 & 1 ? 1 : -1, y = i >> 1 & 1 ? 1 : -1, z = i & 1 ? 1 : -1, ax = i >> 3, X = e.cx + c * (e.w / 2 + o), Y = y > 0 ? h + o * .5 : .05, Z = e.cz + z * (e.d / 2 + o); bs.set(ax === 0 ? X - c * len / 2 : X, ax === 1 ? Y - y * len / 2 : Y, ax === 2 ? Z - z * len / 2 : Z); bz.set(ax === 0 ? len + w : w, ax === 1 ? len + w : w, ax === 2 ? len + w : w); bm.compose(bs, bq, bz); brk.setMatrixAt(i, bm); } brk.instanceMatrix.needsUpdate = true;
  }

  // ---- light: glow sprites, lamp cones, a few real lights --------------------------------------------------------------
  const glow = new Pool(root, new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ vertexShader: GLOW_VS, fragmentShader: GLOW_FS, ...ADD }), { cap: 128, receive: false }); glow.mesh.renderOrder = 8;
  const cone = (() => { const g = new THREE.CylinderGeometry(.35, 3.6, 5.4, 20, 1, true); g.translate(0, -2.7, 0); return new Pool(root, g, new THREE.ShaderMaterial({ uniforms: { uCol: { value: new THREE.Color(1, .82, .56) } }, vertexShader: CONE_VS, fragmentShader: CONE_FS, side: THREE.DoubleSide, ...ADD }), { cap: 16, receive: false }); })(); cone.mesh.renderOrder = 7;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.62, .3, 46, 20, 1, true), new THREE.ShaderMaterial({ uniforms: { uT: U.uT, uK: { value: 1 } }, vertexShader: BEAM_VS, fragmentShader: BEAM_FS, side: THREE.DoubleSide, ...ADD })); beam.visible = false; beam.renderOrder = 7; root.add(beam);
  const spots = Array.from({ length: 4 }, () => { const l = new THREE.SpotLight(0xffd9a8, 0, 24, 1.02, .85, 1.5); root.add(l, l.target); return { l, e: null, k: 0 }; }), point = new THREE.PointLight(0xbfe6ff, 0, 16, 1.6); root.add(point); let pointK = 0;
  const glowAdd = (x, y, z, r, cr, cg, cb) => { if (glow.n >= 512) return; if (glow.n >= glow.cap) glow.make(glow.cap * 2); const k = glow.n++ * 4, A = glow.A.array, B = glow.B.array; A[k] = x; A[k + 1] = y; A[k + 2] = z; A[k + 3] = r; B[k] = cr; B[k + 1] = cg; B[k + 2] = cb; };
  const lampOn = v => v.pw > .1 && v.e.hp > 0 ? night * Math.min(1, v.pw) : 0; const lampVis = [];
  function lampPools() { if (night > .03) for (const v of lampVis) { const e = v.e, q = DIRS[e.rot], k = lampOn(v); if (k > .02) flatAdd(5, e.cx + q[0] * 3.1, .03, e.cz + q[1] * 3.1, 11, 11, 0, LAMPC, .2 * k); } }
  const LAMPC = new THREE.Color(1, .74, .42);
  function lights(dt) {
    const W = G.world, p = W.params ?? W.sky?.params; let want = forced ?? W.lampLevel ?? p?.lamps ?? (W.sun?.isLight ? clamp(1.35 - W.sun.intensity / 2.2, 0, 1) : 0); night = tau(night, clamp(want, 0, 1), 1.5, dt || 1); U.uNight.value = .12 + .88 * night;
    glow.n = cone.n = 0; lampVis.length = 0; let K = null, hot = null, hd = 1e9;
    for (let n = 0; n < list.length; n++) {
      const v = list[n], ty = v.type, e = v.e; if (ty === 'core') { K = v; continue; } if (ty !== 'lamp' && ty !== 'furnace' && ty !== 'tesla' && ty !== 'generator' && ty !== 'pole' && ty !== 'turbine' && ty !== 'refinery' && ty !== 'pylon') continue; if (!(v.insts[0]?.code & 3) && ty !== 'lamp') continue; const q = DIRS[e.rot], dx = e.cx - eye.x, dz = e.cz - eye.z, d = dx * dx + dz * dz; v.d = d; if (d > 9000) continue;
      if (ty === 'lamp') { lampVis.push(v); const k = lampOn(v); if (k > .02) { glowAdd(e.cx + q[0] * .3, 4.66, e.cz + q[1] * .3, .5 + .9 * k, 1.5 * k, 1.15 * k, .7 * k); if (cone.n < 64) { if (cone.n >= cone.cap) cone.make(cone.cap * 2); const i = cone.n++; bq.setFromAxisAngle(bs.set(q[1], 0, -q[0]), .5); bm.compose(bs.set(e.cx + q[0] * .2, 4.75, e.cz + q[1] * .2), bq, bz.set(1, 1, 1)); cone.M.array.set(bm.elements, i * 16); cone.A.array[i * 4] = .085 * k; } } }
      else if (ty === 'furnace') { const h = v.heat; if (h > .08) { glowAdd(e.cx + q[0] * .98, 1.05, e.cz + q[1] * .98, .55 + .25 * h, .85 * h, .26 * h, .05 * h); glowAdd(e.cx, 1.98, e.cz, .4, .5 * h, .14 * h, .03 * h); if (d < hd && h > .2) { hd = d; hot = v; } } }
      else if (ty === 'turbine') { if (v.heat > .05) glowAdd(e.cx + q[0] * 1.08, 3.55, e.cz + q[1] * 1.08, .8 + .6 * v.heat, 1.1 * v.heat, .42 * v.heat, .1 * v.heat); }
      else if (ty === 'refinery') { if (v.heat > .1) glowAdd(e.cx + q[0] * .9 - q[1] * .82, 3.75, e.cz + q[1] * .9 + q[0] * .82, .7 + .2 * Math.sin(clock * 9 + e.id), 1.3 * v.heat, .5 * v.heat, .1 * v.heat); glowAdd(e.cx - q[0] * .62 + q[1] * .6, 5.05, e.cz - q[1] * .62 - q[0] * .6, .22, .8, .06, .03); }
      else if (ty === 'pylon') { const b = (clock + e.id * .3) % 2 < .25 ? 1 : .08; glowAdd(e.cx, 11.95, e.cz, .3 + .3 * b, 1.1 * b, .08 * b, .04 * b); }
      else if (ty === 'generator') { if (v.heat > .1) glowAdd(e.cx + q[0] * 1 + q[1] * .36, .62, e.cz + q[1] * 1 - q[0] * .36, .42, .5 * v.heat, .15 * v.heat, .03 * v.heat); }
      else if (ty === 'tesla') { const c = v.heat; if (c > .05) glowAdd(e.cx, GUN.tesla.y, e.cz, .6 + c * .9, .28 * c, .62 * c, 1.1 * c); }
      else if (night > .1 && v.pw > 0) glowAdd(e.cx, 4.95, e.cz, .16, .1 * night, .5 * night, .22 * night);
    }
    if (K) { const e = K.e, b = .8 + .2 * Math.sin(clock * 2.4), bl = Math.pow(Math.max(0, Math.sin(clock * 2.1)), 12); glowAdd(e.cx, 6.2, e.cz, 1.7, .2 * b, .42 * b, .62 * b); glowAdd(e.cx, 8.98, e.cz, .35 + bl * .5, .9 * bl + .1, .28 * bl + .03, .08 * bl); beam.visible = true; beam.position.set(e.cx, 7.6 + 23, e.cz); beam.material.uniforms.uK.value = (.16 + .34 * night) * b * (e.hp / e.maxHp); } else beam.visible = false;
    glow.done(false); cone.done();
    // Real lights go to the nearest lamps and glide when they change owner.
    if (night > .02) { lampVis.sort((a, b) => a.d - b.d); for (const s of spots) if (s.e && (!lampVis.includes(s.e) || lampVis.indexOf(s.e) > spots.length + 1)) s.out = true; for (let i = 0; i < Math.min(spots.length, lampVis.length); i++) { const v = lampVis[i]; if (spots.some(s => s.e === v && !s.out)) continue; const f = spots.find(s => !s.e) ; if (f) { f.e = v; f.k = 0; f.out = false; } else { let w = null; for (const s of spots) if (lampVis.indexOf(s.e) >= spots.length && !s.out) w = s; if (w) w.out = true; } } }
    for (const s of spots) { const v = s.e, on = v && views.get(v.id) === v && !s.out ? lampOn(v) : 0; s.k = tau(s.k, on, 7, dt); if (v && s.k < .02 && (s.out || !on)) { s.e = null; s.out = false; } s.l.intensity = s.k * 52; if (s.e) { const e = s.e.e, q = DIRS[e.rot]; s.l.position.set(e.cx + q[0] * .25, 4.7, e.cz + q[1] * .25); s.l.target.position.set(e.cx + q[0] * 2.6, 0, e.cz + q[1] * 2.6); s.l.target.updateMatrixWorld(); } }
    const cd = K ? (K.e.cx - eye.x) ** 2 + (K.e.cz - eye.z) ** 2 : 1e9; if (hot && hd < cd * .5 && hd < 400) { const e = hot.e, q = DIRS[e.rot]; pointK = tau(pointK, hot.heat * (.25 + .75 * night), 6, dt); point.color.setRGB(1, .38, .1); point.position.set(e.cx + q[0] * 1.5, 1, e.cz + q[1] * 1.5); point.intensity = pointK * 9; point.distance = 7; } else if (K) { pointK = tau(pointK, .25 + .75 * night, 4, dt); point.color.setRGB(.55, .82, 1); point.position.set(K.e.cx, 5.6, K.e.cz); point.intensity = pointK * 60; point.distance = 20; } else point.intensity = 0;
  }

  // ---- smoke, sparks, steam ------------------------------------------------------------------------------------------
  const fx = (n, ...a) => G.fx?.[n]?.(...a), UP = V3(0, 1, 0); let fxBudget = 0;
  const at = (e, x, y, z, out) => { const q = DIRS[e.rot]; return out.set(e.cx + q[0] * x - q[1] * z, y, e.cz + q[1] * x + q[0] * z); };
  function ambience(dt) {
    fxBudget = 8; const start = list.length ? (Math.abs(clock) * 60 | 0) % list.length : 0;
    for (let n = 0; n < list.length && fxBudget > 0; n++) {
      const v = list[(n + start) % list.length], e = v.e, hurt = 1 - e.hp / e.maxHp; if (hurt < .4 && v.sp < .3) continue; const c = v.insts[0]?.code & 3; if (!c || (e.cx - eye.x) ** 2 + (e.cz - eye.z) ** 2 > 4900) continue; v.smoke -= dt; if (v.smoke > 0) continue; const r = Math.random;
      if (hurt > .4 && e.type !== 'belt') { const bad = hurt > .7; fxBudget--; v.smoke = bad ? .16 + r() * .14 : .5 + r() * .4; tmp.set(e.cx + (r() - .5) * e.w * .6, Math.min(e.def.height, 4) * (.45 + r() * .4), e.cz + (r() - .5) * e.d * .6); fx('smoke', tmp, bad ? .8 : .5, bad ? 2.2 : 1.6, bad ? 0x17161a : 0x4a4a4e); if (bad && r() < .35) fx('sparks', tmp, UP, 5); continue; }
      if (v.sp < .3) continue;
      if (e.type === 'generator') { v.smoke = .22 + r() * .14; fxBudget--; fx('smoke', at(e, -.62, 2.95, -.42, tmp), .42, 2.6, 0x35363a); if (r() < .16) fx('emitSteam', at(e, .12, 1.7, 0, tmp), 1); }
      else if (e.type === 'furnace') { v.smoke = .4 + r() * .3; fxBudget--; fx('smoke', at(e, -.66, 2.7, -.64, tmp), .34, 2.2, 0x5a5654); if (r() < .3) fx('sparks', at(e, .95, 1, (r() - .5) * .4, tmp), tmp2.set(DIRS[e.rot][0], .6, DIRS[e.rot][1]), 4); }
      else if (e.type === 'assembler') { v.smoke = .1; if (v.heat > .5) { fxBudget--; v.smoke = .24 + r() * .3; const a = v.a; fx('sparks', at(e, a[0], 1.3 + a[2], a[1], tmp), UP, 4); } }
      else if (e.type === 'refinery') { v.smoke = .3 + r() * .2; fxBudget--; fx('smoke', at(e, .9, 3.8, .82, tmp), .5, 3, 0x2a2a2d); }
      else if (e.type === 'hall') { v.smoke = .4 + r() * .3; fxBudget--; fx('smoke', at(e, -1.9, 5.8, 1.8, tmp), .5, 2.8, 0x6a6864); if (r() < .4) fx('sparks', at(e, 1.2, 1.2, (r() - .5) * 2, tmp), UP, 5); }
      else if (e.type === 'turbine') { v.smoke = .3 + r() * .2; fxBudget--; fx('emitSteam', at(e, 1.08, 3.7, 0, tmp), 1.5); }
      else if (e.type === 'drill') { v.smoke = .5 + r() * .5; fxBudget--; fx('dust', at(e, .05 + (r() - .5) * .8, .15, (r() - .5) * .8, tmp), .4); }
      else v.smoke = 1;
    }
  }

  // ---- events ------------------------------------------------------------------------------------------------------
  const on = (n, f) => G.bus.on(n, f), changed = () => { topo++; wiresDirty = true; };
  const quiet = new Set(); // silent placements skip the pop-in; fx.js does the dust, sparks and blasts for the rest
  on('place', ({ ent, silent, turned }) => { changed(); if (silent && !turned) quiet.add(ent.id); });
  on('remove', changed);
  on('ent:hurt', ({ ent, amount }) => { const v = views.get(ent?.id); if (v) v.hit = Math.min(1, v.hit + .3 + amount / 80); });
  on('ent:die', ({ ent }) => { if (!ent || ent.w < 2) return; const h = Math.min(ent.def.height * .45, 1.8); fx('debris', V3(ent.cx, h, ent.cz), 2 + ent.w * 3, 0xb9b4a8, 5 + ent.w); fx('debris', V3(ent.cx, h, ent.cz), 1 + ent.w * 2, 0xc04a0a, 6 + ent.w); });
  on('power:changed', () => { wiresDirty = true; topo++; });

  // ---- icons ---------------------------------------------------------------------------------------------------------
  const icons = {}; let studio = null;
  function openStudio() {
    const R = G.renderer, sc = new THREE.Scene(), env = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 d; void main() { vec3 n = normalize(d); float y = n.y * .5 + .5; vec3 c = mix(vec3(.10, .12, .14), vec3(.75, .92, 1.08), smoothstep(.25, 1., y)); c += vec3(6., 4.6, 3.4) * smoothstep(.86, .93, dot(n, normalize(vec3(-.45, .75, .6)))); c += vec3(1.2, 1.7, 2.2) * smoothstep(.8, .95, dot(n, normalize(vec3(.8, .25, -.6)))); gl_FragColor = vec4(c, 1.); }' }));
    env.add(ball); const pm = new THREE.PMREMGenerator(R); sc.environment = pm.fromScene(env, .02).texture; pm.dispose(); sc.environmentIntensity = .85; ball.geometry.dispose(); ball.material.dispose();
    const key = new THREE.DirectionalLight(0xfff0dc, 3.4), rim = new THREE.DirectionalLight(0x9fd4ff, 1.8), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 60); key.position.set(-.35, 1, .75); rim.position.set(.6, .35, -1); sc.add(key, rim, new THREE.HemisphereLight(0xcfe6f2, 0x40444a, .9));
    const N = 96, hi = new THREE.WebGLRenderTarget(N * 3, N * 3, { type: THREE.HalfFloatType, samples: 4 }), lo = new THREE.WebGLRenderTarget(N, N, { depthBuffer: false }); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { t: { value: hi.texture } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `uniform sampler2D t; void main() { vec4 s = vec4(0.); ivec2 b = ivec2(gl_FragCoord.xy) * 3; for (int y = 0; y < 3; y++) for (int x = 0; x < 3; x++) { vec4 c = texelFetch(t, b + ivec2(x, y), 0); c.rgb = max(c.rgb, 0.); c.rgb = c.rgb * (2.51 * c.rgb + .03) / (c.rgb * (2.43 * c.rgb + .59) + .14); s += vec4(min(c.rgb, 1.) * min(c.a, 1.), min(c.a, 1.)); } vec3 c = s.rgb / max(s.a, 1e-4); c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); gl_FragColor = vec4(c, s.a / 9.); }` })), qs = new THREE.Scene(), qc = new THREE.Camera(); q.frustumCulled = false; qs.add(q);
    const cv = document.createElement('canvas'); cv.width = cv.height = N; return studio = { sc, cam, hi, lo, qs, qc, cv, N, px: new Uint8Array(N * N * 4) };
  }
  const POSES = { inserter: [.75, 0, 0, .02], turret: [-.35, .12, 0, 0], mortar: [-.3, .5, 0, 0], assembler: [.15, .1, .1, 0], drill: [0, .12, 0, 0], locker: [1.1, 0, 0, 0], core: [.6, 0, 0, 0], terminal: [.4, .3, -.6, 0], hall: [.6, 0, 0, 0], cannon: [-.4, .08, 0, 0], flak: [-.4, .6, 0, 0], howitzer: [-.5, .5, 0, 0], cram: [-.45, .45, 0, .3], cbradar: [-.5, 0, 0, 0], pump: [.12, .6, 0, 0], station: [.5, 0, 0, 0] };
  function icon(type) {
    if (icons[type] !== undefined) return icons[type]; const b = G.cfg.BUILDINGS[type], item = b ? null : G.cfg.ITEMS[type]; if (!item && !b) return ''; let url = '';
    try {
      const S = studio ?? openStudio(), R = G.renderer, bits = [], add = (key, yaw = 0, at = [0, 0, 0], pose) => { const t = kind(key), g = new THREE.BufferGeometry(); for (const k in t.geo.attributes) g.setAttribute(k, t.geo.attributes[k]); g.setIndex(t.geo.index); g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(pose ?? [0, 0, 0, 0]), 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array([1, .8, 0, 1]), 4)); const m = new THREE.InstancedMesh(g, t.mat, 1); m.setMatrixAt(0, bm.makeRotationY(yaw).setPosition(...at)); m.box = t.geo.boundingBox; m.yaw = yaw; m.at = at; bits.push(m); };
      if (item) { const g = buildItem(type, 0); g.setAttribute('iA', REST); g.setAttribute('iB', RESTB); const m = new THREE.InstancedMesh(g, itemMat, 1); m.setMatrixAt(0, bm.identity()); m.box = g.boundingBox; m.at = [0, 0, 0]; m.yaw = 0; bits.push(m); }
      else if (SEG[type]) { for (const x of [-1, 0, 1]) { add(SEG[type][0], 0, [0, 0, x]); for (const s of [1, 3]) add(SEG[type][1], -s * HP, [0, 0, x]); } } else if (type === 'gate') add('gate', HP); else if (type === 'belt') { add('belt', 0, [.5, 0, 0]); add('belt', 0, [-.5, 0, 0]); } else { let ps = POSES[type]; if (type === 'inserter') { const v = { e: { arm: 1, parm: 1, rot: 0, gx: 9e5, gz: 0 }, reach: [[1, tipY], [1, tipY]] }; ps = new Float32Array(4); armPose(v, v.e, ps); ps[0] = -.15; } add(type, 0, [0, 0, 0], ps); if (type === 'lab') add('labglass'); }
      // three-quarter view from the front right, framed on the projected silhouette
      const dir = item ? tmp.set(.62, .78, .86) : tmp.set(.86, type === 'belt' ? .85 : .62, .8); dir.normalize(); S.cam.position.copy(dir).multiplyScalar(30); S.cam.lookAt(0, 0, 0); S.cam.updateMatrixWorld(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const c = V3(); for (const m of bits) { S.sc.add(m); m.frustumCulled = false; const P = m.geometry.attributes.position, rg = item ? null : POSES[type]; m.getMatrixAt(0, bm); for (let i = 0; i < P.count; i += rg || type === 'inserter' ? 1 : 2) { c.fromBufferAttribute(P, i); if (!item) posed(type, c, m); c.applyMatrix4(bm).applyMatrix4(S.cam.matrixWorldInverse); x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y); } }
      if (type === 'pole' || type === 'lamp' || type === 'pylon') y0 = y1 - (y1 - y0) * (type === 'lamp' ? .42 : .47); const h = Math.max(x1 - x0, y1 - y0) * .53, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; Object.assign(S.cam, { left: cx - h, right: cx + h, top: cy + h, bottom: cy - h }); S.cam.updateProjectionMatrix();
      const old = R.getRenderTarget(), col = R.getClearColor(new THREE.Color()), al = R.getClearAlpha(), sh = R.shadowMap.autoUpdate, ac = R.autoClear, nt = U.uNight.value, tm = R.toneMapping; R.shadowMap.autoUpdate = false; R.autoClear = true; U.uNight.value = .8; R.toneMapping = THREE.NoToneMapping; R.setClearColor(0, 0); R.setRenderTarget(S.hi); R.render(S.sc, S.cam); R.setRenderTarget(S.lo); R.render(S.qs, S.qc); R.readRenderTargetPixels(S.lo, 0, 0, S.N, S.N, S.px);
      R.setRenderTarget(old); R.setClearColor(col, al); R.shadowMap.autoUpdate = sh; R.autoClear = ac; R.toneMapping = tm; U.uNight.value = nt; for (const m of bits) { S.sc.remove(m); m.dispose(); }
      const g2 = S.cv.getContext('2d'), im = g2.createImageData(S.N, S.N); for (let y = 0; y < S.N; y++) im.data.set(S.px.subarray((S.N - 1 - y) * S.N * 4, (S.N - y) * S.N * 4), y * S.N * 4); g2.putImageData(im, 0, 0); url = S.cv.toDataURL('image/png');
    } catch (err) { console.error('[factoryview] icon', type, err); }
    return icons[type] = url;
  }
  // The same joint maths as the shader, for framing icons.
  const posed = (() => { const u = {}, ax = V3(), pv2 = V3(), qt = new THREE.Quaternion(); return (type, p, m) => { const r = u[type] ??= rigUniforms(type), E = m.geometry.attributes.aExt, A = m.geometry.attributes.iA.array; let j = E.getY(m.cur = (m.cur ?? -1) + 1) | 0; for (let i = 0; i < 5 && j; i++) { const P = r.uJP.value, X = r.uJA.value, C = r.uJC.value, o = j * 4, v = A[0] * C[o] + A[1] * C[o + 1] + A[2] * C[o + 2] + A[3] * C[o + 3]; ax.set(X[o], X[o + 1], X[o + 2]); if (X[o + 3] < .5) p.sub(pv2.set(P[o], P[o + 1], P[o + 2])).applyQuaternion(qt.setFromAxisAngle(ax, v)).add(pv2); else p.addScaledVector(ax, X[o + 3] < 1.5 ? v : X[o + 3] < 2.5 ? Math.sin(v) : Math.max(0, v)); j = P[o + 3] | 0; } }; })();

  // ---- frame -------------------------------------------------------------------------------------------------------
  const stats = { calls: 0, tris: 0, ents: 0, items: 0, ms: 0 };
  function update(dt) {
    const fac = F(); if (!fac?.entities) return; const t0 = performance.now(); dt = Math.min(dt || 0, .1); clock += dt; U.uT.value = clock % 3600; U.uScroll.value = (U.uScroll.value + dt * G.cfg.BUILDINGS.belt.speed * (G.mods?.beltSpeed ?? 1)) % 1;
    if (list.length !== fac.entities.size || --sweep < 0 || lastTopo !== topo) { sweep = 45; lastTopo = topo; sync(); }
    see();
    for (let n = 0; n < list.length; n++) {
      const v = list[n], e = v.e; if (quiet.size && quiet.delete(v.id)) v.pop = -1; if (v.rot !== e.rot || v.end !== e.end || (e.type === 'belt' && v.from !== e.from)) shape(v); else if (v.topo !== topo) { v.topo = topo; v.reach = null; if ((SEG[e.type] || e.type === 'gate') && armsOf(e) !== v.arms) shape(v); }
      if (v.pop >= 0) { v.pop += dt / .42; if (v.pop >= 1) { v.pop = -1; place(v, 1); if (e.type === 'pole' || e.type === 'pylon') wiresDirty = true; } else place(v, v.pop); }
      // Things out of sight keep their clocks running but only pose now and then.
      const c = v.insts[0].code; if (!c && (n + sweep) % 6) { v.lag += dt; continue; } if (pose(v, dt + v.lag)) for (const i of v.insts) i.t.live = true; v.lag = 0;
    }
    if (wiresDirty) wires(); lights(dt); upload(); items(); ghost(); planned(); if (dt > 0) ambience(dt);
    stats.ents = list.length; stats.items = itemCount; stats.ms = performance.now() - t0;
  }
  let lastTopo = -1;
  function count() { let calls = 0, tris = 0; root.traverse(m => { if (!m.isMesh || !m.visible) return; const n = m.castShadow ? null : m.isInstancedMesh ? m.count : 1; if (n === 0) return; calls++; }); for (const k in T) for (const p of [T[k].near, T[k].dist, T[k].cast]) if (p?.n) tris += p.n * p.src.index.count / 3; for (const k in IT) for (const p of [IT[k].near, IT[k].far]) tris += p.n * p.src.index.count / 3; stats.calls = calls; stats.tris = tris; return stats; }
  let flagged = null, flagT = 0; function flag(e) { flagged = e; flagT = 12; }
  function preload() { for (const k of ['core', 'belt', 'beltL', 'beltR', 'splitter', 'tunnel', 'inserter', 'chest', 'drill', 'furnace', 'assembler', 'generator', 'pole', 'lab', 'labglass', 'wallcore', 'wallarm', 'bastcore', 'bastarm', 'bagcore', 'bagarm', 'razcore', 'razarm', 'gate', 'step', 'mine', 'turret', 'mortar', 'tesla', 'locker', 'lamp', 'transmitter', 'radio', 'motorpool', 'pump', 'refinery', 'hall', 'turbine', 'pylon', 'warehouse', 'terminal', 'depot', 'station', 'cannon', 'solar', 'dronehub', 'workbench', 'flak', 'helipad', 'howitzer', 'cram', 'cbradar']) kind(k); for (const id of itemIds) itemKind(id); }
  preload();
  return { update, icon, flag, stats, count, preload, setNight: v => { forced = v; }, root };
}
