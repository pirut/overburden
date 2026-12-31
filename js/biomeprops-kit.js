// Builder, material and far-tree baker behind the biome props. One material draws everything (bark, needles, rock, rust,
// canvas …): the vertex says which texture layer it wears and how it behaves, so any mix of props can share a batch.
//
// Vertex layout (identical for every prop, so all of them fit one BatchedMesh or InstancedMesh material):
//   position, normal, uv · aTint sqrt-linear colour · aFx = sway metres, flutter, layer, kind + 8 × cover type · aSurf = wear or metal, roughness, cover amount, occlusion
import * as THREE from 'three';
import { textures, need, layerData, touch, rng, S, L } from './biomeprops-tex.js';
import { BKit } from './buildingmodels.js';

export const KIND = { SOLID: 0, LEAF: 1, STONE: 2, FAR: 3, LAMP: 4, PAINT: 5, WINDOW: 6, ROOM: 7 }, COVER = { none: 0, snow: 1, moss: 2, sand: 3, ash: 4, local: 5, drift: 6 }; // local = whatever falls here: uPLocal = [cover, how much]; drift = that too, but moss is kept off it
// Cells of L.parts as [u0, v0, u1, v1]
const pc = (i, j, w = 1, h = 1) => [i / 4 + .004, j / 4 + .004, (i + w) / 4 - .004, (j + h) / 4 - .004];
export const PART = { glass: pc(0, 0, 2), headlamp: pc(2, 0), tail: pc(3, 0), grille: pc(0, 1, 2), radio: pc(2, 1), map: pc(3, 1), logend: pc(0, 2), tyre: pc(1, 2), roller: pc(2, 2), black: pc(3, 2), lamp: pc(0, 3), marks: pc(1, 3) };
// Drive these once a frame (biomeprops.js: updateProps). wet darkens and glosses everything, for rain.
export const propUniforms = { uPTime: { value: 0 }, uPWind: { value: new THREE.Vector3(.8, .6, .4) }, uPWet: { value: 0 }, uPGlow: { value: 1 }, uPNight: { value: 0 }, uPLocal: { value: new THREE.Vector2(2, .5) }, uPSeat: { value: new THREE.Vector2(1, 0) } }; // seat: cos and sin of the way the palace faces, for the lamps inside it
const hook = { uniforms: {}, head: '', sun: '1.' };
// The world may shade props by its own baked terrain shadow: head = GLSL declarations, sun = expression of (vec3 vWPos, vec3 wn). Call before the first draw.
export function setPropSun(o) { Object.assign(hook, o); }

