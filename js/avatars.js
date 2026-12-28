// Third-person teammates: draws every remote player with procedural animation, in the bodies of people.js (hi-vis, jeans, a hard hat or cap in the player's colour).
// Bones are placed directly in avatar space (world axes, origin at the feet), so feet plant by IK, hands sit on the
// gun by IK and any mix of run direction, crouch, slide, jump, aim, reload and death blends without clips.
//
//   avatars.fire(player, endPoint, weapon?)   muzzle flash, tracer and sound for a remote shot
//   avatars.muzzle(player, out)               world position of the gun muzzle
//   avatars.addActor(obj) / removeActor(obj)  draw an extra player-shaped object that is not in G.players (menu scene)
import * as THREE from 'three';
import { hullMaterial } from './kit.js';
import { createPeople } from './peoplerender.js';
import { BONES, B, DIM, HOLD, bodyGeometry, outfit, fallbackGun, toolModel, flatten, solveIK, aimLimb } from './avatarmodel.js';

const { sin, cos, abs, min, max, PI, hypot, exp } = Math, TAU = PI * 2;
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, smooth = t => t * t * (3 - 2 * t);
const wrap = a => { a = (a + PI) % TAU; return (a < 0 ? a + TAU : a) - PI; };
const damp = (a, b, k, dt) => a + (b - a) * (1 - exp(-k * dt));
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

// Gun poses in the aim frame (origin between the shoulders, -Z = where the player looks): x y z pitch yaw roll
const POSE = {
  ready: [.115, -.135, -.3, 0, .03, 0], ads: [.085, .015, -.31, 0, 0, 0], relax: [.09, -.235, -.27, -.42, .34, .1], sprint: [.1, -.25, -.25, .42, .95, .32],
  reload: [.1, -.12, -.27, .34, .16, -.42], tool: [.14, -.17, -.36, -.06, .06, 0], pistol: [.045, -.09, -.43, 0, .02, 0], pistolAds: [.02, .045, -.47, 0, 0, 0], pistolSprint: [.17, -.3, -.2, .5, .2, .2],
  low: [.13, -.3, -.24, 0, .03, 0], shoulder: [.15, .03, -.2, 0, 0, 0],
};
const pose = new Float32Array(6), blend = (p, w) => { if (w > 0) for (let i = 0; i < 6; i++) pose[i] += (p[i] - pose[i]) * w; };

const t1 = V(), t2 = V(), t3 = V(), t4 = V(), t5 = V(), perp = V(), q1 = Q(), q2 = Q(), q3 = Q(), eu = new THREE.Euler();
const solve = (a, target, l1, l2, pole, mid) => solveIK(a, target, l1, l2, pole, mid, perp), aimBone = aimLimb;

