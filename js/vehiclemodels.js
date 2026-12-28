// Military vehicles: an improvised gun truck, a 4x4 armoured car, an 8x8 carrier and a battle tank.
//
//   const v = buildVehicle('tank', 'player'); scene.add(v.group);
//   v.turret.rotation.y = yaw; v.gun.rotation.z = pitch; for (const w of v.wheels) w.rotation.z -= dist / w.userData.r; v.setTracks(left, right);
//
// Metres, +x forward, +z right, origin on the ground at the middle of the footprint. Geometry and materials are shared by
// every vehicle of a kind and paint; a vehicle is 4 draws (tank 6). Beyond LOD_NEAR metres each part swaps to a coarse model.
import * as THREE from 'three';
import { VKit, HUES, vehicleMaterial, vehicleDirt, wheel, HP } from './vehiclemodels-kit.js';
import { BODIES, trackPath } from './vehiclemodels-bodies.js';
import { AIR, buildAir } from './airmodels.js';
export { vehicleDirt };
export const LOD_NEAR = 70;

const pairs = (xs, y, z, r) => xs.flatMap(x => [[x, y, -z, r], [x, y, z, r]]); // left, right, front to back
// boxes: [x,y,z, hx,hy,hz] centre and half size. turret.boxes, gun.at, seat and gunner are in turret space. steer: how many front wheels turn.
export const VEHICLES = {
  technical: {
    name: 'Gun truck', len: 5.3, wid: 2.0, hgt: 2.5, steer: 2, slump: .10,
    boxes: [[1.72, .82, 0, .90, .36, .94], [.12, 1.15, 0, .84, .68, .90], [-1.68, .82, 0, .98, .36, .94]],
    turret: { at: [-1.50, .78, 0], boxes: [[.14, .62, 0, .16, .62, .16], [.42, 1.38, 0, .10, .32, .46]] },
    gun: { at: [.10, 1.30, 0], muzzle: 1.60 }, seat: { at: [-.62, 1.86, 0] }, gunner: { at: [-.66, 0, 0] },
    wheels: pairs([1.62, -1.60], .40, .82, .40), wheelW: .27, weak: [], exits: [[.2, -1.6], [.2, 1.6], [-3.3, 0]],
  },
  armcar: {
    name: 'Armoured car', len: 5.6, wid: 2.4, hgt: 2.62, steer: 2, slump: .12,
    boxes: [[1.70, 1.05, 0, 1.05, .45, .95], [-.98, 1.25, 0, 1.68, .68, 1.10]],
    turret: { at: [-.35, 1.93, 0], boxes: [[.05, .30, 0, .72, .36, .66]] },
    gun: { at: [.42, .42, 0], muzzle: 1.50 }, seat: { at: [-.42, .92, 0] }, gunner: { at: [-.25, -1.05, 0] },
    wheels: pairs([1.72, -1.68], .54, 1.00, .54), wheelW: .36, weak: [], exits: [[.35, -1.75], [.35, 1.75], [-3.4, 0]],
  },
  apc: {
    name: 'Troop carrier', len: 7.3, wid: 2.9, hgt: 2.75, steer: 4, slump: .12,
    boxes: [[2.75, 1.20, 0, .85, .50, 1.20], [-.80, 1.32, 0, 2.80, .74, 1.40]],
    turret: { at: [.35, 2.06, 0], boxes: [[.10, .33, 0, .95, .34, .74]] },
    gun: { at: [.72, .33, 0], muzzle: 2.45 }, seat: { at: [.10, 1.12, 0] }, gunner: { at: [-.2, -1.1, 0] },
    wheels: pairs([2.42, 1.10, -.62, -1.94], .56, 1.20, .56), wheelW: .36, weak: [[-3.55, 1.25, 0, .10, .55, .75]], exits: [[-4.5, -.5], [-4.5, .5], [-5.4, 0], [-4.6, 1.3], [-4.6, -1.3], [-5.6, .9]],
  },
  tank: {
    name: 'Battle tank', len: 7.7, wid: 3.6, hgt: 2.55, track: true, steer: 0, slump: .10,
    boxes: [[0, .95, 0, 3.80, .50, 1.80], [-.20, 1.42, 0, 3.00, .10, 1.60]],
    turret: { at: [.35, 1.46, 0], boxes: [[-.30, .42, 0, 1.75, .44, 1.45], [-2.10, .45, 0, .45, .32, 1.15]] },
    gun: { at: [1.25, .42, 0], muzzle: 5.15 }, seat: { at: [1.0, 1.32, 0] }, gunner: { at: [-.45, -.6, .55] },
    wheels: [...pairs([2.30, 1.52, .74, -.04, -.82, -1.60, -2.38], .40, 1.46, .34), ...pairs([3.12], .72, 1.46, .30), ...pairs([-3.10], .74, 1.46, .33)], wheelW: .50, sprockets: 2, links: 78, linkW: .60,
    weak: [[-2.75, 1.50, 0, .95, .16, 1.15], [-3.80, 1.05, 0, .12, .34, 1.10]], exits: [[1.2, -2.6], [1.2, 2.6], [-4.8, 0]],
  },
};

