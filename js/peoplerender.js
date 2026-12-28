// Instanced skinned people: every soldier who wears the same outfit is drawn in one call per material.
//
// HOW TO SUPPLY A PERSON (people.js)
//   export async function loadPeople(G, register) { register(id, person) ... }     called once by enemies.js
//   id      'role:look', role = 'runner', 'rifleman', 'sapper', 'marksman', 'grenadier' or 'heavy'. Each soldier picks one of the
//           looks of his role and side by his id, the same on every machine; a role without a look of that side borrows any other of
//           that side. Register the SAME person object under several roles and they share one table and one set of draws.
//   person  {
//     inverseBind: Float32Array(16 * 16)   one column-major Matrix4 per bone in BONES order: bind pose model space → bone space
//     meshes: [{                           any number of materials; keep it to about 3 per LOD
//       lod: 0 | 1 | 2,                    0 to ~20 m, 1 to ~45 m, 2 beyond; the coarsest one given also casts every shadow. Any subset will do
//       geometry: BufferGeometry           position, normal, uv, skinIndex (4 × uint8/uint16), skinWeight (4, sums to 1), index optional
//       material: { map, normalMap, roughnessMap, color, roughness, metalness, alphaTest, side, normalScale }   any MeshStandardMaterial fields, or a material of your own; its onBeforeCompile runs before ours
//       tint: 'skin' | 'hair' | 'cloth' | 'cloth2' | null      multiplied by this soldier's own colour for that group
//     }],
//     tints: { skin: [hex, ...], hair: [...], cloth: [...], cloth2: [...] }   palettes to pick from (default white)
//     row: (enemy, G) => number          optional palette row, asked once per soldier; the shader finds it in bt(NB * 3 + 2).w
//     irregular: true | false              optional: which side of the raiders wears it (enemy.irregular, set per person)
//     scale: number                       optional: body height against a 1.82 m man
//     dims: { hipX, thigh, shin, ankle, spine, chest, neck, shX, shY, upper, fore }   optional joint distances in metres, see DIM in
//           soldiermodels.js. Give the mesh's own and the rig bends exactly there. Leave out and the mesh is stretched to DIM.
//   }
//
// BONE SPACE. Origin at the joint, metres. Standing at ease, arms hanging: -Z is forward for every bone, +X the person's right, +Y up.
//   pelvis (mid hips, DIM.hipX to each hip joint 4 cm lower) · spine (+DIM.spine above it) · chest (+DIM.chest above the pelvis) · head (joint at the
//   base of the skull, +DIM.neck above the chest) · armL/R (shoulder joint) · foreL/R (elbow) · thighL/R · shinL/R (knee): each limb runs along -Y
//   to the next joint · handL/R: origin at the WRIST, fingers along -Y, thumb toward -Z, palm toward the body; model them curled as if holding a
//   grip · footL/R: origin at the ankle, sole DIM.ankle below, toes toward -Z.
// So for a mesh bound in any pose, inverseBind[bone] = inverse(matrix that places that bone's frame as described on the bound mesh).
import * as THREE from 'three';
import { SLOTS } from './soldiermodels.js';

export const BONES = SLOTS.slice(0, 16), NB = BONES.length;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, TEXELS = NB * 3 + 4, GROUP = { cloth: 0, skin: 1, hair: 2, cloth2: 3 }; // 3 texels per bone, then four tint rows; their w = flash, fade, palette row, spare