const VS = /* glsl */`
  attribute vec4 aFx, aSurf; attribute vec3 aTint; uniform float uPTime; uniform vec3 uPWind; varying vec4 vFx, vSf; varying vec3 vTint, vWNor, vWPos, vRel; varying vec2 vPUv; varying float vPSeed;
  void propPose(inout vec3 p, inout vec3 n, mat4 im) {
    vec3 o = (modelMatrix * im * vec4(0., 0., 0., 1.)).xyz; mat3 b = mat3(im); float s2 = dot(b[0], b[0]), sc = sqrt(s2), kind = mod(aFx.w, 8.); vPSeed = fract(sin(dot(o.xz, vec2(12.71, 31.17))) * 437.58);
    if (kind > 2.5 && kind < 3.5) {
      #ifdef PROP_DEPTH
        vec3 v = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
      #else
        vec3 v = normalize(cameraPosition - o);
      #endif
      vec3 r = normalize(cross(vec3(0., 1., 0.), v) + vec3(1e-4, 0., 0.)), up = normalize(mix(vec3(0., 1., 0.), cross(v, r), smoothstep(.5, .95, v.y))); vec3 w = (r * p.x + up * p.y) * sc; vec3 nw = normalize(r * n.x * .85 + up * n.y + v * .55);
      p = w * b / s2; n = nw * b / sc;
    }
    float ph = dot(o.xz, vec2(.11, .17)), g = .55 + .45 * sin(uPTime * .7 + ph) * sin(uPTime * .31 + ph * 1.7); vec3 wp = o + b * p, d = vec3(uPWind.x, 0., uPWind.z) * (aFx.x * uPWind.y * sc * (g + .22 * sin(uPTime * 2.1 + ph * 3.)));
    d.y -= length(d.xz) * .18; d += vec3(sin(uPTime * 5.3 + wp.x * 3. + wp.y * 2.), sin(uPTime * 4.7 + wp.z * 3.1 + wp.y * 1.3) * .7, sin(uPTime * 6.1 + wp.z * 2.7 + wp.x)) * (aFx.y * uPWind.y * sc); p += d * b / s2;
  }
  #ifdef USE_BATCHING
    #define PROP_IM batchingMatrix
  #elif defined(USE_INSTANCING)
    #define PROP_IM instanceMatrix
  #else
    #define PROP_IM mat4(1.)
  #endif
`;
const POSE = 'mat4 pim = PROP_IM; vec3 rp = position, rn = normal; propPose(rp, rn, pim); vPUv = uv; vFx = aFx; vSf = aSurf; vTint = aTint * aTint; vWNor = mat3(modelMatrix) * mat3(pim) * rn; vWPos = (modelMatrix * pim * vec4(rp, 1.)).xyz; vRel = vWPos - (modelMatrix * pim * vec4(0., 0., 0., 1.)).xyz + vPSeed * 7.;';
const FS = /* glsl */`
  const vec4 LAMPS[9] = vec4[](vec4(-1.2, 10.7, 0., 1.7), vec4(5.6, 7.0, 0., .75), vec4(3.4, 6.4, 7.6, .8), vec4(3.4, 6.4, -7.6, .8), vec4(-5., 6.2, 8.4, .7), vec4(-5., 6.2, -8.4, .7), vec4(-6.8, 7.6, 0., .5), vec4(5.2, 12.2, 6., 1.25), vec4(5.2, 12.2, -5.5, 1.1));
  precision highp sampler2DArray; uniform sampler2DArray uPTex, uPNrm; uniform float uPWet, uPGlow, uPNight; uniform vec2 uPLocal, uPSeat; varying vec4 vFx, vSf; varying vec3 vTint, vWNor, vWPos, vRel; varying vec2 vPUv; varying float vPSeed;
  float gRo, gMe, gAo; vec3 gBump, gEm; bool gLeaf; int gK;
  // Near: a crisp edge. Further off, where needles are finer than a pixel, the threshold is scattered so a spray thins out instead of clogging into a solid leaf.
  void propCut(vec4 t, vec2 dx, vec2 dy, float far) { float mip = .5 * log2(max(dot(dx, dx), dot(dy, dy)) * 262144.), n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); if (t.a * (1. + max(0., mip) * .07) < mix(.5, .16 + n * .72, smoothstep(.4, 2.2, mip) * far)) discard; }
`;
const ALBEDO = /* glsl */`
  { gK = int(mod(vFx.w, 8.) + .5); int cov = int(vFx.w / 8. + .02); float ly = floor(vFx.z + .5); vec2 dx = dFdx(vPUv), dy = dFdy(vPUv); vec3 rx = dFdx(vRel), ry = dFdy(vRel), wn = normalize(vWNor); bool room = gK == 7; if (room) gK = 0; gLeaf = gK == 1 || gK == 3; if (!gl_FrontFacing && !gLeaf) wn = -wn;
    vec4 t, m; gBump = vec3(0.); gEm = vec3(0.);
    if (gK == 2) {
      vec3 w = pow(abs(wn), vec3(5.)); w /= w.x + w.y + w.z; float q = vPUv.x; vec3 p = vRel * q; rx *= q; ry *= q; vec2 a = p.zy, b = p.xz, c = p.xy;
      t = textureGrad(uPTex, vec3(a, ly), rx.zy, ry.zy) * w.x + textureGrad(uPTex, vec3(b, ly), rx.xz, ry.xz) * w.y + textureGrad(uPTex, vec3(c, ly), rx.xy, ry.xy) * w.z;
      vec4 na = textureGrad(uPNrm, vec3(a, ly), rx.zy, ry.zy), nb = textureGrad(uPNrm, vec3(b, ly), rx.xz, ry.xz), nc = textureGrad(uPNrm, vec3(c, ly), rx.xy, ry.xy); m = na * w.x + nb * w.y + nc * w.z;
      vec4 big = textureGrad(uPNrm, vec3(c * .13 + a.x * .11, ly), rx.xy * .13, ry.xy * .13); t.rgb *= .72 + big.a * .56; na = na * 2. - 1.; nb = nb * 2. - 1.; nc = nc * 2. - 1.; gBump = vec3(nb.x * w.y + nc.x * w.z, na.y * w.x + nc.y * w.z, na.x * w.x + nb.y * w.y) * 1.1;
    } else { t = textureGrad(uPTex, vec3(vPUv, ly), dx, dy); m = textureGrad(uPNrm, vec3(vPUv, ly), dx, dy); if (gLeaf) propCut(t, dx, dy, gK == 1 ? 1. : .45); if (ly == ${L.birch}.) { float cd = distance(cameraPosition, vWPos); if (cd < 1. && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) > smoothstep(.35, 1., cd)) discard; } /* leaves in your face thin out */ gBump = vec3(m.xy * 2. - 1., 0.) * (ly == ${L.setts}. ? .55 : 1.15); if (ly == ${L.setts}.) t.rgb = mix(t.rgb, vec3(.30, .285, .255), .34); }
    if (room && ly == ${L.cloth}.) { t.rgb = mix(t.rgb, textureLod(uPTex, vec3(vPUv, ly), 9.).rgb, .78); gBump *= .4; } // somebody paints this house every year
    vec3 col = t.rgb * vTint; gRo = clamp(vSf.y * (.55 + m.z * .7), .04, 1.); gMe = 0.; gAo = vSf.w * (gLeaf ? 1. : .55 + .45 * smoothstep(.0, .6, m.a));
    if (gK == 5) { float hold = smoothstep(vSf.x - .09, vSf.x + .09, t.a); vec3 pt = vTint * (.72 + .5 * t.a) * (.9 + .2 * m.a); col = mix(t.rgb * .85, pt, hold); col *= 1. - .35 * smoothstep(.16, .0, abs(t.a - vSf.x + .06)) * step(.02, vSf.x); gRo = mix(.9, vSf.y * (.8 + .4 * (1. - t.a)), hold); }
    else if (gK == 0) { gMe = vSf.x; if (ly == ${L.plaster}.) { float gone = smoothstep(1.2, 1.7, t.r / max(t.b, .01)) * (1. - smoothstep(.57, .70, texture(uPNrm, vec3(vec2(vRel.x + vRel.z + vPSeed * 7., vRel.y) * .061, ${L.rock}.)).a)); col = mix(col, vTint * vec3(.62, .605, .565), gone); gBump *= 1. - gone; 
      #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
        col *= vColor.rgb * vColor.rgb * vColor.rgb;
      #endif
      col *= mix(vec3(.60, .575, .53), vec3(1.), smoothstep(-.1, .95, vWPos.y + (texture(uPNrm, vec3(vRel.xz * .21 + vRel.zx * .13, float(${L.rock}))).a - .5) * 1.1)); } } else if (gK == 4) { gEm = t.rgb * vTint * vSf.x * 9. * uPGlow; col *= .4; }
    else if (gK == 6) { float h = fract(vSf.x * 7.31 + vPSeed * 3.7), lit = step(vSf.x, .995) * step(h, .6), cur = step(.45, fract(h * 9.7)), along = vRel.x + vRel.z, nearby = exp(-min(6., length(rx) * 30.));
      float fold = sin(along * 41. + sin(along * 13.) * 2.) * nearby; vec2 sh = vec2(along * 1.7, vRel.y * 2.4), ci = floor(sh); float box = fract(sin(dot(ci, vec2(12.9898, 78.233)) + h * 40.) * 43758.5453), inside = mix(1., step(box * .85, fract(sh.y)) * .75 + .25, nearby) * (.4 + .6 * fract(vRel.y * .33)); // folds in a curtain, or shelves against the light
      col = vTint * mix(1., 2.1 + .55 * fold, cur); gRo = mix(.07, .3, cur); gBump = vec3(0.); gAo = 1.; gEm = mix(vec3(1., .50, .19), vec3(1., .68, .36), fract(h * 31.)) * lit * uPNight * mix(.42 * inside, .2 + .07 * fold, cur); }
    col *= .88 + .24 * vPSeed;
    float covA = vSf.z; if (cov == 5) { cov = int(uPLocal.x + .5); covA *= uPLocal.y; } else if (cov == 6) { cov = int(uPLocal.x + .5); covA *= uPLocal.y; if (cov == 2) cov = 0; }
    if (cov > 0) {
      float hi = texture(uPNrm, vec3(vWPos.xz * .31, ${L.rock}.)).a, lo = texture(uPNrm, vec3(vWPos.xz * .043 + .4, ${L.rock}.)).a, up = gLeaf ? (gl_FrontFacing ? .30 + .62 * wn.y : -.6) : wn.y, th = mix(1.25, -.05, covA), k = smoothstep(th - .12, th + .16, up + (hi - .5) * .55 + (lo - .5) * .4 + (gLeaf ? dot(t.rgb, vec3(1.4)) - .25 : (m.a - .5) * .5));
      vec3 cc = cov == 1 ? mix(vec3(.58, .68, .80), vec3(.86, .90, .95), .35 + .65 * hi) : cov == 2 ? mix(vec3(.022, .036, .008), vec3(.115, .150, .030), clamp(hi * 1.3 - .1 + (m.a - .5) * .4, 0., 1.)) : cov == 3 ? mix(vec3(.40, .28, .165), vec3(.62, .47, .30), hi) : mix(vec3(.020), vec3(.075, .070, .066), hi);
      col = mix(col, cc, k); gRo = mix(gRo, cov == 1 ? .72 : .97, k); gMe *= 1. - k; gBump *= 1. - k * (cov == 1 ? .75 : .35); gAo = mix(gAo, max(gAo, .8), k * .6);
    }
    float wet = uPWet * (gLeaf ? .5 : 1.); col *= 1. - .42 * wet * smoothstep(-.4, .6, wn.y + .3); gRo = mix(gRo, gRo * .38, wet * smoothstep(-.1, .8, wn.y + (m.a - .5) * .4));
    if (room) { // indoors in the palace, by its own lamps: the hall has its set and the office has another. Nothing here lights the outside of a wall
      vec3 q = vRel - vPSeed * 7., n = vec3(wn.x * uPSeat.x - wn.z * uPSeat.y, wn.y, wn.x * uPSeat.y + wn.z * uPSeat.x), p = vec3(q.x * uPSeat.x - q.z * uPSeat.y, q.y, q.x * uPSeat.y + q.z * uPSeat.x);
      if (abs(p.x) < 8.93 && abs(p.z) < 10.7) { bool off = p.y > 8.05 && p.x > 1.76; float s = off ? .10 : .07; for (int i = 0; i < 9; i++) { if (off != (i > 6)) continue; vec3 l = LAMPS[i].xyz - p; float d2 = dot(l, l); s += LAMPS[i].w * (.35 + .65 * max(0., dot(n, l) / sqrt(d2 + .01))) / (1. + d2 * .055); } gEm = col * vec3(1.12, .90, .64) * s; gAo *= .45; } }
    diffuseColor.rgb *= col; }`;
