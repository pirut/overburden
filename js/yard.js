// Props whose models come from biomeprops.js: the raiders' camp kit, each biome's own cover, and its places worth finding.
// One batch per source, made the first time a tile near you needs it. Models are cooked a little per frame, so nobody sees a hitch.
//   refill(props)     the props of the tiles worth drawing      stream(x, z)   show what is near
//   update(ms)        cook and build what is waiting            now(src)       the same, all at once
import * as THREE from 'three';
import { PROPS } from './propdefs.js';

const CAP = { camp: 1000, town: 1400 };
export const isYard = p => !!PROPS[p.k]?.src;
export function makeYard(kit, quality = 1) {
  const lod = .55 + .45 * quality; // how far away things keep their detail
  const group = new THREE.Group(), sets = new Map(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(); group.name = 'yard'; let ax = 0, az = 0;
  const get = src => { let S = sets.get(src); if (!S) sets.set(src, S = { src, mesh: null, ids: null, list: [], used: 0, bad: !kit?.propBatch }); return S; };
  function build(S) {
    try {
      const E = (S.src === 'camp' ? kit.campKit() : S.src === 'town' ? kit.townKit() : [...kit.landmarks(S.src), ...kit.propSet(S.src)]).filter(o => PROPS[o.key]?.src === S.src), { mesh, near, far } = kit.propBatch(E, S.cap = CAP[S.src] ?? 240); S.ids = near; S.far = far; S.at = []; S.mesh = mesh; mesh.name = `yard ${S.src}`; mesh.frustumCulled = false; mesh.sortObjects = false; mesh.matrixAutoUpdate = false;
      const any = Object.values(near)[0]; for (let i = 0; i < S.cap; i++) { mesh.addInstance(any); mesh.setVisibleAt(i, false); mesh.setMatrixAt(i, M.identity()); } mesh.setColorAt(0, c.set(0xffffff)); group.add(mesh); fill(S);
    } catch (err) { console.error('[yard]', S.src, err); S.bad = true; }
  }
  function fill(S) {
    if (!S.mesh) return; const L = S.list.filter(o => S.ids[o.k] !== undefined).slice(0, S.cap); S.shown = L;
    L.forEach((o, i) => { S.mesh.setGeometryIdAt(i, S.at[i] = S.ids[o.k]); S.mesh.setMatrixAt(i, M.compose(p.set(o.x, o.y, o.z), q.setFromEuler(e.set(o.tx ?? 0, o.rot, o.tz ?? 0, 'YXZ')), s.setScalar(o.s ?? 1))); S.mesh.setColorAt(i, c.set(o.c ?? 0xffffff)); }); for (let i = L.length; i < S.used; i++) S.mesh.setVisibleAt(i, false); S.used = L.length; near(S);
  }
  function near(S) { if (!S.mesh) return; let n = 0; S.shown.forEach((o, i) => { const d = Math.hypot(o.x - ax, o.z - az), g = d > (o.rad > 4 ? 62 : 26) * lod && S.far[o.k] !== undefined ? S.far[o.k] : S.ids[o.k]; if (S.at[i] !== g) S.mesh.setGeometryIdAt(i, S.at[i] = g); const v = d < (PROPS[o.k].far ?? (o.rad > 4 ? 380 : o.rad > 2 ? 230 : 140)); if (v) n++; S.mesh.setVisibleAt(i, v); }); S.mesh.visible = n > 0; }
  const Y = {
    group,
    refill(props) { for (const S of sets.values()) S.list = []; for (const o of props) get(PROPS[o.k].src).list.push(o); for (const S of sets.values()) fill(S); },
    stream(x, z) { ax = x; az = z; for (const S of sets.values()) near(S); },
    update(ms = 3) { for (const S of sets.values()) if (!S.mesh && !S.bad && S.list.length) { if (kit.warmProps(S.src, ms)) build(S); return; } },
    now(src) { const S = get(src); if (!S.mesh && !S.bad) { while (!kit.warmProps(src, 1e4)); build(S); } },
    get waiting() { let n = 0; for (const S of sets.values()) if (!S.mesh && !S.bad && S.list.length) n++; return n; },
  };
  return Y;
}