export function createAvatars(G) {
  const all = new Map(), actors = [], guns = new Map(); let gunLib = null, clock = 0;
  import('./gunmodels.js').then(m => { if (m.gunModel) { gunLib = m; guns.clear(); for (const a of all.values()) a.held = ''; } }).catch(() => { /* not there: simple rifles */ });

  // Real bodies, once their file is here (enemies.js fetches the same one). Until then, and if it never comes, the plain rig stands in.
  let ppl = null, crowd = null; const kinds = [], white = [1, 1, 1], GR = [1, 0, 0, 0, .342, -.94, 0, .94, .342], GL = [0, -.57, .82, 1, 0, 0, 0, .82, .57]; // hand frames in gun space, as in soldierrig.js
  import('./people.js').then(async m => { const k = await m.open(); const c = createPeople(G, { rows: 16 }); for (const n of ['f_man', 'f_woman']) { const L = k.looks.find(l => l.name === n); if (L) kinds.push(c.register('mate:' + n, { inverseBind: k.bind, dims: k.dims, meshes: [0, 1, 2].map(l => ({ lod: l, geometry: L.geometry[l], material: k.material(), shadow: true })) })); } if (!kinds.length) return; for (const n of ['hipX', 'thigh', 'shin', 'ankle', 'spine', 'chest', 'neck', 'shX', 'shY', 'upper', 'fore']) if (k.dims[n]) DIM[n] = k.dims[n]; ppl = m; crowd = c; }).catch(e => console.warn('[avatars] people', e));
  const m3 = new THREE.Matrix4();
  function wearBody(a) {
    const p = a.p, id = Math.abs(p.id | 0), look = id % kinds.length; if (!a.e) a.e = { P: new Float32Array(16 * 16), HP: new Float32Array(24), outfit: kinds[look], wear: [white, white, white, white], palRow: 0, col: null };
    const e = a.e, o = a.root.position; if (e.col !== p.color) { e.col = p.color; e.palRow = ppl.paletteRow(look ? 'f_woman' : 'f_man', '', id >> 1 & 7, new THREE.Color(p.color ?? '#e8590c').getHex()); }
    for (let i = 0; i < 16; i++) { const b = a.bones[i], q = m3.makeRotationFromQuaternion(b.quaternion).elements, k = i * 16; for (let r = 0; r < 3; r++) { e.P[k + r * 4] = q[r]; e.P[k + r * 4 + 1] = q[r + 4]; e.P[k + r * 4 + 2] = q[r + 8]; } e.P[k + 3] = b.position.x + o.x; e.P[k + 7] = b.position.y + o.y; e.P[k + 11] = b.position.z + o.z; }
    for (let i = 0; i < 2; i++) { const f = (B.foreL + i) * 16, h = (B.handL + i) * 16, g = i ? GR : GL; for (let r = 0; r < 3; r++) { const q = i * 12 + r * 4, A = f + r * 4, H = h + r * 4; for (let c = 0; c < 3; c++) e.HP[q + c] = a.dead ? e.P[A + c] : e.P[H] * g[c] + e.P[H + 1] * g[c + 3] + e.P[H + 2] * g[c + 6]; e.HP[q + 3] = e.P[A + 3] - e.P[A + 1] * DIM.fore; } }
    const d = t1.copy(o).distanceTo(G.camera.position); crowd.put(e, d < 18 ? 0 : d < 45 ? 1 : 2, a.hurt * .8, a.dead > 3 ? clamp((a.dead - 3) / .6) : 0);
    if (a.body.visible) { a.body.visible = false; a.gunMesh = new THREE.Mesh(gun(a.held || 'kestrel').geometry, a.mat); a.gunMesh.castShadow = a.gunMesh.receiveShadow = true; a.gunMesh.frustumCulled = false; a.root.add(a.gunMesh); }
    const g = gun(a.held || 'kestrel').geometry; if (a.gunMesh.geometry !== g) a.gunMesh.geometry = g; a.gunMesh.position.copy(a.gunBone.position); a.gunMesh.quaternion.copy(a.gunBone.quaternion);
  }

  bodyGeometry('#e8590c'); // build the rig now, while the loading bar is up, not when the first teammate appears
  // Gun parts that glow when hot carry a negative glow value, which only the first-person material understands.
  function noHeat(g) { const s = g.attributes.aSurf; let any = false; for (let i = 0; i < s.count && !any; i++) any = s.getZ(i) < 0; if (!any) return g; const c = new THREE.BufferGeometry(), a = s.clone(); for (let i = 0; i < a.count; i++) if (a.getZ(i) < 0) a.setZ(i, 0); for (const n in g.attributes) c.setAttribute(n, n === 'aSurf' ? a : g.attributes[n]); if (g.index) c.setIndex(g.index); return c; }
  // Everything the animator needs to know about a held object, measured once.
  function gun(id) {
    if (guns.has(id)) return guns.get(id);
    let geometry, muzzle, own = false;
    try { const r = gunLib?.gunModel?.(id), src = r?.geometry?.isBufferGeometry && !r.isObject3D ? r.geometry : r?.object ?? r?.group ?? r; geometry = src ? flatten(src) : null; const mz = gunLib?.gunMuzzle?.(id); if (geometry) { own = true; geometry.computeBoundingBox(); const b = geometry.boundingBox; muzzle = mz ? (mz.isVector3 ? mz.clone() : new THREE.Vector3(...mz)) : new THREE.Vector3((b.min.x + b.max.x) / 2, lerp(b.min.y, b.max.y, .7), b.min.z); } } catch (e) { console.warn('[avatars] gun model', id, e); geometry = null; }
    if (geometry) geometry = noHeat(geometry); else ({ geometry, muzzle } = id === 'tool' ? toolModel() : fallbackGun(id));
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    const h = HOLD[id] ?? {}, b = geometry.boundingBox, lib = own ? gunLib.gunHold?.(id) : null, pt = (v, d) => v ? (v.isVector3 ? v.clone() : new THREE.Vector3(...v)) : d;
    const grip = pt(lib?.grip ?? (own ? h.grip : null), V()), fore = pt(lib?.fore ?? (own ? h.fore : null), h.pistol ? new THREE.Vector3(-.008, -.012, .012).add(grip) : new THREE.Vector3(grip.x, muzzle.y - .012, max(grip.z - .33, lerp(grip.z, muzzle.z, .62))));
    if (id === 'tool' && !own) fore.set(0, .0, -.19);
    const g = { id, geometry, muzzle, grip, fore, mag: pt(lib?.mag ?? h.mag, new THREE.Vector3(grip.x, grip.y - .06, grip.z - .12)), butt: b.max.z - grip.z, hold: h };
    guns.set(id, g); return g;
  }

  function make(p) {
    const root = new THREE.Group(), mat = hullMaterial({ scale: 2.6, grime: .5, wearColor: 0x82888e, unique: true }), body = new THREE.SkinnedMesh(outfit(p.color ?? '#e8590c', 'kestrel', gun('kestrel').geometry), mat), bones = BONES.map(n => { const b = new THREE.Bone(); b.name = n; root.add(b); return b; });
    body.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4()); body.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 2); body.castShadow = body.receiveShadow = true;
    root.add(body); root.name = 'avatar'; root.visible = false; G.scene.add(root);
    const a = { p, root, body, mat, bones, gunBone: bones[B.gun], held: '', tag: null, tagHp: null, tagName: '', tagCol: '', color: p.color, last: V().copy(p.pos), v: V(), hipYaw: p.yaw ?? 0, turning: 0, phase: G.rng(), move: 0, crouch: 0, slide: 0, air: 0, ads: 0, sprint: 0, build: 0, reload: 0, reloadT: 0, relax: 0, land: 0, landV: 0, wasAir: false, fallV: 0, dead: 0, alive: false, spawn: 1, side: 1,
      kick: 0, lean: 0, roll: 0, swing: 0, seed: G.rng() * 10, gunP: V(), gunQ: Q(), drop: V(), dropQ: Q(), dropV: 0, foot: [0, 0], stepL: 0, visorT: 0, hurt: 0, hp: p.hp ?? 100, first: true };
    all.set(p, a); return a;
  }
  function kill(a) { G.scene.remove(a.root); a.body.skeleton.dispose(); a.mat.dispose(); if (a.tag) { a.tag.material.map.dispose(); a.tag.material.dispose(); } all.delete(a.p); }

  // ---- Name tag: one canvas sprite, redrawn only when the text or the health step changes -----------------------------
  function tag(a) {
    const p = a.p, hp = Math.ceil(clamp((p.hp ?? 1) / (p.maxHp || 100)) * 20), show = p.alive && hp < 20, step = show ? hp : -1;
    if (!a.tag) { const c = document.createElement('canvas'); c.width = 320; c.height = 80; const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.generateMipmaps = false; map.minFilter = THREE.LinearFilter; a.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, fog: false })); a.tag.renderOrder = 900; a.tag.center.set(.5, 0); a.tag.name = 'nametag'; a.root.add(a.tag); }
    const talk = G.voice?.heard(p.id) ?? ''; if (step !== a.tagHp || p.name !== a.tagName || p.color !== a.tagCol || talk !== a.tagTalk) {
      a.tagTalk = talk; a.tagHp = step; a.tagName = p.name; a.tagCol = p.color; const c = a.tag.material.map.image, x = c.getContext('2d'), name = String(p.name ?? 'Asset').slice(0, 16); x.clearRect(0, 0, 320, 80);
      x.font = '600 34px "Barlow Condensed", "Roboto Condensed", "Arial Narrow", system-ui, sans-serif'; x.textBaseline = 'middle'; const w = min(270, x.measureText(name).width), x0 = 160 - (w + 20) / 2;
      x.shadowColor = 'rgba(0,0,0,.85)'; x.shadowBlur = 7; x.fillStyle = p.color; x.beginPath(); x.moveTo(x0, 22); x.lineTo(x0 + 10, 30); x.lineTo(x0, 38); x.closePath(); x.fill(); x.fillStyle = '#f2efe6'; x.fillText(name, x0 + 20, 31, 270); if (talk) { x.strokeStyle = '#f2efe6'; x.lineWidth = 4; x.lineCap = 'round'; for (const r of [7, 14]) { x.beginPath(); x.arc(x0 + 26 + w, 31, r, -.8, .8); x.stroke(); } }
      if (show) { x.shadowBlur = 3; x.fillStyle = 'rgba(10,12,14,.75)'; x.fillRect(90, 56, 140, 10); x.shadowBlur = 0; x.fillStyle = hp <= 6 ? '#ff5a3c' : '#f2efe6'; x.fillRect(92, 58, 136 * hp / 20, 6); }
      a.tag.material.map.needsUpdate = true;
    }
    const cam = G.camera, d = t1.copy(a.root.position).distanceTo(t2.setFromMatrixPosition(cam.matrixWorld)), top = G.view === 'tactical', h = clamp(d * Math.tan(cam.fov * PI / 360) * 2 * (top ? .05 : .06), .16, 9);
    a.tag.scale.set(h * 4, h, 1); a.tag.material.opacity = clamp((d - 1.2) / 1.5) * lerp(1, .5, clamp((d - 25) / 70)); a.tag.visible = G.state.mode !== 'menu' && G.state.mode !== 'infil' && !p.actor && (p.alive || a.dead < 2.5);
    a.tag.position.copy(a.bones[B.head].position); a.tag.position.y += .4 + h * .1;
  }

  // ---- The animator ---------------------------------------------------------------------------------------------------
  const fwd = V(), right = V(), hipF = V(), hipR = V(), vdir = V(), pel = V(), spi = V(), che = V(), neck = V(), mid = V(), pole = V(), ankle = [V(), V()], hip = V(), sh = V(), wrist = V(), gunP = V(), handP = V(), qAim = Q(), qPel = Q(), qSpi = Q(), qChe = Q(), qHead = Q(), qGun = Q(), qFoot = Q(), dq = Q();
  const ypr = (out, yaw, pitch, roll = 0) => out.setFromEuler(eu.set(pitch, yaw, roll, 'YXZ'));

  const speedy = a => a.v.x * a.v.x + a.v.z * a.v.z > 4;
  function animate(a, dt) {
    const p = a.p, st = p.st ?? {}, now = G.time.now, bones = a.bones;
    // observed motion: feet follow what is drawn, not what the network claims
    t1.copy(p.pos).sub(a.last); a.last.copy(p.pos);
    if (a.first || t1.lengthSq() > 9) { a.v.set(0, 0, 0); a.first = false; a.hipYaw = p.yaw; } else if (dt > 0) a.v.lerp(t1.multiplyScalar(1 / dt), 1 - exp(-14 * dt));
    a.root.position.copy(p.pos);
    if (p.alive && !a.alive) { a.alive = true; a.dead = 0; a.spawn = 0; a.hp = p.hp; a.v.set(0, 0, 0); a.hipYaw = p.yaw; a.reload = 0; if (now > 1 && !p.actor) { G.fx.ring?.(p.pos, 1.3, 0xbfe6ff); G.fx.light?.(t1.copy(p.pos).setY(p.pos.y + 1.2), 0xbfe6ff, 14, 7, .5); } }
    if (!p.alive && a.alive) { a.alive = false; a.dead = 1e-4; const f = -sin(p.yaw) * a.v.x - cos(p.yaw) * a.v.z; a.side = f > 2.5 ? -1 : 1; a.drop.copy(a.gunP); a.dropQ.copy(a.gunQ); a.dropV = 1.2; }
    if (st.slide && a.slide < .02 && speedy(a)) G.audio.play?.('slide', { pos: p.pos, vol: .8 }); if (a.slide > .5 && !p.actor && (a.puff = (a.puff ?? 0) - dt) <= 0) { a.puff = .07; G.fx.dust?.(p.pos, .5); }
    if (a.dead) a.dead += dt; a.spawn = min(1, a.spawn + dt * 1.9);
    if (a.dead > 3.6 || (!p.alive && !a.dead)) { if (a.root.visible && a.dead) { G.fx.ring?.(p.pos, 1, 0xbfe6ff); G.fx.smoke?.(t1.copy(p.pos).setY(p.pos.y + .3), .8, .8, 0xcfd8de); } a.root.visible = false; return false; }
    a.root.visible = !p.ride; // whoever drives is inside
    if (p.hp < a.hp - .5) a.hurt = 1; a.hp = p.hp; a.hurt = max(0, a.hurt - dt * 5);

    const speed = hypot(a.v.x, a.v.z), yaw = p.yaw, pitch = clamp(p.pitch ?? 0, -1.35, 1.35), airborne = st.grounded === false && !st.mantle;
    fwd.set(-sin(yaw), 0, -cos(yaw)); right.set(cos(yaw), 0, -sin(yaw)); const vf = a.v.dot(fwd), vr = a.v.dot(right);
    a.move = damp(a.move, clamp(speed / 1.4), 11, dt); a.crouch = damp(a.crouch, st.crouch && !st.slide ? 1 : 0, 11, dt); a.slide = damp(a.slide, st.slide ? 1 : 0, st.slide ? 15 : 9, dt); a.air = damp(a.air, airborne ? 1 : 0, airborne ? 12 : 18, dt); a.ads = damp(a.ads, max(p.adsT ?? 0, st.ads ? 1 : 0), 16, dt);
    a.sprint = damp(a.sprint, st.sprint && speed > 4 && !st.slide ? 1 : 0, 9, dt); a.build = damp(a.build, p.building ? 1 : 0, 12, dt); a.reload = damp(a.reload, p.reloading ? 1 : 0, 12, dt); a.reloadT = p.reloading ? a.reloadT + dt : 0;
    const since = now - (p.shotAt ?? -9), firing = since < .9; a.kick = since < 0 ? 0 : exp(-since * 16); a.relax = damp(a.relax, !firing && since > 3 && !st.ads && !p.building ? 1 : 0, firing ? 22 : 4, dt);
    if (airborne) { a.wasAir = true; a.fallV = min(a.fallV, a.v.y); } else if (a.wasAir) { a.wasAir = false; a.landV = clamp(a.fallV * .16, -1.9, -.3); a.fallV = 0; if (!p.actor) { G.fx.dust?.(p.pos, .7); G.audio.play?.('land', { pos: p.pos, vol: .7 }); } }
    a.landV += (-a.land * 190 - a.landV * 17) * dt; a.land += a.landV * dt; // landing dip spring

    // hips turn part of the way toward the run direction, and lag behind the aim when standing
    const alpha = Math.atan2(vr, vf), back = abs(alpha) > 1.85, rel = back ? wrap(alpha - PI) : alpha; let hipT = yaw - clamp(rel * (a.sprint > .5 ? .92 : .62), -1.05, 1.05);
    if (speed < .5) { const d = wrap(yaw - a.hipYaw); if (abs(d) > .85) a.turning = 1; else if (abs(d) < .06) a.turning = 0; hipT = a.turning ? yaw : a.hipYaw; } else a.turning = 0;
    a.hipYaw += wrap(hipT - a.hipYaw) * (1 - exp(-(speed < .5 ? 7 : 11) * dt)); { const d = wrap(yaw - a.hipYaw); if (abs(d) > 1.3) a.hipYaw = yaw - Math.sign(d) * 1.3; }

    // gait clock: feet are on the ground for `duty` of the cycle and move at exactly ground speed while there
    const step = max(a.move, a.turning * .55), stride = lerp(lerp(lerp(1.2, 2.45, clamp((speed - 1) / 3.6)), 3.5, a.sprint), 1.45, a.crouch), duty = lerp(lerp(.5, .4, clamp((speed - 2) / 3)), .3, a.sprint) + a.crouch * .12, prev = a.phase;
    a.phase = (a.phase + dt * (speed > .5 ? speed / stride : a.turning * 1.7)) % 1;
    if (speed > .05) vdir.set(a.v.x, 0, a.v.z).multiplyScalar(1 / speed); const ph = a.phase * TAU, ground = 1 - max(a.air, a.slide);
    if (step > .4 && ground > .6 && a.alive && ((prev < .02 !== a.phase < .02 && a.phase < .1) || (prev < .5 && a.phase >= .5))) { const on = G.factory.at?.(Math.floor(p.pos.x), Math.floor(p.pos.z)); G.audio.play?.(on && on.type !== 'pole' ? 'step_metal' : 'step_snow', { pos: p.pos, vol: a.crouch > .5 ? .35 : a.sprint > .5 ? 1 : .7 }); if (a.sprint > .5) G.fx.dust?.(p.pos, .35); }

    // pelvis
    const bob = -cos((a.phase - duty / 2) * TAU * 2) * lerp(lerp(.026, .045, a.sprint), .012, a.crouch) * a.move * ground, breathe = sin(clock * 1.7 + a.seed);
    let h = lerp(.955 - a.move * .045 - a.sprint * .015, .47, a.crouch); h = lerp(h, .27, a.slide); h = lerp(h, .93, a.air * (1 - a.slide)); h += bob + a.land * .55 + breathe * .003 - (1 - smooth(a.spawn)) * .42;
    const leanT = clamp(vf * .022, -.09, .12) + a.sprint * .17 + a.crouch * .24 - a.slide * .62 + (a.air ? clamp(a.v.y * -.012, -.05, .1) * a.air : 0) - a.land * .6 + (1 - a.spawn) * .3; a.lean = damp(a.lean, leanT, 10, dt); a.roll = damp(a.roll, clamp(vr * .016, -.09, .09), 8, dt);
    const twist = sin(ph) * lerp(.1, .2, a.sprint) * a.move * ground;
    hipF.set(-sin(a.hipYaw), 0, -cos(a.hipYaw)); hipR.set(cos(a.hipYaw), 0, -sin(a.hipYaw));
    ypr(qPel, a.hipYaw + twist, -a.lean * .75, -a.roll + sin(ph) * .035 * a.move); pel.set(0, h, 0).addScaledVector(hipR, sin(ph + .6) * .018 * a.move).addScaledVector(hipF, -a.crouch * .1 - a.sprint * .02);

    // chest follows the aim; the spine sits halfway
    const blade = lerp(lerp(.3, .12, a.sprint), .05, a.build), chestYaw = yaw - blade + wrap(a.hipYaw - yaw) * lerp(.18, .55, a.sprint) - twist * lerp(.35, .9, a.sprint);
    ypr(qChe, chestYaw, pitch * .52 - lerp(a.lean, .12, a.slide) * lerp(.8, 1.1, a.sprint) - a.ads * .06 + breathe * .012 - a.kick * -.03 + a.hurt * .1, -a.roll * .4); ypr(qAim, yaw, pitch, 0);

    if (a.dead) collapse(a, dt, h); else {
      // feet
      for (let i = 0; i < 2; i++) {
        const s = i ? 1 : -1, f = (a.phase + (i ? .5 : 0)) % 1, A = ankle[i], E = min(1.05, stride * duty), sw = f > duty, u = sw ? (f - duty) / (1 - duty) : f / duty; let along, lift = 0, tilt;
        if (!sw) { along = lerp(E * .44, -E * .56, u); tilt = u < .2 ? lerp(.3, 0, u / .2) * lerp(1, .3, a.sprint) : -smooth(clamp((u - .5) / .5)) * .85; }
        else { along = lerp(-E * .56, E * .44, smooth(u)); lift = sin(PI * Math.pow(u, .75)) * lerp(lerp(.13, .3, clamp((speed - 2) / 4)), .46, a.sprint) * lerp(1, .4, a.crouch); tilt = lerp(-1.05, .3, smooth(clamp(u * 1.15))); if (back) tilt *= .4; }
        if (a.turning && speed < .5) { along = 0; tilt = 0; lift = sw ? sin(u * PI) * .09 : 0; }
        // standing stance: left foot ahead, right foot back and turned out
        const cr = a.crouch, sx = s * lerp(lerp(.135, .15, cr), .085, a.move), sz = (i ? .13 + cr * .1 : -.12 - cr * .14) * (1 - step), restTilt = i ? -cr * .75 : 0; tilt = lerp(restTilt, tilt, step);
        A.set(0, DIM.ankle, 0).addScaledVector(hipR, sx).addScaledVector(hipF, -sz); A.addScaledVector(vdir, along * step); A.y += lift * step;
        const px = tilt < 0 ? -.15 : .06; A.addScaledVector(hipF, -(px - (cos(tilt) * px + sin(tilt) * DIM.ankle)) * .9); A.y += -DIM.ankle + cos(tilt) * DIM.ankle - sin(tilt) * px; // roll over toe or heel
        if (ground > .3 && !p.actor?.flat) { const y = G.world.heightAt?.(p.pos.x + A.x, p.pos.z + A.z) - p.pos.y; if (abs(y) < .45 && a.onTerrain) A.y += y; }
        let toe = -s * lerp(.2, .06, a.move) * (i ? 1.4 : .6);
        if (a.air > .01) { const up = clamp(.5 + a.v.y * .12); t1.copy(pel).addScaledVector(hipR, s * .11).addScaledVector(hipF, i ? -.24 : .2); t1.y -= lerp(.76, i ? .5 : .56, up); A.lerp(t1, a.air); tilt = lerp(tilt, -.55, a.air); }
        if (a.slide > .01) { t1.set(0, 0, 0).addScaledVector(vdir, i ? .16 : .72).addScaledVector(hipR, i ? .2 : -.05); t1.y = i ? .13 : .11; A.lerp(t1, a.slide); tilt = lerp(tilt, i ? -.5 : .65, a.slide); toe = lerp(toe, i ? -.7 : 0, a.slide); }
        hip.set(s * DIM.hipX, -.04, 0).applyQuaternion(qPel).add(pel); pole.copy(hipF).addScaledVector(hipR, s * lerp(.12, .55, max(a.crouch * (1 - a.move * .6), i ? a.slide : 0))); if (a.slide > .5) pole.y += .8;
        solve(hip, A, DIM.thigh, DIM.shin, pole, mid); t2.copy(perp).negate(); aimBone(bones[B.thighL + i], hip, mid, t2); aimBone(bones[B.shinL + i], mid, A, t2);
        bones[B.footL + i].position.copy(A); ypr(bones[B.footL + i].quaternion, a.hipYaw + toe, tilt);
      }
      // spine chain
      spi.set(0, DIM.spine, 0).applyQuaternion(qPel).add(pel); qSpi.copy(qPel).slerp(qChe, .5); che.set(0, DIM.chest - DIM.spine, 0).applyQuaternion(qSpi).add(spi); neck.set(0, DIM.neck, 0).applyQuaternion(qChe).add(che);
      ypr(qHead, yaw - a.ads * .05, pitch * .85 - .02 + a.hurt * -.12, -a.ads * .16 * (1 - a.build)); neck.addScaledVector(fwd, .012 + a.ads * .03); neck.y -= a.ads * .025;
      // gun
      const id = a.build > .5 ? 'tool' : p.weapon ?? 'kestrel', g = gun(id), pistol = g.hold.pistol, W = G.cfg.WEAPONS[id];
      if (a.held !== id) { a.held = id; if (!crowd) a.body.geometry = outfit(p.color ?? '#e8590c', id, g.geometry); }
      pose.set(id === 'tool' ? POSE.tool : pistol ? POSE.pistol : g.hold.low ? POSE.low : g.hold.shoulder ? POSE.shoulder : POSE.ready);
      if (id !== 'tool') { blend(pistol ? POSE.pistolAds : g.hold.low ? POSE.low : g.hold.shoulder ? POSE.shoulder : POSE.ads, a.ads); blend(POSE.relax, a.relax * (1 - a.ads) * (1 - a.reload) * (g.hold.shoulder ? .7 : 1) * lerp(.85, .55, a.move)); }
      blend(pistol ? POSE.pistolSprint : POSE.sprint, a.sprint * (1 - clamp(a.kick * 3)) * (1 - a.reload)); blend(POSE.reload, a.reload * .9);
      if (!pistol && id !== 'tool' && !g.hold.low && !g.hold.shoulder) pose[2] = min(pose[2], -.02 - g.butt * lerp(.92, .8, a.sprint)); // keep the stock out of the chest
      const swing = sin(ph) * a.move * ground; pose[0] += swing * lerp(.008, .05, a.sprint); pose[1] += -cos(ph * 2) * .01 * a.move + breathe * .004 + a.land * .12; pose[4] += swing * lerp(.015, .16, a.sprint); pose[2] += a.kick * .05; pose[3] += a.kick * (pistol ? .14 : .055) + a.hurt * .08;
      sh.set(0, DIM.shY, 0).applyQuaternion(qChe).add(che); gunP.set(pose[0], pose[1], pose[2]).applyQuaternion(qAim).add(sh); ypr(q1, pose[4], pose[3], pose[5]); qGun.copy(qAim).multiply(q1);
      a.gunBone.quaternion.copy(qGun); a.gunBone.position.copy(g.grip).negate().applyQuaternion(qGun).add(gunP); a.gunP.copy(a.gunBone.position); a.gunQ.copy(qGun);
      // right arm
      reach(a, 1, gunP, qGun, qGun);
      // left arm: on the handguard, or working the magazine
      handP.copy(g.fore).sub(g.grip).applyQuaternion(qGun).add(gunP);
      if (a.reload > .02) {
        const T = W?.perShell ? W.reload : W?.reload ?? 1.8, u = (a.reloadT / T) % 1, mag = t3.copy(g.mag).sub(g.grip).applyQuaternion(qGun).add(gunP), pouch = t4.set(-.2, .02, -.1).applyQuaternion(qPel).add(pel), bolt = t5.set(-.02, .07, -.02).applyQuaternion(qGun).add(gunP);
        if (u < .14) t2.copy(handP).lerp(mag, smooth(u / .14)); else if (u < .36) t2.copy(mag).lerp(pouch, smooth((u - .14) / .22)); else if (u < .6) t2.copy(pouch).lerp(mag, smooth((u - .36) / .24)); else if (u < .74) t2.copy(mag).lerp(bolt, smooth((u - .6) / .14)); else if (u < .82) t2.copy(bolt).addScaledVector(t1.set(0, 0, 1).applyQuaternion(qGun), smooth((u - .74) / .08) * .09); else t2.copy(bolt).lerp(handP, smooth((u - .82) / .18));
        handP.lerp(t2, a.reload);
      }
      reach(a, 0, handP, qGun, qGun, g);
      set(bones[B.pelvis], pel, qPel); set(bones[B.spine], spi, qSpi); set(bones[B.chest], che, qChe); set(bones[B.head], neck, qHead);
    }
    a.onTerrain = abs((G.world.heightAt?.(p.pos.x, p.pos.z) ?? 0) - p.pos.y) < .25;
    const far = clamp((t1.copy(p.pos).distanceTo(G.camera.position) - 12) / 38); // far away, lights and suit lift off the dark rock
    a.mat.userData.uFlash.value = a.hurt * .25 + far * .045; a.mat.userData.uGlow.value = a.dead ? max(0, 1 - a.dead * 1.4) * (sin(a.dead * 60) > -.3 ? 1 : .3) : 1 + 3.5 * far;
    return true;
  }
  const set = (b, p, q) => { b.position.copy(p); b.quaternion.copy(q); };
  // Arm from the current chest pose to a hand placed at `at` with orientation q. side 0 left, 1 right.
  function reach(a, i, at, q, qPole, g) {
    const s = i ? 1 : -1, bones = a.bones, w = i ? DIM.wristR : DIM.wristL; sh.set(s * DIM.shX, DIM.shY, 0).applyQuaternion(qChe).add(che);
    wrist.set(...w).applyQuaternion(q).add(at); const R = (DIM.upper + DIM.fore) * .985;
    if (g) { t1.set(0, 0, 1).applyQuaternion(q); for (let k = 0; k < 6 && wrist.distanceTo(sh) > R; k++) { wrist.addScaledVector(t1, .035); at.addScaledVector(t1, .035); } } // long gun: hold it closer
    pole.set(s * (i ? .62 : .5), -.8, .3).applyQuaternion(qChe); solve(sh, wrist, DIM.upper, DIM.fore, pole, mid);
    t2.copy(perp); aimBone(bones[B.armL + i], sh, mid, t2); aimBone(bones[B.foreL + i], mid, wrist, t2);
    const hand = bones[B.handL + i]; hand.quaternion.copy(q); hand.position.set(...w).applyQuaternion(q).negate().add(wrist);
  }
  // Knees go, then the whole body topples onto its back (side 1) or face (side -1).
  function collapse(a, dt, h) {
    const T = a.dead, sd = a.side, k1 = smooth(clamp(T / .34)), k2 = clamp((T - .2) / .52), k = k2 * k2 * (3 - 2 * k2), bounce = k2 >= 1 ? exp(-(T - .72) * 9) * sin((T - .72) * 22) * .03 : 0, bones = a.bones, down = sd > 0;
    pel.set(0, lerp(lerp(h, .52, k1), down ? .15 : .13, k) + abs(bounce), 0).addScaledVector(hipF, lerp(0, down ? -.32 : .3, k));
    ypr(q1, a.hipYaw + .25 * sd, down ? 1.42 : -1.45, .12 * sd); qPel.slerp(q1, k); ypr(q1, a.hipYaw + .1, down ? 1.18 : -1.5, .16); ypr(q2, a.hipYaw, -.35, .1); qChe.slerp(q2, k1 * (1 - k)).slerp(q1, k);
    spi.set(0, DIM.spine, 0).applyQuaternion(qPel).add(pel); qSpi.copy(qPel).slerp(qChe, .5); che.set(0, DIM.chest - DIM.spine, 0).applyQuaternion(qSpi).add(spi); neck.set(0, DIM.neck, 0).applyQuaternion(qChe).add(che);
    ypr(q1, a.hipYaw + .5, down ? .95 : -1.2, .25); ypr(qHead, a.p.yaw, lerp(0, -.6, k1), .1); qHead.slerp(q1, k);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, A = ankle[i], bent = i ? .62 : .8;
      t1.set(0, .1, 0).addScaledVector(hipR, s * (i ? .26 : .15)).addScaledVector(hipF, (down ? 1 : -1) * bent + (down ? -.32 : .3)); t2.set(0, DIM.ankle, 0).addScaledVector(hipR, s * .14).addScaledVector(hipF, i ? -.2 : .1); A.copy(t2).lerp(t1, k); if (!down) A.y += k * .03;
      hip.set(s * DIM.hipX, -.04, 0).applyQuaternion(qPel).add(pel); pole.copy(hipF).addScaledVector(hipR, s * lerp(.2, .8, k)); pole.y += k * (down ? (i ? 1.2 : .3) : -.2);
      solve(hip, A, DIM.thigh, DIM.shin, pole, mid); t2.copy(perp).negate(); aimBone(bones[B.thighL + i], hip, mid, t2); aimBone(bones[B.shinL + i], mid, A, t2); bones[B.footL + i].position.copy(A); ypr(bones[B.footL + i].quaternion, a.hipYaw - s * lerp(.1, .5, k), lerp(-.3, down ? 1.0 : -1.35, k), 0);
      // arms fall loose
      sh.set(s * DIM.shX, DIM.shY, 0).applyQuaternion(qChe).add(che); wrist.copy(sh).addScaledVector(hipR, s * lerp(.1, i ? .4 : .3, k)).addScaledVector(hipF, lerp(.12, (down ? -1 : 1) * (i ? .1 : .32), k)); wrist.y = lerp(sh.y - .42, .06, k);
      pole.copy(hipR).multiplyScalar(s).addScaledVector(hipF, -.3); pole.y -= .2; solve(sh, wrist, DIM.upper, DIM.fore, pole, mid); t2.copy(perp); aimBone(bones[B.armL + i], sh, mid, t2); aimBone(bones[B.foreL + i], mid, wrist, t2);
      const hand = bones[B.handL + i], w = i ? DIM.wristR : DIM.wristL; hand.quaternion.copy(bones[B.foreL + i].quaternion).multiply(dq.setFromAxisAngle(X, PI / 2)); hand.position.set(...w).applyQuaternion(hand.quaternion).negate().add(wrist);
    }
    set(bones[B.pelvis], pel, qPel); set(bones[B.spine], spi, qSpi); set(bones[B.chest], che, qChe); set(bones[B.head], neck, qHead);
    // the gun leaves the hands and settles on its side
    const floor = .045; a.dropV -= 14 * dt; a.drop.y = max(floor, a.drop.y + a.dropV * dt); a.drop.addScaledVector(hipR, dt * .6 * (a.drop.y > floor ? 1 : 0)); const f = clamp(T / .45); ypr(q1, a.p.yaw + .7, 0, 1.52); q2.copy(a.dropQ).slerp(q1, smooth(f)); a.gunBone.position.copy(a.drop); a.gunBone.quaternion.copy(q2);
  }

  const S = {
    actors,
    get(p) { return all.get(p); },
    addActor(o) { o.actor ??= true; o.st ??= {}; actors.push(o); return o; },
    removeActor(o) { const i = actors.indexOf(o); if (i >= 0) actors.splice(i, 1); },
    muzzle(p, out) {
      const a = all.get(p); if (!a || !a.root.visible) return p.eye ? p.eye(out) : out.copy(p.pos).setY(p.pos.y + 1.4);
      return out.copy(gun(a.held || 'kestrel').muzzle).applyQuaternion(a.gunBone.quaternion).add(a.gunBone.position).add(a.root.position);
    },
    fire(p, end, weapon = p.weapon, hush = false) {
      p.shotAt = G.time.now; const from = S.muzzle(p, t4), W = G.cfg.WEAPONS[weapon] ?? {}, d = t5.copy(end).sub(from); if (d.lengthSq() < 1e-4) d.set(-sin(p.yaw), 0, -cos(p.yaw)); d.normalize();
      G.fx.muzzle?.(from, d, hush ? 'quiet' : weapon); if (!W.projectile) G.fx.tracer?.(from, end, weapon === 'longbow' ? 'heavy' : 'player');
      if (W.ammo && !W.projectile) { t1.set(d.z * -1, 0, d.x).multiplyScalar(2.2); t1.y = 1.8; G.fx.shell?.(t2.copy(from).addScaledVector(d, -.5), t1, weapon); }
      G.audio.play?.(hush ? 'supp' : weapon, { pos: from, vol: .9 });
    },
    reset() { for (const a of [...all.values()]) kill(a); },
    update(dt) {
      clock += dt; const L = G.players?.list ?? [];
      for (const a of all.values()) if (a.p.actor ? !actors.includes(a.p) : !L.includes(a.p)) kill(a); else if (a.color !== a.p.color) { a.color = a.p.color; a.held = ''; }
      crowd?.begin(); for (let i = 0; i < L.length + actors.length; i++) { const p = i < L.length ? L[i] : actors[i - L.length]; if (p.local) continue; const a = all.get(p) ?? make(p); if (animate(a, dt)) { tag(a); if (crowd) wearBody(a); } } crowd?.end(0);
    },
  };
  return S;
}