const NORMAL = /* glsl */`
  { if (gLeaf) normal *= faceDirection; else if (gK == 2) normal = normalize(normal + (viewMatrix * vec4(gBump, 0.)).xyz); else {
      vec3 q1 = dFdx(-vViewPosition), q2 = dFdy(-vViewPosition); vec2 s1 = dFdx(vPUv), s2 = dFdy(vPUv); vec3 a = cross(q2, normal), b = cross(normal, q1), T = a * s1.x + b * s2.x, B = a * s1.y + b * s2.y; float d = max(dot(T, T), dot(B, B)); if (d > 0.) { d = inversesqrt(d); normal = normalize(normal + (T * gBump.x + B * gBump.y) * d); } } }`;
let shared = null;
export function propMaterial() {
  if (shared) return shared; const { tex, nrm } = textures(), base = { uPTex: { value: tex }, uPNrm: { value: nrm }, ...propUniforms };
  const mt = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, metalness: 0 }); mt.name = 'biomeprops'; mt.envMapIntensity = 1;
  mt.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, base, hook.uniforms); const put = (k, a, b) => { if (!sh[k].includes(a)) console.warn('[biomeprops] shader hook missing:', a); sh[k] = sh[k].replace(a, b); };
    put('vertexShader', 'void main() {', VS + 'void main() {'); put('vertexShader', '#include <beginnormal_vertex>', POSE + ' vec3 objectNormal = rn;'); put('vertexShader', '#include <begin_vertex>', 'vec3 transformed = rp;');
    put('fragmentShader', 'void main() {', FS + hook.head + '\nvoid main() {'); put('fragmentShader', '#include <map_fragment>', ALBEDO); put('fragmentShader', '#include <roughnessmap_fragment>', 'float roughnessFactor = gRo;'); put('fragmentShader', '#include <metalnessmap_fragment>', 'float metalnessFactor = gMe;'); put('fragmentShader', '#include <normal_fragment_maps>', NORMAL); put('fragmentShader', '#include <emissivemap_fragment>', 'totalEmissiveRadiance = gEm;');
    // Leaves pass light: a soft wrap everywhere and a strong glow when you look through them at the sun.
    put('fragmentShader', '#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/(directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*;)/, `$1 { vec3 wn = normalize(vWNor); directLight.color *= clamp(${hook.sun}, 0., 1.); }`));
    put('fragmentShader', '#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n if (gLeaf) { material.specularColor *= .4; material.specularF90 = .12; }'); // needles don't mirror the sky
    put('fragmentShader', '#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        if (gLeaf) { vec3 l = directLight.direction; float back = pow(clamp(dot(geometryViewDir, -l), 0., 1.), 3.), wrap = 1. - clamp(dot(normal, l), 0., 1.); reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1.1, 1.08, .72) * RECIPROCAL_PI * (wrap * .32 + back * .9) * (.25 + .75 * gAo); }
      #endif`);
    put('fragmentShader', '#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gAo; reflectedLight.indirectSpecular *= gAo * gAo; reflectedLight.directDiffuse *= mix(1., gAo, gLeaf ? .55 : .3); reflectedLight.directSpecular *= gAo;');
  };
  mt.customProgramCacheKey = () => 'biomeprops1' + hook.sun; mt.shadowSide = THREE.DoubleSide;
  // Shadow pass: same pose, same cut-out. Assign to mesh.customDepthMaterial.
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); dm.name = 'biomeprops.depth';
  dm.onBeforeCompile = sh => { Object.assign(sh.uniforms, base); sh.vertexShader = sh.vertexShader.replace('void main() {', '#define PROP_DEPTH\n' + VS + 'void main() {').replace('#include <begin_vertex>', POSE + ' vec3 transformed = rp;'); sh.fragmentShader = sh.fragmentShader.replace('void main() {', FS + '\nvoid main() {').replace('#include <map_fragment>', 'if (mod(vFx.w, 2.) > .5 && mod(vFx.w, 8.) < 3.5) { vec4 t = texture(uPTex, vec3(vPUv, floor(vFx.z + .5))); propCut(t, dFdx(vPUv), dFdy(vPUv), .8); }'); };
  dm.customProgramCacheKey = () => 'biomeprops1d'; mt.userData.depth = dm; return shared = mt;
}