export function createPeople(G, { rows = 96 } = {}) {
  const kinds = new Map(), all = [], byPerson = new Map(), byRole = new Map(), uReveal = { value: 0 }, c = new THREE.Color(), zero = new Float32Array(TEXELS * 4);
  const HEAD = `attribute float aRow; attribute vec4 skinIndex, skinWeight; uniform highp sampler2D uBones;
    vec4 bt(int x) { return texelFetch(uBones, ivec2(x, int(aRow + .5)), 0); }
    void blend(out vec4 a, out vec4 b, out vec4 c) { a = b = c = vec4(0.); for (int k = 0; k < 4; k++) { float w = skinWeight[k]; if (w <= 0.) continue; int j = int(skinIndex[k] + .5) * 3; a += bt(j) * w; b += bt(j + 1) * w; c += bt(j + 2) * w; } }`;
  const skin = (sh, group) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n ${HEAD} varying vec4 vWear; varying float vHit;`)
      .replace('#include <beginnormal_vertex>', `vec4 b0, b1, b2; blend(b0, b1, b2); vec4 m0 = bt(${NB * 3}), m1 = bt(${NB * 3 + 1}); vWear = vec4(${group < 0 ? 'vec3(1.)' : `bt(${NB * 3 + group}).rgb`}, m1.w); vHit = m0.w; vec3 objectNormal = normalize(vec3(dot(b0.xyz, normal), dot(b1.xyz, normal), dot(b2.xyz, normal)));`)
      .replace('#include <begin_vertex>', `#ifdef DEPTH_ONLY
        vec4 b0, b1, b2; blend(b0, b1, b2); vWear = vec4(0.); vHit = 0.;
        #endif
        vec4 p4 = vec4(position, 1.); vec3 transformed = vec3(dot(b0, p4), dot(b1, p4), dot(b2, p4));`);
  };
  const DROP = `if (vWear.w > 0. && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) < vWear.w) discard;`; // bodies dissolve when they are done

  // How far this look reaches behind the chest joint, pack and all: that is where tools are strapped on.
  function backOf(person) {
    const g = person.meshes.reduce((a, m) => (m.lod | 0) > (a.lod | 0) ? m : a).geometry.attributes, I = person.inverseBind, p = g.position, si = g.skinIndex, sw = g.skinWeight; let z = 0;
    for (let i = 0; i < p.count; i++) { if (si.getX(i) > 2 || sw.getX(i) < .5) continue; const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), o = 32, y = I[o + 1] * X + I[o + 5] * Y + I[o + 9] * Z + I[o + 13], x = I[o] * X + I[o + 4] * Y + I[o + 8] * Z + I[o + 12]; if (y > -.2 && y < .22 && Math.abs(x) < .14) z = Math.max(z, I[o + 2] * X + I[o + 6] * Y + I[o + 10] * Z + I[o + 14]); }
    return clamp(z, .1, .5);
  }
  function register(id, person) {
    const role = id.split(':')[0]; let k = byPerson.get(person); if (!k) { k = build(id, person); byPerson.set(person, k); all.push(k); }
    kinds.set(id, k); const l = byRole.get(role) ?? []; if (!l.includes(k)) l.push(k); byRole.set(role, l); return k;
  }
  // One look: a bone table with a row per wearer, and per level of detail a list of the rows drawn with it. The coarsest list
  // goes on to name everybody else as well: its mesh draws the far ones, then casts the shadows of all.
  function build(id, person) {
    const data = new Float32Array(TEXELS * 4 * rows), tex = new THREE.DataTexture(data, TEXELS, rows, THREE.RGBAFormat, THREE.FloatType); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true; tex.onUpdate = () => { k.full = false; }; // the first trip to the card has to be the whole table
    const uBones = { value: tex }, lodOf = m => clamp(m.lod | 0, 0, 2), lods = [...new Set(person.meshes.map(lodOf))].sort(), top = lods.at(-1), lists = lods.map(l => ({ l, rows: new THREE.InstancedBufferAttribute(new Float32Array(rows), 1).setUsage(THREE.DynamicDrawUsage), n: 0, meshes: [] }));
    const k = { id, person, data, tex, n: 0, lod: new Uint8Array(rows), lists, casters: [], ghosts: [], tris: [0, 0, 0], full: true, warm: 2 };
    const inst = (g, row) => { const q = new THREE.InstancedBufferGeometry(); for (const n in g.attributes) q.setAttribute(n, g.attributes[n]); q.index = g.index; q.setAttribute('aRow', row); q.instanceCount = 0; q.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); return q; };
    const add = (mesh, name, list) => { mesh.name = name + id; mesh.frustumCulled = false; mesh.visible = false; list.push(mesh); G.scene.add(mesh); return mesh; }, dressed = new Map();
    const depthOf = mat => { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mat.alphaTest ? mat.map : null, alphaTest: mat.alphaTest || 0 }); d.defines = { DEPTH_ONLY: '' }; d.onBeforeCompile = sh => { sh.uniforms.uBones = uBones; skin(sh, -1); }; d.customProgramCacheKey = () => 'people-depth1'; return d; };
    const wear = (m, group) => { // the look's own shader patches run first, ours after them; once per material
      const known = dressed.get(m.material); if (known) return known; const mat = m.material?.isMaterial ? m.material : new THREE.MeshStandardMaterial({ roughness: .85, metalness: 0, ...m.material }), own = mat.onBeforeCompile, key = mat.customProgramCacheKey?.() ?? ''; dressed.set(m.material, mat);
      mat.onBeforeCompile = (sh, r) => {
        own?.call(mat, sh, r); sh.uniforms.uBones = uBones; sh.uniforms.uReveal = uReveal; skin(sh, group);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec4 vWear; varying float vHit; uniform float uReveal;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n ${DROP}`).replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vWear.rgb;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n { float fr = 1. - abs(dot(normalize(vViewPosition), normal)); totalEmissiveRadiance += vec3(1., .8, .7) * vHit * (.05 + .25 * fr * fr) + vec3(1., .07, .04) * uReveal * pow(fr, 2.5) * 1.4; }');
      }; mat.customProgramCacheKey = () => `people1:${group}:${key}`; return mat;
    };
    for (const m of person.meshes) {
      const l = lodOf(m), L = lists[lods.indexOf(l)], mat = wear(m, m.tint ? GROUP[m.tint] ?? -1 : -1), q = add(new THREE.Mesh(inst(m.geometry, L.rows), mat), `people.${l}.`, L.meshes); q.receiveShadow = true; k.tris[l] += (m.geometry.index ?? m.geometry.attributes.position).count / 3;
      if (l !== top) continue; if (m.shadow !== false) { q.castShadow = true; q.customDepthMaterial = depthOf(mat); q.onBeforeShadow = () => { q.geometry.instanceCount = k.n; }; q.onAfterShadow = () => { q.geometry.instanceCount = L.n; }; k.casters.push(q); }
      add(new THREE.Mesh(inst(m.geometry, L.rows), ghost(uBones)), 'people.reveal.', k.ghosts).renderOrder = 6;
    }
    k.back = backOf(person); k.pal = {}; for (const g in GROUP) k.pal[g] = (person.tints?.[g]?.length ? person.tints[g] : [0xffffff]).map(h => c.set(h).toArray()); return k;
  }
  const ghost = uBones => new THREE.ShaderMaterial({ uniforms: { uBones, uReveal }, transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
    vertexShader: `${HEAD} varying vec3 vN, vV; void main() { vec4 a, b, c, p = vec4(position, 1.); blend(a, b, c); vec4 v = viewMatrix * vec4(dot(a, p), dot(b, p), dot(c, p), 1.); if (bt(${NB * 3 + 1}).w > 0.) v.xyz *= 0.; vN = mat3(viewMatrix) * vec3(dot(a.xyz, normal), dot(b.xyz, normal), dot(c.xyz, normal)); vV = -v.xyz; gl_Position = projectionMatrix * v; vec4 q = projectionMatrix * vec4(v.xy, v.z + min(1.4, -v.z * .3), 1.); gl_Position.z = q.z / q.w * gl_Position.w; }`,
    fragmentShader: 'uniform float uReveal; varying vec3 vN, vV; void main() { float f = 1. - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(vec3(1., .09, .05) * (.16 + f * f * 1.1) * uReveal, 1.); }' });

  const API = {
    register, kinds, all, uReveal, has: role => byRole.has(role),
    // Which look a soldier wears; also hands its joint distances to the rig. Null while there is none.
    dress(e) {
      if (!all.length) return null; const side = k => (k.person.irregular ?? e.irregular) === e.irregular && !k.person.civil === !e.civil, own = byRole.get(e.civil ? 'civil' : e.type) ?? []; let l = own.filter(side); if (!l.length) l = all.filter(side); if (!l.length) l = own.length ? own : all;
      const k = l[(e.look * 9973 | 0) % l.length], pick = (g, n) => k.pal[g][(e.look * n | 0) % k.pal[g].length]; e.palRow = k.person.row?.(e, G) ?? 0; e.outfit = k; e.dim = k.person.dims ?? null; e.tall = k.person.scale ?? 1; e.back = k.back; e.wear = [pick('cloth', 7919), pick('skin', 6271), pick('hair', 3571), pick('cloth2', 1949)]; return k;
    },
    begin() { for (const k of all) k.n = 0; },
    // e.P holds the part matrices the rig wrote (3 rows of 4 per slot), e.HP the two anatomical hand frames. lod 0 | 1 | 2.
    put(e, lod, flash = 0, fade = 0) {
      const k = e.outfit; if (!k || k.n >= rows) return; const row = k.n++, D = k.data, o0 = row * TEXELS * 4, I = k.person.inverseBind, P = e.P; k.lod[row] = +lod;
      for (let b = 0; b < NB; b++) {
        const hand = b === 8 || b === 9, src = hand ? e.HP : P, s = hand ? (b - 8) * 12 : b * 16, i = b * 16, o = o0 + b * 12;
        for (let r = 0; r < 3; r++) { const a = src[s + r * 4], q = src[s + r * 4 + 1], w = src[s + r * 4 + 2], t = src[s + r * 4 + 3], d = o + r * 4; D[d] = a * I[i] + q * I[i + 1] + w * I[i + 2]; D[d + 1] = a * I[i + 4] + q * I[i + 5] + w * I[i + 6]; D[d + 2] = a * I[i + 8] + q * I[i + 9] + w * I[i + 10]; D[d + 3] = a * I[i + 12] + q * I[i + 13] + w * I[i + 14] + t; }
      }
      const w = o0 + NB * 12; for (let g = 0; g < 4; g++) { const t = e.wear[g]; D[w + g * 4] = t[0]; D[w + g * 4 + 1] = t[1]; D[w + g * 4 + 2] = t[2]; D[w + g * 4 + 3] = 0; } D[w + 3] = flash; D[w + 7] = fade; D[w + 11] = e.palRow;
    },
    end(reveal) {
      uReveal.value = reveal; const on = reveal > .01; let cold = 1; // a look nobody has worn yet is drawn once with all its points in one spot, one look per frame: the graphics card gets its shader and buffers before the first man appears
      for (const k of all) {
        const warm = !k.n && k.warm > 0 && cold > 0; if (warm) { cold--; k.warm--; k.data.set(zero, 0); k.n = 1; } else if (k.n) k.warm = 0; const n = k.n, last = k.lists.length - 1;
        for (let i = 0; i <= last; i++) {
          const L = k.lists[i], a = L.rows.array, lo = i ? k.lists[i - 1].l : -1; let c = 0; for (let r = 0; r < n; r++) if (warm || (k.lod[r] > lo && (k.lod[r] <= L.l || i === last))) a[c++] = r; L.n = c;
          if (i === last && c < n) for (let r = 0; r < n; r++) if (k.lod[r] <= lo) a[c++] = r; if (n) L.rows.needsUpdate = true; for (const m of L.meshes) { m.geometry.instanceCount = L.n; m.visible = L.n > 0 || (n > 0 && m.castShadow); }
        }
        for (const m of k.ghosts) { m.geometry.instanceCount = n; m.visible = on && n > 0; } if (n) { k.tex.image.height = k.full ? rows : n; k.tex.needsUpdate = true; } // only the rows in use travel to the card
      }
    },
  };
  G.renderer?.domElement?.addEventListener?.('webglcontextrestored', () => { for (const k of all) k.full = true; });
  return API;
}
