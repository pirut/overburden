// Builder drones. A hub has a few of them. They take buildings out of the crates, warehouses and hubs around it, put up what
// somebody planned, and replace what an assault knocked down once nobody is shooting there any more.
//   G.drones.status(hub)      what it is doing, for the building card
//   G.drones.covers(x, z)     does a hub with power reach this place        G.drones.has(x, z, type)   and is one lying ready there
//   G.drones.count(hub)       how many it has                               G.drones.up                how many are in the air
// The host flies them. Everybody else hears where the ones in the air are, and draws the rest on their pads.
import * as THREE from 'three';
import { Kit, hullMaterial } from './kit.js';

const { hypot, min, max, abs, atan2, cos, sin, sqrt, round } = Math, PI = Math.PI;
const FLY = 10, CLIMB = 6, HIGH = 6.4, QUIET = 24, MOST = 64, PADS = [[-.86, -.86], [.86, .86], [-.86, .86], [.86, -.86]], PAD_Y = 1.33, SCALE = .74, HANG = 1.15;

function shape() {
  const k = new Kit(), wt = { c: 0xe8e2d2, r: .5, w: .4 }, dk = { c: 0x24282b, r: .6, w: .3 }, or = { c: 0xe8590c, r: .5, w: .3 };
  k.box(.95, .24, .6, { ...wt, b: .07 }).box(.5, .12, .4, { at: [-.05, .17, 0], ...or, b: .04 }).box(.12, .14, .3, { at: [.5, -.05, 0], c: 0x0c1418, r: .08, b: .02 }).cyl(.045, .045, .03, { at: [.57, -.05, .07], rot: [0, 0, PI / 2], c: 0x9bffb0, e: 6, seg: 8, b: 0 });
  for (const a of [-1, 1]) for (const b of [-1, 1]) { k.tube([[a * .3, .04, b * .22], [a * .72, .12, b * .62]], .035, dk).cyl(.075, .08, .16, { at: [a * .74, .16, b * .64], ...dk, seg: 8, b: 0 }).torus(.40, .022, { at: [a * .74, .22, b * .64], rot: [PI / 2, 0, 0], ...or, tseg: 4, seg: 16 }); }
  for (const s of [-1, 1]) { k.tube([[-.2, -.1, s * .2], [-.2, -.36, s * .3]], .018, dk).tube([[.2, -.1, s * .2], [.2, -.36, s * .3]], .018, dk).box(.6, .03, .03, { at: [0, -.37, s * .3], ...dk, flat: 1 }); } return k.geometry();
}
function blades() { const k = new Kit(), dk = { c: 0x191c1e, r: .6, w: 0 }; for (const a of [-1, 1]) for (const b of [-1, 1]) for (let i = 0; i < 2; i++) k.box(.74, .012, .055, { at: [a * .74, .25, b * .64], rot: [0, i * PI / 2 + a + b * .4, 0], ...dk, flat: 1 }); return k.geometry(); }
function discs() { const p = [], n = [], ix = []; for (const a of [-1, 1]) for (const b of [-1, 1]) { const o = p.length / 3; p.push(a * .74, .26, b * .64); n.push(0, 1, 0); for (let i = 0; i <= 14; i++) { const t = i / 14 * PI * 2; p.push(a * .74 + cos(t) * .385, .26, b * .64 + sin(t) * .385); n.push(0, 1, 0); if (i) ix.push(o, o + i + 1, o + i); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix); return g; }
function load() { const k = new Kit(), wt = { c: 0xcfc8b4, r: .6, w: .4 }; k.box(.72, .62, .72, { at: [0, -.72, 0], ...wt, b: .03 }).box(.74, .14, .74, { at: [0, -.6, 0], c: 0xe8590c, r: .5, w: .3, flat: 1 }).box(.3, .3, .76, { at: [0, -.8, 0], c: 0x3a4246, r: .6, flat: 1 }); return k.geometry(); }

export function createDrones(G) {
  const { BUILDINGS, ITEMS } = G.cfg, F = () => G.factory, get = id => F().entities.get(id), host = () => G.auth !== false, hubs = () => F().byType('dronehub'), live = h => h.sat > .1;
  let air = new Map(), claims = new Map(), idx = new Map(), t = 0, slow = 0, stockT = 0, round_ = 0, clock = 0, short = new Map(), mesh = null; const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const count = h => (h.def.drones ?? 4) + (G.mods.drones ?? 0), reach = h => h.def.range, near = (h, x, z, r = 0) => hypot(h.cx - x, h.cz - z) < reach(h) + r, ground = (x, z) => G.world.heightAt(x, z);
  const pad = (h, i, o) => { const [a, b] = PADS[i & 3], lvl = i >> 2; o.x = h.cx + a; o.z = h.cz + b; o.y = ground(h.cx, h.cz) + PAD_Y + lvl * .62 * SCALE; return o; }, mid = c => { const [w, d] = BUILDINGS[c.type].size; return c.rot & 1 ? [c.gx + d / 2, c.gz + w / 2] : [c.gx + w / 2, c.gz + d / 2]; };
  const calm = (x, z, r = QUIET) => { for (const f of G.enemies.list) if (!f.dead && abs(f.pos.x - x) < r && abs(f.pos.z - z) < r) return false; return true; };

  // ---- what lies where ------------------------------------------------------------------------------------------------
  const boxes = [], box = m => m.type === 'depot' || m.type === 'station' ? m.out : m.inv; // what is waiting to leave a depot is spoken for; what arrived is not
  function look() { boxes.length = 0; for (const ty of ['dronehub', 'chest', 'warehouse', 'depot', 'station']) for (const m of F().byType(ty)) boxes.push(m); idx.clear(); for (const h of hubs()) { const m = new Map(); for (const b of boxes) { if (!near(h, b.cx, b.cz)) continue; const o = box(b); for (const k in o) if (o[k] > 0 && ITEMS[k]?.build) { const L = m.get(k); L ? L.push(b) : m.set(k, [b]); } } idx.set(h.id, m); } }
  const held = new Map(), key = (b, k) => `${b.id}:${k}`, spare = (b, k) => (box(b)[k] ?? 0) - (held.get(key(b, k)) ?? 0), hold = (b, k, n) => held.set(key(b, k), max(0, (held.get(key(b, k)) ?? 0) + n));
  const source = (h, k) => { let best = null, bd = 1e9; for (const b of idx.get(h.id)?.get(k) ?? []) { if (!F().entities.has(b.id) || spare(b, k) < 1) continue; const d = b === h ? 0 : hypot(b.cx - h.cx, b.cz - h.cz); if (d < bd) { bd = d; best = b; } } return best; };
  const takeOne = (b, k) => { const o = box(b); if (!(o[k] >= 1)) return false; if (--o[k] <= 0) delete o[k]; o === b.out && b.type !== 'dronehub' ? b.outN-- : b.count--; return true; }, putBack = (h, k) => { h.inv[k] = (h.inv[k] ?? 0) + 1; h.count++; };

  // ---- flying ----------------------------------------------------------------------------------------------------------
  const slot = (h, i) => h.id * 16 + i, free = h => { const n = count(h); for (let i = 0; i < n; i++) if (!air.has(slot(h, i))) return i; return -1; };
  const lot = type => { const [w, d] = BUILDINGS[type].size, a = w * d; return a > 4 ? 1 : a > 1 ? 3 : 12; }; // small things go by the armful
  function send(h, c, k) {
    const i = free(h), b = source(h, c.type); if (i < 0 || !b) return false; const jobs = [[k, c]], most = min(lot(c.type), spare(b, c.type)), [x0, z0] = mid(c);
    if (most > 1) for (const [q, o] of G.plans.todo) { if (jobs.length >= most) break; if (o.type === c.type && q !== k && !claims.has(q)) { const [x, z] = mid(o); if (hypot(x - x0, z - z0) < 11 && near(h, x, z)) jobs.push([q, o]); } }
    jobs.sort((p, q) => p[1].gx - q[1].gx || p[1].gz - q[1].gz); const d = { hub: h.id, i, st: 'get', x: 0, y: 0, z: 0, vx: 0, vz: 0, rot: i * 1.7, item: 0, want: c.type, src: b.id, jobs, n: 0, wait: 0 }; pad(h, i, d); air.set(slot(h, i), d); for (const [q] of jobs) claims.set(q, d); hold(b, c.type, jobs.length); return true;
  }
  // Up to a height of its own, across, and down again. Returns true once it hangs over the place.
  function fly(d, x, y, z, dt, v) {
    const dx = x - d.x, dz = z - d.z, D = hypot(dx, dz), top = max(ground(d.x, d.z), ground(x, z)) + HIGH + (d.i & 7) * .55, hop = d.st === 'put' && D < 12 && d.y < y + 2.4, up = hop && D > .8 ? y + .7 : !hop && D > 2.2 ? top : y, low = !hop && D > 2.2 && d.y < top - 2.4, sp = low ? .8 : min(v, sqrt(2 * 9 * max(0, D)) + .15), a = min(1, dt * 3.2);
    d.vx += ((D > .01 ? dx / D * sp : 0) - d.vx) * a; d.vz += ((D > .01 ? dz / D * sp : 0) - d.vz) * a; if (D < .5) { d.vx *= .9; d.vz *= .9; d.x += dx * min(1, dt * 3); d.z += dz * min(1, dt * 3); } d.x += d.vx * dt; d.z += d.vz * dt; const vy = max(-CLIMB, min(CLIMB, (up - d.y) * 2.4)); d.y += vy * dt; if (D > 1) turn(d, atan2(-dz, dx), dt); return D < .35 && abs(d.y - y) < .35;
  }
  const turn = (d, a, dt) => { let r = a - d.rot; r = atan2(sin(r), cos(r)); d.rot += r * min(1, dt * 4); };
  const give = (d, k) => { if (claims.get(k) === d) claims.delete(k); }, drop = d => { const b = d.st === 'get' && get(d.src); if (b) hold(b, d.want, -d.jobs.length); for (const [k] of d.jobs) give(d, k); d.jobs = []; };
  function home(d) { drop(d); d.st = 'back'; }
  const still = (d, q) => { const ok = G.plans.todo.get(q[0]) === q[1]; if (!ok) give(d, q[0]); return ok; };
  function step(d, dt, id) {
    const h = get(d.hub); if (!h) { drop(d); air.delete(id); G.fx.explosion?.(new THREE.Vector3(d.x, d.y, d.z), 1.2, 'small'); return; } const v = FLY * (G.mods.droneSpeed ?? 1) * (live(h) ? 1 : .6);
    if (d.st === 'get') { const b = get(d.src); if (!b || !d.jobs.some(([k, c]) => G.plans.todo.get(k) === c)) { home(d); return; } if (fly(d, b.cx, ground(b.cx, b.cz) + (b.def.height ?? 1) + HANG, b.cz, dt, v) && (d.wait += dt) > .35) { d.wait = 0; hold(b, d.want, -d.jobs.length); d.st = 'put'; d.jobs = d.jobs.filter(q => still(d, q)); while (d.n < d.jobs.length && takeOne(b, d.want)) d.n++; for (const [k] of d.jobs.splice(d.n)) give(d, k); d.item = d.n ? d.want : 0; if (!d.n) d.st = 'back'; } }
    else if (d.st === 'put') {
      d.jobs = d.jobs.filter(q => still(d, q)); if (!d.jobs.length || !d.n) { home(d); return; } const [k, c] = d.jobs[0], [x, z] = mid(c), y = ground(x, z) + HANG + .15; if (!fly(d, x, d.busy ? y + 2 : y, z, dt, v) || (d.wait += dt) < .12) return; d.wait = 0;
      const r = F().canPlace(c.type, c.gx, c.gz, c.rot, true); if (r.ok) { G.plans.built(k); F().place(c.type, c.gx, c.gz, c.rot, { free: true, recipe: c.recipe, rule: c.rule }); give(d, k); d.jobs.shift(); d.busy = false; if (--d.n <= 0) { d.item = 0; home(d); } } else if (r.reason === 'Someone is standing here') { d.busy = true; d.jobs.push(d.jobs.shift()); } else { G.plans.built(k); give(d, k); d.jobs.shift(); }
    } else { const o = pad(h, d.i, P0); if (fly(d, o.x, o.y + .3 * SCALE, o.z, dt, v)) { for (; d.n > 0; d.n--) putBack(h, d.want); air.delete(id); } }
  }
  const P0 = {};
  function assign() {
    const todo = G.plans.todo, H = hubs().filter(h => live(h) && free(h) >= 0); short.clear(); if (!todo.size || !H.length) return; const keys = [...todo.keys()], n = min(keys.length, 90); let sent = 0;
    for (let j = 0; j < n && sent < 6; j++) {
      const k = keys[(round_ + j) % keys.length], c = todo.get(k); if (claims.has(k)) continue; const [x, z] = mid(c), L = H.filter(h => near(h, x, z)); if (!L.length) continue; const can = L.filter(h => source(h, c.type)); if (!can.length) { for (const h of L) { const m = short.get(h.id) ?? {}; m[c.type] = (m[c.type] ?? 0) + 1; short.set(h.id, m); } continue; }
      if (!calm(x, z)) continue; const r = F().canPlace(c.type, c.gx, c.gz, c.rot, true); if (!r.ok) { if (r.reason !== 'Someone is standing here') G.plans.built(k); continue; }
      can.sort((a, b) => hypot(a.cx - x, a.cz - z) - hypot(b.cx - x, b.cz - z)); for (const h of can) if (free(h) >= 0 && send(h, c, k)) { sent++; break; }
    } round_ = keys.length ? (round_ + n) % keys.length : 0;
  }

  // ---- what you see ----------------------------------------------------------------------------------------------------
  function build() {
    if (mesh) return; const mat = hullMaterial({ scale: 2 }), mk = (g, m) => { const o = new THREE.InstancedMesh(g, m, MOST); o.frustumCulled = false; o.count = 0; o.visible = false; G.scene.add(o); return o; };
    mesh = { body: mk(shape(), mat), blade: mk(blades(), mat), disc: mk(discs(), new THREE.MeshBasicMaterial({ color: 0x30363a, transparent: true, opacity: .24, side: THREE.DoubleSide, depthWrite: false })), load: mk(load(), mat) }; mesh.body.castShadow = true;
  }
  function draw() {
    const cam = G.camera.position, H = hubs(); let n = 0, w = 0, l = 0, r = 0; if (!H.length && !air.size) { if (mesh) for (const k in mesh) mesh[k].visible = false; return; } build(); s.setScalar(SCALE);
    const put = (x, y, z, rot, pitch, roll, fly, item) => { if (n >= MOST) return; M.compose(p.set(x, y, z), q.setFromEuler(e.set(roll, rot, pitch, 'YXZ')), s); mesh.body.setMatrixAt(n++, M); if (fly) mesh.disc.setMatrixAt(w++, M); else mesh.blade.setMatrixAt(r++, M); if (item) mesh.load.setMatrixAt(l++, M); };
    for (const d of air.values()) { if (hypot(d.x - cam.x, d.z - cam.z) > 190) continue; const C = cos(d.rot), S = sin(d.rot), f = d.vx * C - d.vz * S, g = d.vx * S + d.vz * C, b = sin(clock * 2.1 + d.i * 1.9) * .05; put(d.x, d.y + b, d.z, d.rot, -f * .028, g * .028, true, d.item); }
    for (const h of H) { if (hypot(h.cx - cam.x, h.cz - cam.z) > 90) continue; const c = count(h); for (let i = 0; i < c; i++) if (!air.has(slot(h, i))) { pad(h, i, P0); put(P0.x, P0.y + .3 * SCALE, P0.z, i * 1.7 + h.id, 0, 0, false, false); } }
    for (const [k, c] of [['body', n], ['disc', w], ['load', l], ['blade', r]]) { const m = mesh[k]; m.count = c; m.visible = c > 0; if (c) m.instanceMatrix.needsUpdate = true; }
  }
  function hum() { const P = G.player.pos, L = [...air.values()].filter(d => hypot(d.x - P.x, d.z - P.z) < 34).sort((a, b) => hypot(a.x - P.x, a.z - P.z) - hypot(b.x - P.x, b.z - P.z)).slice(0, 3); for (const d of L) G.audio.loop?.(`drone${d.hub}:${d.i}`, 'drone_loop', { pos: d, vol: .5, pitch: .94 + d.i * .035 + min(.16, hypot(d.vx, d.vz) * .016) }); }

  const D = {
    count, lot, get up() { return air.size; }, air, covers: (x, z) => hubs().some(h => live(h) && near(h, x, z)), has: (x, z, type) => hubs().some(h => live(h) && near(h, x, z) && source(h, type)),
    status(h) {
      let up = 0; for (const d of air.values()) if (d.hub === h.id) up++; if (up) return `${up} of ${count(h)} flying`; const L = short.get(h.id), k = L && Object.keys(L)[0]; if (k) return `Needs ${L[k]} ${ITEMS[k].name.toLowerCase()}${L[k] > 1 ? 's' : ''} in a crate within ${reach(h)} m`; return 'Ready. Plan something, and it goes up';
    },
    pack: () => [...air.values()].map(d => [d.hub, d.i, round(d.x * 10) / 10, round(d.y * 10) / 10, round(d.z * 10) / 10, d.item || 0]),
    sync(rows) { const seen = new Set(); for (const r of Array.isArray(rows) ? rows.slice(0, 200) : []) { const id = r[0] * 16 + r[1]; seen.add(id); let d = air.get(id); if (!d) air.set(id, d = { hub: r[0], i: r[1], x: r[2], y: r[3], z: r[4], vx: 0, vz: 0, rot: r[1] * 1.7 }); d.tx = r[2]; d.ty = r[3]; d.tz = r[4]; d.item = r[5]; } for (const k of [...air.keys()]) if (!seen.has(k)) air.delete(k); },
    // Nothing is lost if you save while one is on its way: what they carry goes back into the hub.
    serialize: () => [...air.values()].filter(d => d.n > 0).map(d => [d.hub, d.want, d.n]), load(L) { for (const [id, k, m] of Array.isArray(L) ? L : []) { const h = get(id); if (h?.type === 'dronehub' && ITEMS[k]?.build) for (let i = 0; i < min(12, m ?? 1); i++) putBack(h, k); } },
    reset() { air.clear(); claims.clear(); held.clear(); idx.clear(); short.clear(); boxes.length = 0; t = slow = stockT = round_ = 0; }, warm() { build(); },
    update(dt) {
      clock += dt; if (dt > 0 && G.state.mode === 'play') {
        if (host()) {
          const H = hubs(); if (H.length || air.size) {
            if ((stockT -= dt) <= 0) { stockT = 1; look(); } if ((t -= dt) <= 0) { t = .3; assign(); } for (const [id, d] of [...air]) step(d, dt, id);
            for (const h of H) { h.want = h.active = false; } for (const d of air.values()) { const h = get(d.hub); if (h) h.want = h.active = true; }
            if ((slow -= dt) <= 0) { slow = 1.5; if (G.rebuild.n) G.rebuild.hand((x, z) => D.covers(x, z) && calm(x, z, 34)); }
          }
        } else for (const d of air.values()) { const ox = d.x, oz = d.z, k = min(1, dt * 5); d.x += (d.tx - d.x) * k; d.y += (d.ty - d.y) * k; d.z += (d.tz - d.z) * k; d.vx += ((d.x - ox) / dt - d.vx) * k; d.vz += ((d.z - oz) / dt - d.vz) * k; if (hypot(d.vx, d.vz) > .8) turn(d, atan2(-d.vz, d.vx), dt); }
        hum();
      } draw();
    },
  };
  G.bus.on('remove', ({ ent: h, turned }) => { if (h?.type !== 'dronehub' || turned || !host()) return; for (const [id, d] of [...air]) if (d.hub === h.id) { if (d.n) G.packs.who?.add?.(d.want, d.n); drop(d); air.delete(id); } });
  return D;
}