// ---- geometry builder ------------------------------------------------------------------------------------------
const { PI, sin, cos, sqrt, abs, max, min, hypot, floor, pow } = Math, TAU = PI * 2, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), _v = V(), _n = V(), _c = new THREE.Color();
export { V, TAU, PI };
const DENS = { [L.bark]: .7, [L.birchbark]: .9, [L.wood]: .8, [L.planks]: .9, [L.rock]: .42, [L.strata]: .36, [L.concrete]: .38, [L.metal]: .6, [L.corrugated]: 1.6, [L.cloth]: .7, [L.net]: .55, [L.masonry]: .5, [L.straw]: .9, [L.soil]: .55, [L.plaster]: .4, [L.rooftile]: .75, [L.setts]: .5 }; // texture repeats per metre
export class Prop {
  constructor(seed = 1, lod = 0) { this.r = rng(seed); this.lod = lod; this.P = []; this.N = []; this.U = []; this.T = []; this.F = []; this.Q = []; this.I = []; this.M = new THREE.Matrix4(); this.NM = new THREE.Matrix3(); this.stack = []; this.set(L.wood); }
  get n() { return this.P.length / 3; } get tris() { return this.I.length / 3; }
  R(a = 0, b = 1) { return a + (b - a) * this.r(); }
  push(at = [0, 0, 0], rot = [0, 0, 0], s = 1) { this.stack.push(this.M.clone()); this.M.multiply(new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), typeof s === 'number' ? V(s, s, s) : V(...s))); this.NM.getNormalMatrix(this.M); return this; }
  pop() { this.M = this.stack.pop(); this.NM.getNormalMatrix(this.M); return this; }
  // What the next parts are made of. c = tint (sRGB hex, white = the texture's own colour).
  set(l, o = {}) { need(l); _c.set(o.c ?? 0xffffff); const dk = l <= L.twigs || l === L.net || l === L.scrub ? KIND.LEAF : l === L.metal || l === L.corrugated ? KIND.PAINT : KIND.SOLID; this.s = { l, k: o.k ?? dk, t: [sqrt(_c.r), sqrt(_c.g), sqrt(_c.b)], x: o.wear ?? o.metal ?? o.glow ?? (dk === KIND.PAINT ? .35 : 0), y: o.rough ?? 1, z: o.cover ?? 0, ct: COVER[o.type ?? 'none'], ao: o.ao ?? 1, d: o.dens ?? DENS[l] ?? 1 }; return this; }
  vert(x, y, z, nx, ny, nz, u, v, ao = 1, sw = 0, fl = 0) { const s = this.s; _v.set(x, y, z).applyMatrix4(this.M); _n.set(nx, ny, nz).applyMatrix3(this.NM).normalize(); this.P.push(_v.x, _v.y, _v.z); this.N.push(_n.x, _n.y, _n.z); this.U.push(u, v); this.T.push(...s.t); this.F.push(sw, fl, s.l, s.k + 8 * s.ct); this.Q.push(s.x, s.y, s.z, min(1, ao * s.ao)); return this.n - 1; }
  tri(a, b, c) { this.I.push(a, b, c); return this; } quad(a, b, c, d) { this.I.push(a, b, c, a, c, d); return this; }
  // Smooth normals for the vertices added since `from`, using the triangles added since `it`.
  smooth(from, it) { const P = this.P, N = this.N, a = V(), b = V(), c = V(); for (let i = from * 3; i < N.length; i++) N[i] = 0; for (let i = it; i < this.I.length; i += 3) { const [p, q, r] = [this.I[i] * 3, this.I[i + 1] * 3, this.I[i + 2] * 3]; a.set(P[q] - P[p], P[q + 1] - P[p + 1], P[q + 2] - P[p + 2]); b.set(P[r] - P[p], P[r + 1] - P[p + 1], P[r + 2] - P[p + 2]); c.crossVectors(a, b); for (const k of [p, q, r]) { N[k] += c.x; N[k + 1] += c.y; N[k + 2] += c.z; } } for (let i = from * 3; i < N.length; i += 3) { const l = hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } return this; }
  // Surface from fn(u, v) → [x, y, z] on an nu × nv grid. loop closes u. flip turns it inside out.
  sheet(nu, nv, fn, o = {}) {
    const from = this.n, it = this.I.length, [u0, v0, u1, v1] = o.uv ?? [0, 0, 1, 1]; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = fn(u, v); this.vert(...p, 0, 1, 0, u0 + (u1 - u0) * u, v0 + (v1 - v0) * v, o.ao ? o.ao(u, v) : 1, o.sway ? o.sway(u, v) : 0, o.flutter ? o.flutter(u, v) : 0); }
    const w = nu + 1; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = from + j * w + i, b = a + 1, c = a + w + 1, d = a + w; o.flip ? this.quad(a, d, c, b) : this.quad(a, b, c, d); }
    this.smooth(from, it); if (o.loop) for (let j = 0; j <= nv; j++) { const a = (from + j * w) * 3, b = (from + j * w + nu) * 3; for (let k = 0; k < 3; k++) this.N[a + k] = this.N[b + k] = this.N[a + k] + this.N[b + k]; const l = hypot(this.N[a], this.N[a + 1], this.N[a + 2]) || 1; for (let k = 0; k < 3; k++) { this.N[a + k] /= l; this.N[b + k] /= l; } } return this;
  }
  // Tapered tube through [x, y, z, radius] points: trunks, limbs, pipes, ropes. around = repeats of the texture round it.
  tube(pts, seg = 6, o = {}) {
    const from = this.n, d = this.s.d, T = V(), X = V(), Y = V(), prev = V(), w = seg + 1; let len = 0; const around = o.around ?? max(1, Math.round(TAU * pts[0][3] * d)), rot = o.rot ?? 0;
    pts.forEach((p, i) => { const a = pts[max(0, i - 1)], b = pts[min(pts.length - 1, i + 1)]; T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); if (!i) X.set(1, 0, 0).addScaledVector(T, -T.x).lengthSq() < .05 ? X.set(0, 0, 1).addScaledVector(T, -T.z).normalize() : X.normalize(); else X.copy(prev).addScaledVector(T, -prev.dot(T)).normalize(); prev.copy(X); Y.crossVectors(T, X); if (i) len += hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]);
      for (let j = 0; j <= seg; j++) { const an = j / seg * TAU + rot, c = cos(an), s = sin(an), nx = X.x * c + Y.x * s, ny = X.y * c + Y.y * s, nz = X.z * c + Y.z * s, r = p[3] * (o.bump ? o.bump(j / seg, i / (pts.length - 1)) : 1); this.vert(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz, j / seg * around, len * d, o.ao ? o.ao(i / (pts.length - 1), j / seg) : 1); } });
    for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < seg; j++) { const a = from + i * w + j; this.quad(a, a + 1, a + w + 1, a + w); }
    if (o.end !== undefined) for (const [i, s] of [[0, -1], [pts.length - 1, 1]]) if (o.end === 'both' || (s > 0) === (o.end === 'top')) this.disc(pts[i], pts[max(0, min(pts.length - 1, i - s))], seg, s, o.endPart ?? 'logend', o.bump ? j => o.bump(j / seg, i ? 1 : 0) : null, rot); return this;
  }
  disc(p, q, seg, s, part, bump, rot = 0) { // end grain on a cut log
    const keep = this.s, T = V(p[0] - q[0], p[1] - q[1], p[2] - q[2]).normalize(), X = V(1, 0, 0).addScaledVector(T, -T.x); if (X.lengthSq() < .05) X.set(0, 0, 1).addScaledVector(T, -T.z); X.normalize(); const Y = V().crossVectors(T, X); this.set(L.parts, { rough: 1.2 }); this.s.z = keep.z * .5; this.s.ct = keep.ct; const [u0, v0, u1, v1] = PART[part], um = (u0 + u1) / 2, vm = (v0 + v1) / 2, c = this.vert(p[0], p[1], p[2], T.x, T.y, T.z, um, vm); let last; for (let j = 0; j <= seg; j++) { const a = j / seg * TAU * s + rot, r = p[3] * (bump ? bump(s > 0 ? j : seg - j) : 1), x = cos(a), y = sin(a), k = this.vert(p[0] + (X.x * x + Y.x * y) * r, p[1] + (X.y * x + Y.y * y) * r, p[2] + (X.z * x + Y.z * y) * r, T.x, T.y, T.z, um + x * (u1 - u0) * .48, vm + y * (v1 - v0) * .48); if (j) this.tri(c, last, k); last = k; } this.s = keep; return this;
  }
  // Box with metric UVs. Grain (texture v) follows the longest side.
  box(w, h, d, at = [0, 0, 0], rot = [0, 0, 0], o = {}) {
    this.push(at, rot); const D = this.s.d, H = [w / 2, h / 2, d / 2], ou = this.r() * 3, ov = this.r() * 3, lng = w >= h && w >= d ? 0 : h >= d ? 1 : 2, sk = o.skip ?? '';
    for (let ax = 0; ax < 3; ax++) for (const s of [1, -1]) { if (sk.includes('xyz'[ax] + (s > 0 ? '+' : '-'))) continue; let u = (ax + 1) % 3, v = (ax + 2) % 3; if (u === lng) [u, v] = [v, u]; const n = [0, 0, 0]; n[ax] = s; const p = (a, b) => { const q = [0, 0, 0]; q[ax] = s * H[ax]; q[u] = a * H[u]; q[v] = b * H[v]; const uv = o.part ? [PART[o.part][a > 0 ? 2 : 0], PART[o.part][b > 0 ? 1 : 3]] : [a * H[u] * D + ou, b * H[v] * D + ov]; return this.vert(...q, ...n, ...uv); }; const a = p(-1, -1), b = p(1, -1), c = p(1, 1), e = p(-1, 1), even = (u + 1) % 3 === v; (s > 0) === even ? this.quad(a, b, c, e) : this.quad(a, e, c, b); }
    return this.pop();
  }
  // Beam between two points, square section
  beam(a, b, w, h = w, o = {}) { const A = V(...a), B = V(...b), d = B.clone().sub(A), l = d.length(), q = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), d.multiplyScalar(1 / l)), e = new THREE.Euler().setFromQuaternion(q); return this.box(l, h, w, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [e.x, e.y, e.z], o); }
  // Flat picture from the parts sheet, corners counter-clockwise seen from the front.
  decal(name, a, b, c, d, o = {}) { const keep = this.s; this.set(L.parts, { rough: 1, ...o }); const [u0, v0, u1, v1] = PART[name], e = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(V(d[0] - a[0], d[1] - a[1], d[2] - a[2])).normalize(), p = (q, u, v) => this.vert(...q, e.x, e.y, e.z, u, v); this.quad(p(a, u0, v1), p(b, u1, v1), p(c, u1, v0), p(d, u0, v0)); this.s = keep; return this; }
  // Hard-surface parts from the shared model kit. Part option L picks the layer (default painted metal), c the paint, wear how much has rusted.
  kit(fn, lod = this.lod) {
    const k = new BKit(lod); fn(k); const keep = this.s, a = V(), n = V(), nm = new THREE.Matrix3();
    for (const { raw, m, o } of k.parts) {
      this.set(o.L ?? L.metal, { c: o.c ?? 0x888888, wear: o.wear ?? (o.m > .8 ? .5 : .32), metal: undefined, rough: (o.r ?? .6) * 1.1, cover: o.cover ?? keep.z, k: o.k, dens: o.dens, glow: o.glow }); if (o.metal !== undefined) this.s.x = o.metal; this.s.ct = o.type ? COVER[o.type] : keep.ct; this.s.ao = o.ao ?? 1;
      const p = raw.pos, q = raw.nor, D = this.s.d, lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; for (let i = 0; i < p.length; i++) { lo[i % 3] = min(lo[i % 3], p[i]); hi[i % 3] = max(hi[i % 3], p[i]); } const e = hi.map((v, i) => v - lo[i]), lng = e[0] >= e[1] && e[0] >= e[2] ? 0 : e[1] >= e[2] ? 1 : 2, ou = this.r() * 3, ov = this.r() * 3, flip = m.determinant() < 0; nm.getNormalMatrix(m); const id = [0, 0, 0, 0, 0, 0];
      // Neighbouring triangles that share an edge reuse its two vertices.
      for (let i = 0; i < p.length; i += 9) { const odd = i / 9 & 1; for (let j = 0; j < 3; j++) { const c = i + j * 3; let g = -1; if (odd) for (let e = 0; e < 3 && g < 0; e++) { const f = i - 9 + e * 3; if (p[c] === p[f] && p[c + 1] === p[f + 1] && p[c + 2] === p[f + 2] && abs(q[c] - q[f]) + abs(q[c + 1] - q[f + 1]) + abs(q[c + 2] - q[f + 2]) < 1e-4) g = id[e]; } if (g < 0) { const ax = abs(q[c]) > abs(q[c + 1]) ? (abs(q[c]) > abs(q[c + 2]) ? 0 : 2) : abs(q[c + 1]) > abs(q[c + 2]) ? 1 : 2; let u = (ax + 1) % 3, v = (ax + 2) % 3; if (u === lng) [u, v] = [v, u]; a.set(p[c], p[c + 1], p[c + 2]).applyMatrix4(m); n.set(q[c], q[c + 1], q[c + 2]).applyMatrix3(nm); g = this.vert(a.x, a.y, a.z, n.x, n.y, n.z, p[c + u] * D + ou, p[c + v] * D + ov); } id[3 + j] = g; } flip ? this.tri(id[3], id[5], id[4]) : this.tri(id[3], id[4], id[5]); id[0] = id[3]; id[1] = id[4]; id[2] = id[5]; }
    } this.s = keep; return this;
  }
  // Boulder: a sphere cut by random planes, then roughened. Triplanar, so no seams. detail 3 = 1280 tris, 1 = 80.
  rock(rx, ry, rz, o = {}) {
    const g = new THREE.IcosahedronGeometry(1, o.detail ?? 3), src = g.attributes.position, map = new Map(), from = this.n, it = this.I.length, r = rng(o.seed ?? (this.r() * 1e9)), cuts = [...(o.blocky ? [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => { const y = (r() - .5) * .34, q = r() * .3 - .15, l = sqrt(1 + y * y); return [(a * cos(q) - b * sin(q)) / l, y / l, (a * sin(q) + b * cos(q)) / l, .60 + r() * .14]; }).concat([[(r() - .5) * .25, .97, (r() - .5) * .25, .58 + r() * .12]]) : []), ...Array.from({ length: o.cuts ?? 11 }, () => { const a = r() * TAU, y = r() * 2 - 1, q = sqrt(1 - y * y); return [q * cos(a), y, q * sin(a), (o.blocky ? .80 : o.keep ?? .72) + r() * (o.blocky ? .16 : .26)]; })], face = o.face ?? .78, act = [], ph = Array.from({ length: 9 }, () => r() * 9), keep = this.s, amp = o.rough ?? .05;
    const wob = (x, y, z, f) => sin(x * f + ph[0] + sin(z * f * .7 + ph[1]) * 1.4) * sin(y * f * 1.1 + ph[2] + sin(x * f * .6 + ph[3])) + sin(z * f * 1.2 + ph[4]) * sin(x * f * .9 + y * f * .5 + ph[5]) * .7; this.s = { ...keep, k: KIND.STONE }; const sink = o.sink ?? .18, dens = this.s.d;
    for (let i = 0; i < src.count; i += 3) { const id = []; for (let j = 0; j < 3; j++) { let x = src.getX(i + j), y = src.getY(i + j), z = src.getZ(i + j); const key = `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`; let q = map.get(key); if (q === undefined) { let k = 1, ac = null; for (const c of cuts) { const d = x * c[0] + y * c[1] + z * c[2]; if (d * k > c[3]) { k = c[3] / d; ac = c; } } act.push(ac && k < .985 ? ac : null); k += wob(x, y, z, 2.3) * amp * 1.3 + wob(x, y, z, 6.1) * amp * .55 + wob(x, y, z, 14) * amp * .22; const Y = (y * k + 1 - sink * 2) * ry; map.set(key, q = this.vert(x * k * rx, Y, z * k * rz, x, y, z, dens, 0, .45 + .55 * min(1, max(0, (Y + ry * .15) / (ry * .75))))); } id.push(q); } this.tri(...id); }
    this.smooth(from, it); // lean each normal toward the plane that cut it: broken faces, not a balloon
    act.forEach((c, i) => { if (!c) return; const j = (from + i) * 3; _n.set(c[0] / rx, c[1] / ry, c[2] / rz).normalize().applyMatrix3(this.NM).normalize(); const a = [this.N[j] * (1 - face) + _n.x * face, this.N[j + 1] * (1 - face) + _n.y * face, this.N[j + 2] * (1 - face) + _n.z * face], l = hypot(...a) || 1; for (let e = 0; e < 3; e++) this.N[j + e] = a[e] / l; });
    this.s = keep; return this;
  }
  // Set sway from height or anything else, after building. fn(x, y, z) → metres at a stiff breeze.
  sway(fn, from = 0) { for (let i = from; i < this.n; i++) this.F[i * 4] = fn(this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2]); return this; }
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.n, u8 = a => { const q = new Uint8Array(a.length); for (let i = 0; i < q.length; i++) q[i] = Math.round(min(1, max(0, a[i])) * 255); return q; }, t4 = new Float32Array(n * 3); t4.set(this.T);
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2)); g.setAttribute('aTint', new THREE.BufferAttribute(t4, 3)); g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.F, 4)); g.setAttribute('aSurf', new THREE.BufferAttribute(u8(this.Q), 4, true));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

