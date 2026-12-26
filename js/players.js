// Everyone in the match. The local entry is G.player itself; net.js adds and moves the rest.
import * as THREE from 'three';
export const COLORS = ['#e8590c', '#3fa7e0', '#8fcf4f', '#e0b23f'];
export function createPlayers(G) {
  const list = [], d = new THREE.Vector3();
  const P = {
    list, get local() { return G.player; }, localId: 1, byId: id => list.find(p => p.id === id),
    get alive() { let n = 0; for (const p of list) if (p.alive) n++; return n; },
    nearest(pos) { let best = null, bd = Infinity; for (const p of list) if (p.alive) { const q = d.copy(p.pos).sub(pos).lengthSq(); if (q < bd) { bd = q; best = p; } } return best; },
    init() { Object.assign(G.player, { id: P.localId, name: G.player.name ?? 'Asset 11', color: COLORS[0], local: true }); Object.defineProperty(G.player, 'weapon', { get: () => G.weapons?.cur, configurable: true }); list.length = 0; list.push(G.player); },
    addRemote(id, name, color) {
      const r = { id, name, color, local: false, pos: new THREE.Vector3(0, -50, 0), vel: new THREE.Vector3(), yaw: 0, pitch: 0, hp: 100, maxHp: 100, alive: false, st: {}, weapon: 'kestrel', adsT: 0, reloading: false, shotAt: -9, score: 0, kills: 0,
        eye: o => o.copy(r.pos).setY(r.pos.y + (r.st.crouch || r.st.slide ? 1.05 : 1.68)), damage: (n, from, kind) => G.net.hurt(id, n, from, kind) };
      list.push(r); return r;
    },
    remove(id) { const i = list.findIndex(p => p.id === id && !p.local); if (i >= 0) list.splice(i, 1); },
    clearRemote() { for (let i = list.length - 1; i >= 0; i--) if (!list[i].local) list.splice(i, 1); },
  };
  return P;
}