const GROUND = Object.keys(VEHICLES); Object.assign(VEHICLES, AIR); // what flies, and what shoots at it, is built in airmodels.js

// ---- caches ------------------------------------------------------------------------------------------------------
const geos = new Map(), paints = kind => Object.keys(HUES[kind]), PARTS = kind => ['hull', 'turret', 'gun', 'wheel', ...(kind === 'tank' ? ['sprocket', 'link'] : [])];
function* cook(kind, paint, part, lod) {
  const key = kind + paint + part + lod; if (geos.has(key)) return geos.get(key);
  const V = VEHICLES[kind], k = new VKit(lod, HUES[kind][paint]); k.space = part; k.mudTop = kind === 'technical' ? .95 : 1.35; k.belly = V.wheels[0][3] * .9;
  if (part === 'wheel') wheel(k, V.wheels[0][3], V.wheelW, kind === 'technical' ? 'truck' : kind === 'tank' ? 'road' : 'mil'); else yield* BODIES[kind][part](k, V);
  const g = yield* k.merge(); geos.set(key, g); return g;
}
function geo(...job) { const have = geos.get(job.join('')); if (have) return have; const it = cook(...job); let r; do r = it.next(); while (!r.done); return r.value; }
const JOBS = () => GROUND.flatMap(kind => paints(kind).flatMap(paint => PARTS(kind).flatMap(part => [1, 0].map(lod => [kind, paint, part, lod]))));
let ready = false;
// Call next() once a frame: `const it = warmVehicles(); ... if (it.next().done) ...`. Each call works for about `budget` ms.
export function* warmVehicles(budget = 4) { let t = performance.now(); for (const j of JOBS()) for (const _ of cook(...j)) if (performance.now() - t >= budget) { yield; t = performance.now(); } ready = true; }
export const readyVehicles = () => ready;

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Vector3(), FLIP = new THREE.Matrix4().makeRotationY(Math.PI);
// First child of every vehicle. The renderer calls update(camera) on anything marked isLOD just before it looks at the
// siblings that follow, so this is where detail is chosen and wheel poses reach their instance buffer.
class Detail extends THREE.Object3D { constructor(fn) { super(); this.isLOD = true; this.autoUpdate = true; this.update = fn; } }