// ---- far trees -------------------------------------------------------------------------------------------------
// Draws a finished model from the side into a 128 × 256 cell with a tiny software rasteriser, then stands it up as a two
// triangle card that turns to the camera. A card can't shade itself, so the depth of the crown is baked in. No renderer needed and every machine gets the same picture.
let slot = 0; const FL = [L.imp0, L.imp1, L.imp2];
export function impostor(p, o = {}) {
  const id = slot++; if (id >= 24) { console.warn('[biomeprops] out of far-tree slots'); return null; } const l = FL[id >> 3], col = id & 3, row = id >> 2 & 1, W = 256, Hh = 512, P = p.P, U = p.U, T = p.T, Q = p.Q, F = p.F, N = p.N; let hw = .1, top = .1; for (let i = 0; i < P.length; i += 3) { hw = max(hw, abs(P[i])); top = max(top, P[i + 1]); } hw *= 1.03; top *= 1.01;
  const zb = new Float32Array(W * Hh).fill(-1e9), C = new Float32Array(W * Hh * 4), lin = LIN, cache = {}; const tx = q => cache[q] ??= layerData(q);
  for (let i = 0; i < p.I.length; i += 3) {
    const a = p.I[i], b = p.I[i + 1], c = p.I[i + 2], X = q => (P[q * 3] / hw * .5 + .5) * W, Y = q => (1 - P[q * 3 + 1] / top) * Hh, x0 = X(a), y0 = Y(a), x1 = X(b), y1 = Y(b), x2 = X(c), y2 = Y(c), det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (abs(det) < .02) continue;
    const kind = F[a * 4 + 3] % 8, ct = F[a * 4 + 3] >> 3, D = tx(F[a * 4 + 2]), cov = Q[a * 4 + 2], front = det < 0, xa = max(0, floor(min(x0, x1, x2))), xb = min(W - 1, max(x0, x1, x2) | 0), ya = max(0, floor(min(y0, y1, y2))), yb = min(Hh - 1, max(y0, y1, y2) | 0), z = q => P[q * 3 + 2], ao = (Q[a * 4 + 3] + Q[b * 4 + 3] + Q[c * 4 + 3]) / 3, ny = (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) / 3, snowy = ct === 1 ? min(1, max(0, (kind === 1 ? (front ? .3 + ny * .6 : -.5) : ny) - (1.25 - cov * 1.3)) * 2.4) : 0;
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) { const px = x + .5, py = y + .5, w1 = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / det, w2 = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / det, w0 = 1 - w1 - w2; if (w0 < 0 || w1 < 0 || w2 < 0) continue; const zz = z(a) * w0 + z(b) * w1 + z(c) * w2, k = y * W + x; if (zz <= zb[k]) continue;
      const u = kind === 2 ? px / 99 : U[a * 2] * w0 + U[b * 2] * w1 + U[c * 2] * w2, v = kind === 2 ? py / 99 : U[a * 2 + 1] * w0 + U[b * 2 + 1] * w1 + U[c * 2 + 1] * w2, t = ((floor(v * S) & 511) * S + (floor(u * S) & 511)) * 4; if (kind === 1 && D[t + 3] < 118) continue; zb[k] = zz; const sh = kind === 1 ? (.18 + .54 * ao) * (.58 + .42 * min(1, max(0, zz / hw * .7 + .5))) * (.82 + .18 * (1 - y / Hh)) : (.35 + .65 * ao) * .72; for (let e = 0; e < 3; e++) { const tt = T[a * 3 + e]; C[k * 4 + e] = (lin[D[t + e]] * tt * tt * (1 - snowy) + [.70, .78, .87][e] * snowy) * sh; } C[k * 4 + 3] = 1; }
  }
  const D = layerData(l), avg = [0, 0, 0, 1e-6]; for (let i = 0; i < C.length; i += 4) if (C[i + 3]) { avg[0] += C[i]; avg[1] += C[i + 1]; avg[2] += C[i + 2]; avg[3]++; }
  for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) { let r = 0, g = 0, b = 0, n = 0; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const k = ((y * 2 + j) * W + x * 2 + i) * 4; if (C[k + 3]) { r += C[k]; g += C[k + 1]; b += C[k + 2]; n++; } } const o2 = ((row * 256 + y) * S + col * 128 + x) * 4, q = n ? [r / n, g / n, b / n] : [avg[0] / avg[3], avg[1] / avg[3], avg[2] / avg[3]]; for (let e = 0; e < 3; e++) D[o2 + e] = srgb(q[e]) * 255; D[o2 + 3] = x < 1 || x > 126 || y < 1 ? 0 : n * 63.75; }
  touch(l); const f = new Prop(1); f.set(l, { k: KIND.FAR, rough: o.rough ?? .9, ao: .95 }); const u0 = col / 4 + .004, u1 = (col + 1) / 4 - .004, v0 = row / 2 + .003, v1 = (row + 1) / 2 - .002, a = f.vert(-hw, 0, 0, -1, 0, 0, u0, v1), b = f.vert(hw, 0, 0, 1, 0, 0, u1, v1), c = f.vert(hw, top, 0, 1, .7, 0, u1, v0), d = f.vert(-hw, top, 0, -1, .7, 0, u0, v0); f.quad(a, b, c, d); for (let i = 0; i < 12; i += 3) f.N[i + 1] = [0, 0, .7, .7][i / 3]; f.sway((x, y) => y > 1 ? (o.sway ?? .25) : 0); const g = f.geometry(); g.boundingSphere.radius = max(g.boundingSphere.radius, hw); g.boundingBox.min.z = -hw; g.boundingBox.max.z = hw; return g;
}
const LIN = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= .04045 ? c / 12.92 : pow((c + .055) / 1.055, 2.4); }), srgb = c => c <= .0031308 ? c * 12.92 : 1.055 * pow(min(1, c), 1 / 2.4) - .055;
