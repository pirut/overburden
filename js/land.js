// Landscaping. Aim at a cliff, pick how big a bite, and pay for the blasting: the rock goes, flat ground stays, and the cliff stands again
// behind it. world.js does the geology (G.world.level); this is the tool, the bill and the noise.
//
//   quote(box) → {cells, rock, fill, cost, gives, why}     box = [x0, z0, x1, z1] in whole metres
//   blast(box)   pay and do it (host)     begin(box)   do it without paying (co-op, when the host says so)     busy
//   tool / ghost / clear    the same shape as the track tool, driven by build.js
// Events: land:blast {box}   land:done {box}
import * as THREE from 'three';
const { min, max, hypot, floor, ceil, round, random } = Math, SIZES = [8, 12, 16, 24, 32, 40], REACH = 70;
export function createLand(G) {
  const T = { start: null, held: 0, label: '', ok: false }, queue = []; let size = 2, now = null, key = '', age = 0, spot = null, bill = null; const F = () => G.factory, W = () => G.world, live = () => G.auth !== false;
  function quote(b) {
    let rock = 0, fill = 0, cells = 0; for (let z = b[1]; z < b[3]; z++) for (let x = b[0]; x < b[2]; x++) if (!W().isBuildable(x, z)) cells++;
    for (let z = b[1] - 3; z < b[3] + 3; z += 2) for (let x = b[0] - 3; x < b[2] + 3; x += 2) { const h = W().heightAt(x + 1, z + 1); if (h > 0) rock += h * 4; else fill -= h * 4; }
    const cost = { coal: max(10, ceil(rock / 14)), steel: max(1, ceil(rock / 130)) }; if (fill > 8) cost.concrete = ceil(fill / 3); let why = cells < 1 ? 'Flat already' : ''; for (const p of G.players?.list ?? []) if (p.alive && p.pos.x > b[0] - 3 && p.pos.x < b[2] + 3 && p.pos.z > b[1] - 3 && p.pos.z < b[3] + 3 && p.pos.y > 1.2) why ||= 'Someone is standing on it'; return { cells, rock, fill, cost, gives: { stone: floor(rock / 10) }, why };
  }
  const lacks = c => { for (const k in c) if (!(F().stock[k] >= c[k])) return k; return null; };
  function blast(b) { const q = quote(b); if (q.why || lacks(q.cost) || !F().spend(q.cost)) return false; F().add('stone', q.gives.stone); begin(b); G.net.tellLand?.(b); return true; }
  const begin = b => { queue.push(b); };
  const v = new THREE.Vector3(); function boom(b) { const x = b[0] + random() * (b[2] - b[0]), z = b[1] + random() * (b[3] - b[1]), y = W().groundAt(x, z); v.set(x, y + .5, z); G.fx.explosion?.(v.clone(), 7, 'rocket'); G.bus.emit('explosion', { pos: v.clone(), radius: 5, kind: 'rocket', blasting: true }); const d = hypot(x - G.player.pos.x, z - G.player.pos.z); if (d < 90) G.director?.shake?.(.5 * (1 - d / 90)); for (let i = 0; i < 3; i++) G.fx.smoke?.(v.clone().add(new THREE.Vector3(random() * 6 - 3, random() * 3, random() * 6 - 3)), 3.4, 3.6, 0x9a8468); }
  // ---- the marked area: drawn over the rock, and seen through it
  const mat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: .34, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), edge = new THREE.LineBasicMaterial({ color: 0xffc27a, transparent: true, opacity: .95, depthTest: false, toneMapped: false }), veil = new THREE.Mesh(new THREE.BufferGeometry(), mat), line = new THREE.LineSegments(new THREE.BufferGeometry(), edge); for (const m of [veil, line]) { m.frustumCulled = false; m.visible = false; m.renderOrder = 6; m.matrixAutoUpdate = false; G.scene.add(m); }
  function draw(b, ok) {
    const P = [], L = [], n = max(4, round((b[2] - b[0]) / 2)), s = (b[2] - b[0]) / n, h = (i, j) => max(.05, W().heightAt(b[0] + i * s, b[1] + j * s)) + .15, q = (i, j) => [b[0] + i * s, h(i, j), b[1] + j * s]; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const A = q(i, j), B = q(i + 1, j), C = q(i + 1, j + 1), D = q(i, j + 1); P.push(...A, ...D, ...B, ...B, ...D, ...C); }
    const c = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]; let topY = 2; for (let i = 0; i <= n; i += 2) for (const e of [[i, 0], [i, n], [0, i], [n, i]]) topY = max(topY, h(...e)); c.forEach((a, i) => { const e = c[(i + 1) % 4]; L.push(a[0], .1, a[1], e[0], .1, e[1], a[0], topY, a[1], e[0], topY, e[1], a[0], .1, a[1], a[0], topY, a[1]); });
    for (const [m, A] of [[veil, P], [line, L]]) { m.geometry.dispose(); m.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); m.visible = true; } mat.color.set(ok ? 0xffa040 : 0xff3a22); edge.color.set(ok ? 0xffc27a : 0xff6a50);
  }
  const clear = () => { veil.visible = line.visible = false; spot = bill = null; key = ''; T.label = ''; }, o = new THREE.Vector3(), d = new THREE.Vector3();
  function tool(I, dt, tac) {
    if (I.pressed('KeyR')) { size = (size + (I.down('ShiftLeft') ? SIZES.length - 1 : 1)) % SIZES.length; key = ''; } if (I.mouse.rr) { clear(); return false; }
    G.director.pointerRay(o, d); const w = W().raycast(o, d, tac ? 400 : REACH + 6), t = d.y < -1e-4 ? -o.y / d.y : 1e9, P = G.player, hit = w?.point ?? (t < (tac ? 400 : REACH) ? v.copy(o).addScaledVector(d, t) : null), S = SIZES[size]; age += dt;
    if (!hit || !tac && hypot(hit.x - P.pos.x, hit.z - P.pos.z) > REACH) { clear(); T.label = 'Too far away'; return true; }
    const l = hypot(d.x, d.z) || 1, k = tac ? 0 : S / 2 - 2, x = round((hit.x + d.x / l * k - S / 2) / 4) * 4, z = round((hit.z + d.z / l * k - S / 2) / 4) * 4, id = `${x},${z},${S}`; if (id !== key && age > .06 || age > .7) { key = id; age = 0; spot = [x, z, x + S, z + S]; bill = quote(spot); T.ok = !bill.why && !lacks(bill.cost); draw(spot, T.ok); }
    const short = bill && lacks(bill.cost); T.label = !bill ? '' : bill.why ? `${bill.why}. [R] ${S} × ${S} m` : short ? `Not enough ${G.cfg.ITEMS[short].name.toLowerCase()}: it takes ${bill.cost[short].toLocaleString('en-US')}. [R] ${S} × ${S} m` : `[LMB] Level ${S} × ${S} m for ${Object.entries(bill.cost).map(([i, n]) => `${n.toLocaleString('en-US')} ${G.cfg.ITEMS[i].name.toLowerCase()}`).join(', ')}${bill.gives.stone ? `, and get ${bill.gives.stone.toLocaleString('en-US')} stone` : ''}  ·  [R] Size`;
    if (I.mouse.lp && spot) { if (!T.ok) G.bus.emit('build:deny', { reason: bill.why || `Not enough ${G.cfg.ITEMS[short]?.name.toLowerCase()}` }); else if (live()) { blast(spot); key = ''; } else { G.net.request('level', { box: spot }); key = ''; } } return true;
  }
  return {
    tool, clear, ghost: T, quote, blast, begin, get busy() { return !!now || queue.length > 0; }, sizes: SIZES, good: b => Array.isArray(b) && b.length === 4 && b.every(Number.isInteger) && b[2] - b[0] >= 4 && b[2] - b[0] <= 48 && b[3] - b[1] >= 4 && b[3] - b[1] <= 48,
    reset() { queue.length = 0; now = null; clear(); },
    update(dt) {
      if (!now && queue.length) { const b = queue.shift(); now = { b, t: 0, next: 0, done: false }; const me = now; W().level(b, () => me.t > 2.4, () => { me.done = true; }); G.bus.emit('land:blast', { box: b }); }
      if (!now) return; now.t += dt; if (!now.done && now.t > now.next && now.t < 9) { now.next = now.t + .09 + random() * .1; boom(now.b); } if (now.done) { const b = now.b; now = null; const c = (b[0] + b[2]) / 2, e = (b[1] + b[3]) / 2, r = (b[2] - b[0]) / 2; for (let i = 0; i < 16; i++) G.fx.smoke?.(new THREE.Vector3(c + (random() * 2 - 1) * r, random() * 4, e + (random() * 2 - 1) * r), 4.5, 4.5, 0xa89272); G.rails?.regrade?.(b); G.enemies?.nav?.forget?.(c, e, r + 66); G.bus.emit('land:done', { box: b }); }
    },
  };
}