export function buildVehicle(kind, paint = 'enemy') {
  if (AIR[kind]) return buildAir(kind);
  if (!HUES[kind][paint]) paint = paints(kind)[0]; const V = VEHICLES[kind], group = new THREE.Group(), body = new THREE.Group(), turret = new THREE.Group(), gun = new THREE.Group(), droop = new THREE.Group(), meshes = [];
  const mat = s => vehicleMaterial(kind, paint, s); let lights = false, wreck = false, far = false; group.name = 'vehicle:' + kind;
  const reg = (m, part) => { m.castShadow = m.receiveShadow = true; m.userData.part = part; meshes.push(m); return m; }, mesh = part => reg(new THREE.Mesh(geo(kind, paint, part, 0), mat('off')), part);
  const many = (part, n, c, r) => { const m = reg(new THREE.InstancedMesh(geo(kind, paint, part, 0), mat('off'), n), part); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.boundingSphere = new THREE.Sphere(c, r); return m; };
  turret.position.set(...V.turret.at); gun.position.set(...V.gun.at); droop.add(mesh('gun')); gun.add(droop); turret.add(mesh('turret'), gun); body.add(mesh('hull'), turret);
  const wheels = [], steer = []; const detail = new Detail(cam => sync(cam)); group.add(detail);
  V.wheels.forEach(([x, y, z, r], i) => { const s = new THREE.Object3D(), w = new THREE.Object3D(); s.position.set(x, y, z); s.add(w); group.add(s); w.userData.r = r; wheels.push(w); if (i < V.steer) steer.push(s); });
  const C = new THREE.Vector3(0, .6, 0), R = V.len * .62, nS = V.sprockets ?? 0, nW = wheels.length - nS, wm = many('wheel', nW, C, R), sm = nS ? many('sprocket', nS, C, R) : null, base = V.wheels[0][3], stamp = new Float32Array(wheels.length).fill(NaN);
  group.add(wm); if (sm) group.add(sm); group.add(body);
  function wheelsIn() {
    let a = false, b = false; for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i], p = w.parent, key = w.rotation.z + p.rotation.y * 977 + p.position.y * 31 + (wreck ? 7e5 : 0); if (key === stamp[i]) continue; stamp[i] = key; p.updateMatrix(); w.updateMatrix(); _m.multiplyMatrices(p.matrix, w.matrix); if (V.wheels[i][2] < 0) _m.multiply(FLIP); const s = V.wheels[i][3] / base, sp = i >= nW;
      if (s !== 1 && !sp) _m.scale(_p.setScalar(s)); if (wreck && !V.track) _m.premultiply(LEAN(p, i)); sp ? (sm.setMatrixAt(i - nW, _m), b = true) : (wm.setMatrixAt(i, _m), a = true);
    } if (a) wm.instanceMatrix.needsUpdate = true; if (b) sm.instanceMatrix.needsUpdate = true;
  }
  // Tracks: one instance per link, laid along the path. Even links come first so the far model can draw half of them, twice as long.
  let tl = null; const roll = [0, 0]; const lay = () => { const P = trackPath(V), n = V.links, h = n / 2; for (let s = 0; s < 2; s++) for (let i = 0; i < n; i++) { const at = P.at((i / n * P.len + roll[s]) % P.len), slot = (i & 1 ? n : 0) + s * h + (i >> 1); _m.makeRotationZ(at[2]); _m.setPosition(at[0], at[1], s ? V.wheels[0][2] * -1 : V.wheels[0][2]); tl.setMatrixAt(slot, _m); } tl.instanceMatrix.needsUpdate = true; };
  if (V.track) { tl = many('link', V.links * 2, C, R); group.add(tl); lay(); }
  function sync(cam) {
    wheelsIn(); if (!cam?.isPerspectiveCamera) return; const d = _p.setFromMatrixPosition(cam.matrixWorld).distanceTo(_q.setFromMatrixPosition(group.matrixWorld)) * Math.tan(cam.fov * Math.PI / 360) / .839; // .839 = tan(40°), half the usual field of view
    const want = d > (far ? LOD_NEAR - 4 : LOD_NEAR + 2); if (want === far) return; far = want; for (const m of meshes) m.geometry = geo(kind, paint, m.userData.part, far ? 1 : 0); if (tl) tl.count = far ? V.links : V.links * 2;
  }
  const dress = () => { const m = mat(wreck ? 'wreck' : lights ? 'on' : 'off'); for (const q of meshes) q.material = m; };
  const api = {
    kind, paint, data: V, group, body, turret, gun, wheels, steer,
    setTracks(l, r = l) { if (!tl) return; const L = trackPath(V).len, f = v => ((v % L) + L) % L; if (roll[0] === f(l) && roll[1] === f(r)) return; roll[0] = f(l); roll[1] = f(r); lay(); }, // metres travelled by the left and right track
    setLights(on) { on = !!on; if (on !== lights) { lights = on; dress(); } },
    setWreck(on) { on = !!on; if (on === wreck) return; wreck = on; body.position.set(0, on ? -V.slump : 0, 0); body.rotation.set(on ? .035 : 0, 0, on ? -.022 : 0); droop.rotation.z = on ? (V.track ? -.085 : -.24) : 0; droop.rotation.x = on ? .12 : 0; dress(); },
    dispose() { group.removeFromParent(); for (const m of meshes) if (m.isInstancedMesh) m.dispose(); },
  };
  wheelsIn(); return api;
}
const _l = new THREE.Matrix4(), _r = new THREE.Matrix4(), LEAN = (p, i) => { const s = Math.sign(p.position.z), a = [.16, .05, .09, .20][i % 4]; return _l.makeTranslation(p.position.x, p.position.y - .03, p.position.z).multiply(_r.makeRotationX(-s * a)).multiply(_r.makeTranslation(-p.position.x, -p.position.y, -p.position.z)); }; // burst tyres lean in at the top
export function vehicleStats() { const o = {}; for (const [k, g] of geos) o[k] = (g.index ? g.index.count : g.attributes.position.count) / 3; return o; }
