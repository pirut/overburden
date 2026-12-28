// Moves the militia. pose() turns a handful of numbers on a soldier (position, velocity, facing, aim, stance and the
// current action with its progress) into a matrix per body part, the same way on the host and on every client.
//
//  - Feet are locked to the world: a planted foot does not move until its next step, at any speed or direction.
//  - Both hands hold the gun by IK and the spine twists between hips and aim.
//  - A hit lands where the round did: head snaps, shoulder swings round, leg buckles. The fall starts from the same spot.
//  - Ragdoll: 13 points on sticks. It starts from the exact pose with its velocity, falls, settles and is then frozen,
//    so bodies never jitter. A knockdown uses the same ragdoll and blends back to standing.
//
// All maths is done at the soldier's own scale with the origin at his feet, then moved into the world at the end.
import { S, DIM, HOLD, SCALE } from './soldiermodels.js';
import { mat4, knee, K, ACTS } from './enemymodels.js';

const { sin, cos, abs, min, max, PI, hypot, exp, sqrt } = Math, TAU = PI * 2, { F, child, px, py, pz } = mat4;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, smooth = t => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }, wrap = a => Math.atan2(sin(a), cos(a)), ramp = (x, a, b) => smooth((x - a) / (b - a));
const N = S.extra + 1, O = Object.fromEntries(Object.entries(S).map(([k, i]) => [k, i * 16]));
const A = ACTS;

// Gun held relative to the point between the shoulders, in the aim frame: x y z pitch yaw roll
const HOLDS = { ready: [.115, -.16, -.27, -.10, .06, 0], ads: [.085, .012, -.27, 0, 0, 0], low: [.12, -.26, -.24, -.50, .42, .1], sprint: [.08, -.25, -.23, .30, 1.0, .35], reload: [.1, -.13, -.25, .34, .18, -.42], sling: [.02, -.22, -.17, -.62, 1.35, .25], lmg: [.16, -.27, -.2, 0, .02, 0] };
const g6 = new Float64Array(6), hold = (p, w) => { for (let i = 0; i < 6; i++) g6[i] += (p[i] - g6[i]) * w; };
let D = DIM; // the joint distances of whoever is being posed: a skinned body may bring its own
const W = new Float64Array(16 * 8), PEL = 0, SPI = 16, CHE = 32, HED = 48, AIM = 64, GUN = 80, TMP = 96;
const v = { x: 0, y: 0, z: 0 }; const put = (P, o, m, f) => { for (let i = 0; i < 12; i++) P[o + i] = m[f + i]; }, zero = (P, o) => { for (let i = 0; i < 12; i++) P[o + i] = 0; };

// Both halves of a limb turn about ONE hinge axis: across the bend. So a sleeve or trouser leg never twists between them.
// s = +1 for arms (elbows fold back), -1 for legs (knees fold forward). (qx,qy,qz) is the front the axis falls back to when
// the limb is straight, kept on the same side as the last hinge in mem[i..i+2].
function limb(P, oU, oL, ax, ay, az, jx, jy, jz, bx, by, bz, s, qx, qy, qz, mem, i) {
  let ux = ax - jx, uy = ay - jy, uz = az - jz, l = 1 / (sqrt(ux * ux + uy * uy + uz * uz) || 1); ux *= l; uy *= l; uz *= l; let wx = jx - bx, wy = jy - by, wz = jz - bz; l = 1 / (sqrt(wx * wx + wy * wy + wz * wz) || 1); wx *= l; wy *= l; wz *= l;
  let x = (uy * wz - uz * wy) * s, y = (uz * wx - ux * wz) * s, z = (ux * wy - uy * wx) * s, n = sqrt(x * x + y * y + z * z);
  if (n < .05) { x = qy * uz - qz * uy; y = qz * ux - qx * uz; z = qx * uy - qy * ux; n = sqrt(x * x + y * y + z * z); if (n < 1e-4) { x = 1; y = z = 0; n = 1; } if (x * mem[i] + y * mem[i + 1] + z * mem[i + 2] < 0) { x = -x; y = -y; z = -z; } }
  x /= n; y /= n; z /= n; mem[i] = x; mem[i + 1] = y; mem[i + 2] = z; bone(P, oU, ax, ay, az, x, y, z, ux, uy, uz); bone(P, oL, jx, jy, jz, x, y, z, wx, wy, wz);
}
function bone(P, o, px, py, pz, x, y, z, ux, uy, uz) { // y axis u, x axis as close to (x,y,z) as it gets, z = x cross y
  const d = x * ux + y * uy + z * uz; x -= ux * d; y -= uy * d; z -= uz * d; const l = 1 / (sqrt(x * x + y * y + z * z) || 1); x *= l; y *= l; z *= l;
  P[o] = x; P[o + 1] = ux; P[o + 2] = y * uz - z * uy; P[o + 3] = px; P[o + 4] = y; P[o + 5] = uy; P[o + 6] = z * ux - x * uz; P[o + 7] = py; P[o + 8] = z; P[o + 9] = uz; P[o + 10] = x * uy - y * ux; P[o + 11] = pz;
}

export function createRig(G, { height = () => 0, step } = {}) {
  // ---- a soldier's private animation state (hinge: last hinge axis of arm L R, leg L R) ---------------------------------------------------------------------------
  function newRig(e, k) {
    const h = (e.look * 97) % 1; e.k = k; e.P = new Float32Array(k.stride); e.size = SCALE[e.type] * (.965 + h * .07) * (e.elite ? 1.03 : 1) * (e.tall ?? 1); e.feet = new Float64Array(16); e.HP = new Float32Array(24); e.held = [0, 0]; e.hinge = new Float32Array(12); e.mz = new Float32Array(3);
    e.a = { hip: e.yaw, turning: 0, phase: h, mv: 0, cr: 0, sl: 0, spr: 0, am: 0, rx: 0, act: 0, air: 0, lean: 0, fwd: 0, roll: 0, kick: 0, kneel: 0, seed: h * 10, flP: 0, vP: 0, flR: 0, vR: 0, flY: 0, vY: 0, nod: 0, vN: 0, dip: 0, hit: { x: 0, y: 0, z: 0, at: -9, near: 9, gun: '' }, last: 0, from: null, g: null, h: new Float64Array(6), hOn: [0, 0], lw: 0, rw: 0 };
    for (let i = 0; i < N; i++) e.P[i * 16 + 13] = 1; plant(e);
  }
  function plant(e) { const f = e.feet, c = cos(e.yaw), s = sin(e.yaw); for (let i = 0; i < 2; i++) { const o = i * 8, hx = (i ? .13 : -.13) * e.size, hz = (i ? .13 : -.12) * e.size; f[o] = e.pos.x + c * hx + s * hz; f[o + 2] = e.pos.z - s * hx + c * hz; f[o + 1] = height(f[o], f[o + 2]); f[o + 6] = 0; f[o + 7] = 0; } }

  // Arm from the chest in W to a wrist point. If frame >= 0 the hand takes that frame's rotation (it is holding something).
  let held = null, hinge = null;
  function arm(P, i, x, y, z, frame, m = W) {
    held[i] = frame >= 0 ? 1 : 0;
    const s = i ? 1 : -1, hx = px(W, CHE, s * D.shX, D.shY, 0), hy = py(W, CHE, s * D.shX, D.shY, 0), hz = pz(W, CHE, s * D.shX, D.shY, 0), lx = s * (i ? .62 : .5), qx = W[CHE] * lx - W[CHE + 1] * .8 + W[CHE + 2] * .3, qy = W[CHE + 4] * lx - W[CHE + 5] * .8 + W[CHE + 6] * .3, qz = W[CHE + 8] * lx - W[CHE + 9] * .8 + W[CHE + 10] * .3;
    { const dx = x - hx, dy = y - hy, dz = z - hz, l = hypot(dx, dy, dz) || 1e-3; if (l < .24) { const k = .24 / l; x = hx + dx * k; y = hy + dy * k; z = hz + dz * k; } } // an elbow never folds flat
    knee(hx, hy, hz, x, y, z, D.upper, D.fore, qx, qy, qz); const a = i ? O.armR : O.armL, f = i ? O.foreR : O.foreL, h = i ? O.handR : O.handL, w = i ? D.wristR : D.wristL; const ex = K.ex, ey = K.ey, ez = K.ez;
    limb(P, a, f, hx, hy, hz, K.x, K.y, K.z, ex, ey, ez, 1, -qx, -qy, -qz, hinge, i * 3);
    if (frame >= 0) { for (let q = 0; q < 12; q++) P[h + q] = m[frame + q]; } else { // relaxed hand continues the forearm
      for (let r = 0; r < 12; r += 4) { P[h + r] = P[f + r]; P[h + r + 1] = P[f + r + 2]; P[h + r + 2] = -P[f + r + 1]; }
    }
    P[h + 3] = ex - (P[h] * w[0] + P[h + 1] * w[1] + P[h + 2] * w[2]); P[h + 7] = ey - (P[h + 4] * w[0] + P[h + 5] * w[1] + P[h + 6] * w[2]); P[h + 11] = ez - (P[h + 8] * w[0] + P[h + 9] * w[1] + P[h + 10] * w[2]);
  }
  const wristOf = (i, m, f, x, y, z) => { const w = i ? D.wristR : D.wristL; v.x = px(m, f, x + w[0], y + w[1], z + w[2]); v.y = py(m, f, x + w[0], y + w[1], z + w[2]); v.z = pz(m, f, x + w[0], y + w[1], z + w[2]); };

  // Tools ride flat against whatever he has on his back: the saw blade down and slanted, the mortar tube across.
  const strap = (e, m, o, chest) => { const z = e.back ?? .16; e.type === 'sapper' ? child(m, o, chest, -.1, .2, z + .09, -PI / 2, -1.15, 0) : child(m, o, chest, .02, .06, z + .07, 0, 0, .62); };

  // ---- being hit ------------------------------------------------------------------------------------------------------
  // enemies.js gives every hit a push along the bullet; this adds what depends on where it landed. x y z are kept relative to his feet.
  const CALIBRE = { sidekick: .85, wasp: .8, kestrel: .95, hailstorm: 1.15, longbow: 1.3, brute: 1, melee: 1.05 };
  G.bus?.on?.('enemy:hit', ({ enemy: e, point: p, by, weapon, amount = 10, weak, killed, explosive }) => {
    const a = e?.a; if (!a?.hit || !e.soldier || !p || explosive) return; const H = a.hit, sz = e.size || 1, from = by !== undefined ? G.players?.byId?.(by)?.pos : null; H.x = p.x - e.pos.x; H.y = p.y - e.pos.y; H.z = p.z - e.pos.z; H.at = G.time.now; H.gun = weapon; H.near = from ? hypot(p.x - from.x, p.z - from.z) : 9; if (killed || !from) return;
    let dx = e.pos.x - from.x, dz = e.pos.z - from.z; const l = hypot(dx, dz) || 1, h = H.y / sz, k = clamp(amount / 45, .3, 1.5) / (e.type === 'heavy' ? 1.5 : 1); dx /= l; dz /= l; const c = cos(e.yaw), s = sin(e.yaw), side = H.x * c - H.z * s, back = -(dx * s + dz * c);
    a.vY += clamp(H.z * dx - H.x * dz, -.25, .25) * k * 38; // the side that was hit goes with the round
    if (weak || h > 1.5) { a.vN -= back * k * 9; a.vR += clamp(side * 10, -1, 1) * k * 1.5; } else if (h < .85) { a.dip = min(1, a.dip + k * .85); a.vP += back * k * 5; a.vR += (side > 0 ? 1 : -1) * k * 2.6; } else a.vN += back * k * 4;
  });

  // ---- the animator ---------------------------------------------------------------------------------------------------
  function pose(e, dt) {
    D = e.dim ?? DIM; held = e.held; hinge = e.hinge; const a = e.a, P = e.P, t = G.time.now, sz = e.size, st = e.st, u = e.stK, vx = e.vel.x / sz, vz = e.vel.z / sz, sp = hypot(vx, vz), d = q => 1 - exp(-q * dt), f = e.feet, H = HOLD[e.type], heavy = e.type === 'heavy';
    const free = st === A.PLANT || st === A.MORTAR || st === A.DEPLOY || st === A.TALK || st === A.SQUAT || st === 20, air = st === A.VAULT ? 1 : 0, busy = st !== A.MOVE && st !== A.SLIDE, mount = st === A.MOUNT;
    // blended inputs
    a.mv += (clamp(sp / 1.2) - a.mv) * d(11); a.spr += ((e.sprint && sp > 3.4 && !busy ? 1 : 0) - a.spr) * d(8); a.sl += ((st === A.SLIDE ? 1 : 0) - a.sl) * d(st === A.SLIDE ? 15 : 8); a.air += (air - a.air) * d(14);
    a.am += ((e.aim > .5 || mount ? 1 : 0) - a.am) * d(9); a.rx += ((e.calm ? 1 : 0) - a.rx) * d(4); a.act += ((busy ? 1 : 0) - a.act) * d(9); a.kneel += ((free && st !== A.TALK && st !== 20 ? 1 : 0) - a.kneel) * d(7);
    a.cr += (max(e.crouch, a.kneel, st === A.STAGGER ? .3 : 0) - a.cr) * d(9); a.lean += ((busy ? 0 : e.lean) - a.lean) * d(7); a.kick = e.rec; e.rec *= exp(-dt * 17); e.flash *= exp(-dt * 14); if (e.flash < .01) e.flash = 0;
    if (a.vP || a.vR || a.vY || a.flP || a.flR || a.flY) { const s1 = min(dt, .04); a.vP += (-a.flP * 210 - a.vP * 17) * s1; a.flP = clamp(a.flP + a.vP * s1, -.75, .75); a.vR += (-a.flR * 210 - a.vR * 17) * s1; a.flR = clamp(a.flR + a.vR * s1, -.75, .75); a.vY += (-a.flY * 210 - a.vY * 17) * s1; a.flY = clamp(a.flY + a.vY * s1, -.75, .75); if (abs(a.flP) + abs(a.flR) + abs(a.flY) + (abs(a.vP) + abs(a.vR) + abs(a.vY)) * .02 < .002) a.vP = a.vR = a.vY = a.flP = a.flR = a.flY = 0; }
    if (a.vN || a.nod) { const s1 = min(dt, .04); a.vN += (-a.nod * 260 - a.vN * 19) * s1; a.nod = clamp(a.nod + a.vN * s1, -.6, .6); if (abs(a.nod) + abs(a.vN) * .02 < .002) a.nod = a.vN = 0; } if (a.dip) { a.dip *= exp(-dt * 5.5); if (a.dip < .01) a.dip = 0; }
    const look = e.yaw + clamp(wrap(e.aimY - e.yaw), -1.25, 1.25) * a.am, fx = -sin(look), fz = -cos(look), rx = cos(look), rz = -sin(look), vf = vx * fx + vz * fz, vr = vx * rx + vz * rz, pitch = clamp(e.aimP, -1.1, 1.1) * a.am;

    // hips turn part way toward the run direction and trail behind the aim when standing
    const al = Math.atan2(vr, vf), back = abs(al) > 1.85, rel = back ? wrap(al - PI) : al; let ht = look - clamp(rel * (a.spr > .5 ? .92 : .62), -1.05, 1.05);
    if (sp < .35) { const q = wrap(look - a.hip); if (abs(q) > .8) a.turning = 1; else if (abs(q) < .08) a.turning = 0; ht = a.turning ? look : a.hip; } else a.turning = 0;
    a.hip += wrap(ht - a.hip) * d(sp < .35 ? 6 : 10); { const q = wrap(look - a.hip); if (abs(q) > 1.3) a.hip = look - Math.sign(q) * 1.3; } if (mount) a.hip = look;
    const Fx = -sin(a.hip), Fz = -cos(a.hip), Rx = cos(a.hip), Rz = -sin(a.hip);

    // gait clock: a foot is down for `duty` of the cycle
    const go = a.mv > .25 && !air && !mount && a.sl < .5, stride = lerp(lerp(lerp(1.05, 2.4, clamp((sp - .8) / 3.6)), 3.3, a.spr), 1.3, a.cr), duty = lerp(lerp(.58, .42, clamp((sp - 1.6) / 3)), .32, a.spr) + a.cr * .08, E = min(1.0, stride * duty), rate = sp / stride; if (go) a.phase = (a.phase + dt * rate) % 1; const ph = a.phase * TAU;
    const inv = 1 / (sp || 1), dx = vx * inv, dz = vz * inv; let low = 0;
    for (let i = 0; i < 2; i++) { // world-locked feet
      const s = i ? 1 : -1, o = i * 8;
      if (go) {
        const q = (a.phase + i * .5) % 1, ls = s * .085 * sz;
        if (q > duty) { if (f[o + 6] !== 1) { f[o + 6] = 1; f[o + 3] = f[o]; f[o + 4] = f[o + 1]; f[o + 5] = f[o + 2]; f[o + 7] = q; } const k = smooth((q - f[o + 7]) / max(.05, 1 - f[o + 7])), left = (1 - q) / max(.1, rate), lx = e.pos.x + e.vel.x * left + (Rx * ls + dx * E * .46 * sz), lz = e.pos.z + e.vel.z * left + (Rz * ls + dz * E * .46 * sz), ly = height(lx, lz); f[o] = lerp(f[o + 3], lx, k); f[o + 2] = lerp(f[o + 5], lz, k); f[o + 1] = lerp(f[o + 4], ly, k); }
        else { if (f[o + 6] === 1) { f[o + 6] = 0; f[o + 1] = height(f[o], f[o + 2]); if (e.vis) step?.(e, f[o], f[o + 1], f[o + 2], a.spr); } f[o + 6] = 0; const w = lerp(E * .46, -E * .54, q / duty) * sz, ix = e.pos.x + Rx * ls + dx * w, iz = e.pos.z + Rz * ls + dz * w, ex = ix - f[o], ez = iz - f[o + 2], l = hypot(ex, ez), tol = .3 * sz; if (l > 1.6) { f[o] = ix; f[o + 2] = iz; } else if (l > tol) { const k = (l - tol) / l; f[o] += ex * k; f[o + 2] += ez * k; } }
      } else if (!mount) { // standing: step onto a stance spot, one foot at a time
        const wide = lerp(.135, .16, a.cr), dep = i ? .13 + a.cr * .14 : -.13 - a.cr * .16, hx = e.pos.x + (Rx * s * wide - Fx * dep) * sz, hz = e.pos.z + (Rz * s * wide - Fz * dep) * sz, oo = 8 - o, l = hypot(hx - f[o], hz - f[o + 2]);
        if (f[o + 6] === 1) { f[o + 6] = 2; f[o + 3] = f[o]; f[o + 4] = f[o + 1]; f[o + 5] = f[o + 2]; f[o + 7] = .25; } if (f[o + 6] === 0 && l > .11 * sz && f[oo + 6] !== 2) { f[o + 6] = 2; f[o + 3] = f[o]; f[o + 4] = f[o + 1]; f[o + 5] = f[o + 2]; f[o + 7] = 0; }
        if (f[o + 6] === 2) { f[o + 7] = min(1, f[o + 7] + dt / .3); const k = smooth(f[o + 7]), hy = height(hx, hz); f[o] = lerp(f[o + 3], hx, k); f[o + 2] = lerp(f[o + 5], hz, k); f[o + 1] = lerp(f[o + 4], hy, k); if (f[o + 7] >= 1) f[o + 6] = 0; } if (l > 2) plant(e);
      } else { f[o] = e.pos.x + (Rx * s * .17 - Fx * (i ? .16 : -.08)) * sz; f[o + 2] = e.pos.z + (Rz * s * .17 - Fz * (i ? .16 : -.08)) * sz; f[o + 1] = e.pos.y; f[o + 6] = 0; }
      low = min(low, (f[o + 1] - e.pos.y) / sz);
    }

    // pelvis
    const grd = 1 - max(a.air, a.sl), bob = -cos((a.phase - duty / 2) * TAU * 2) * lerp(lerp(.022, .045, a.spr), .012, a.cr) * a.mv * grd, br = sin(t * (1.5 + a.am * .5) + a.seed), idle = 1 - a.mv;
    let h = lerp(.955 - a.mv * .05 - a.spr * .02, heavy ? .62 : .50, a.cr); h = lerp(h, .27, a.sl); h = lerp(h, .86, a.air * (1 - a.sl)); h += bob + br * .003 + clamp(low, -.4, 0) * .8 * grd; if (st === A.SQUAT) h -= .08 * a.act; if (a.dip) h -= a.dip * .15 * (1 - a.cr * .6) * grd;
    const lt = clamp(vf * .024, -.09, .13) + a.spr * .2 + a.cr * (.22 + a.kneel * .16) - a.sl * .62 + a.air * .5; a.fwd += (lt - a.fwd) * d(9); a.roll += (clamp(vr * .018, -.1, .1) - a.roll) * d(8);
    const tw = sin(ph) * lerp(.1, .22, a.spr) * a.mv * grd, sway = idle * grd, wx = sin(t * .47 + a.seed * 3) * .018 * sway, ls = a.lean * .17 + wx, hipY = a.hip + tw, stg = st === A.STAGGER ? sin(min(1, u * 1.6) * PI) : 0;
    F(W, PEL, Rx * (sin(ph + .6) * .02 * a.mv + ls) - Fx * (a.cr * .09 + stg * .06), h - abs(a.lean) * .04, Rz * (sin(ph + .6) * .02 * a.mv + ls) - Fz * (a.cr * .09 + stg * .06), hipY, -a.fwd * .72 + a.flP * .35 + stg * .1, -a.roll - a.lean * .1 + sin(ph) * .04 * a.mv + a.flR * .35 - wx * 1.6);

    // chest follows the aim, spine in between
    const thr = st === A.THROW ? u : -1, wind = thr >= 0 ? ramp(thr, .1, .42) * (1 - ramp(thr, .46, .6)) : 0, follow = thr >= 0 ? ramp(thr, .46, .6) * (1 - ramp(thr, .7, 1)) : 0, reach = free && st !== A.TALK && st !== A.SQUAT && st !== 20 ? 1 : 0;
    const blade = lerp(lerp(.32, .1, a.spr), heavy ? .05 : .3, a.cr) * (mount || free ? 0 : 1), cy = look - blade + wrap(a.hip - look) * lerp(.18, .55, a.spr) - tw * lerp(.4, 1.0, a.spr) - wind * .75 + follow * .55 + a.flY, cp = pitch * .5 - lerp(a.fwd, .12, a.sl) * lerp(.8, 1.05, a.spr) - a.am * .05 * (1 - a.cr) + br * .012 + a.flP + wind * .22 - follow * .4 - reach * .3 + stg * .2 + a.kick * .05, cr = -a.roll * .4 - a.lean * .34 + a.flR + sway * sin(t * .47 + a.seed * 3) * .02;
    child(W, SPI, PEL, 0, D.spine, 0, wrap(cy - hipY) * .45, (cp - (-a.fwd * .72)) * .45, (cr + a.roll) * .45); F(W, CHE, px(W, SPI, 0, D.chest - D.spine, 0), py(W, SPI, 0, D.chest - D.spine, 0), pz(W, SPI, 0, D.chest - D.spine, 0), cy, cp, cr);
    // head: looks where he aims, scans when calm, drops when hit
    const scan = a.rx * (1 - a.am) * (sin(t * .31 + a.seed) * .55 + sin(t * .83 + a.seed * 2) * .2), nx = px(W, CHE, 0, D.neck, 0), ny = py(W, CHE, 0, D.neck, 0), nz = pz(W, CHE, 0, D.neck, 0);
    F(W, HED, nx + fx * (.012 + a.am * .03), ny - a.am * .022, nz + fz * (.012 + a.am * .03), look + scan - a.am * .05 + a.flY * .5, pitch * .85 - .03 - a.spr * .05 + a.flP * .8 + a.nod - stg * .25 - reach * .45 - (st === A.SQUAT ? .3 : 0), -a.am * .16 * (heavy || mount ? 0 : 1) - a.lean * .12 + a.flR * .7);
    put(P, O.pelvis, W, PEL); put(P, O.spine, W, SPI); put(P, O.chest, W, CHE); put(P, O.head, W, HED);

    // legs
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, o = i * 8; let ax = (f[o] - e.pos.x) / sz, az = (f[o + 2] - e.pos.z) / sz, ay = (f[o + 1] - e.pos.y) / sz + D.ankle, tilt = 0, toe = -s * lerp(.2, .06, a.mv) * (i ? 1.4 : .6);
      if (go) { const q = (a.phase + i * .5) % 1; if (q > duty) { const w = (q - duty) / (1 - duty); ay += sin(PI * Math.pow(w, .75)) * lerp(lerp(.1, .28, clamp((sp - 1.6) / 4)), .44, a.spr) * lerp(1, .4, a.cr) * a.mv; tilt = lerp(-1.0, .3, smooth(w * 1.15)) * (back ? .4 : 1); } else { const w = q / duty; tilt = w < .2 ? lerp(.28, 0, w / .2) * lerp(1, .3, a.spr) : -smooth((w - .5) / .5) * .8; } tilt *= a.mv; } else if (f[o + 6] === 2) ay += sin(f[o + 7] * PI) * .07; else tilt = i ? -a.cr * .85 : 0;
      { const pv = tilt < 0 ? -.15 : .06, q = -(pv - (cos(tilt) * pv + sin(tilt) * D.ankle)) * .9; ax += Fx * q; az += Fz * q; ay += -D.ankle + cos(tilt) * D.ankle - sin(tilt) * pv; } // roll over heel or toe
      if (a.air > .01) { const tx = W[PEL + 3] + Rx * (s * .1 + .22) + Fx * (i ? -.12 : .2), tz = W[PEL + 11] + Rz * (s * .1 + .22) + Fz * (i ? -.12 : .2), ty = h - .42 - (i ? .12 : 0); ax = lerp(ax, tx, a.air); ay = lerp(ay, ty, a.air); az = lerp(az, tz, a.air); tilt = lerp(tilt, -.4, a.air); }
      if (a.sl > .01) { ax = lerp(ax, dx * (i ? .16 : .74) + Rx * (i ? .2 : -.05), a.sl); az = lerp(az, dz * (i ? .16 : .74) + Rz * (i ? .2 : -.05), a.sl); ay = lerp(ay, i ? .13 : .11, a.sl); tilt = lerp(tilt, i ? -.5 : .65, a.sl); toe = lerp(toe, i ? -.7 : 0, a.sl); }
      const hx = px(W, PEL, s * D.hipX, -.04, 0), hy = py(W, PEL, s * D.hipX, -.04, 0), hz = pz(W, PEL, s * D.hipX, -.04, 0), out = s * lerp(.1, .5, max(a.cr * (1 - a.mv * .6), i ? a.sl : 0)), qx = Fx + Rx * out, qz = Fz + Rz * out, qy = a.sl > .5 ? .8 : .02;
      knee(hx, hy, hz, ax, ay, az, D.thigh, D.shin, qx, qy, qz); limb(P, i ? O.thighR : O.thighL, i ? O.shinR : O.shinL, hx, hy, hz, K.x, K.y, K.z, K.ex, K.ey, K.ez, -1, qx, qy, qz, hinge, 6 + i * 3); F(P, i ? O.footR : O.footL, K.ex, K.ey, K.ez, a.hip + toe, tilt, 0);
    }

    // the gun: pick a hold, then carry it in the aim frame
    const rl = st === A.RELOAD ? min(1, min(u * 7, (1 - u) * 7)) : 0, sl2 = free || st === A.THROW || st === A.SAW || st === A.SIGNAL && u > .1 ? a.act : 0, main = HOLDS.ready; for (let i = 0; i < 6; i++) g6[i] = main[i];
    hold(HOLDS.low, max(a.rx, .55 * (1 - a.am)) * (1 - a.spr)); hold(heavy && a.cr < .5 ? HOLDS.lmg : HOLDS.ads, a.am * (st === A.MOVE || st === A.SLIDE ? 1 : 0)); hold(HOLDS.sprint, a.spr); hold(HOLDS.reload, rl * .9); if (stg) hold(HOLDS.low, stg); hold(HOLDS.sling, st === A.SIGNAL ? sl2 * .4 : sl2);
    g6[2] = min(g6[2], lerp(-.02 - H.butt * lerp(.92, .7, a.spr), g6[2], sl2)); // keep the stock out of the chest
    if (!a.g) a.g = Float64Array.from(g6); else { const w = d(17); for (let i = 0; i < 6; i++) g6[i] = a.g[i] += (g6[i] - a.g[i]) * w; }
    const sw = sin(ph) * a.mv * grd; g6[0] += sw * lerp(.008, .05, a.spr); g6[1] += -cos(ph * 2) * .011 * a.mv + br * .004; g6[4] += sw * lerp(.015, .18, a.spr); g6[2] += a.kick * .05; g6[3] += a.kick * .05 + a.flP * .3;
    const sx = px(W, CHE, 0, D.shY, 0), sy = py(W, CHE, 0, D.shY, 0), szz = pz(W, CHE, 0, D.shY, 0); F(W, AIM, sx, sy, szz, lerp(look, cy, sl2), lerp(pitch, cp, sl2), -a.lean * .12 * (1 - sl2)); child(W, GUN, AIM, g6[0], g6[1], g6[2], g6[4], g6[3], g6[5]);
    if (mount) { const gy = lerp(1.12, 1.12, 1); F(W, GUN, fx * .42 + rx * .0, gy, fz * .42, look, pitch, 0); }
    put(P, O.gun, W, GUN); if (mount) zero(P, O.gun);

    // right hand: grip, or whatever the action wants
    let rhX = 0, rhY = 0, rhZ = 0, rf = 0, lhX = 0, lhY = 0, lhZ = 0, lf = 0; const ease = d(26), pt = (r, x, y, z, w) => { // point in the look frame at the feet, eased so hands travel instead of jumping
      const c = a.h, j = r * 3; if (a.hOn[r]) { x = c[j] += (x - c[j]) * ease; y = c[j + 1] += (y - c[j + 1]) * ease; z = c[j + 2] += (z - c[j + 2]) * ease; } else { c[j] = x; c[j + 1] = y; c[j + 2] = z; }
      const q = x * rx + z * fx, k = x * rz + z * fz; if (r) { rhX = q; rhY = y; rhZ = k; rf = w; } else { lhX = q; lhY = y; lhZ = k; lf = w; } };
    if (thr >= 0) { const k1 = ramp(thr, .02, .18), k2 = ramp(thr, .2, .42), k3 = ramp(thr, .46, .58), k4 = ramp(thr, .64, .95), q = (x0, x1, x2, x3) => lerp(lerp(lerp(x0, x1, k2), x2, k3), x3, k3 * ramp(thr, .56, .7)), H0 = h - .955; pt(1, q(.12, .38, .16, -.12), q(1.12, 1.72, 1.86, 1.08) + H0, q(.24, -.32, .42, .46), k1 * (1 - k4)); pt(0, lerp(-.1, -.2, k2), 1.38 + H0, .5, k1 * (1 - k4) * (1 - k3 * .7)); }
    if (st === A.SIGNAL) pt(0, -.18, lerp(1.45, 1.62, sin(u * PI)) + h - .955, .5, min(1, min(u * 6, (1 - u) * 6)));
    if (st === A.TALK) { pt(0, -.2 + sin(t * 1.3 + a.seed) * .05, 1.02 + max(0, sin(t * .9 + a.seed * 4)) * .28, .3, a.act); pt(1, .22, .98 + max(0, sin(t * .7 + a.seed)) * .1, .16, a.act); }
    if (st === 20) { const w = sin(ph) * a.mv, g = a.spr; pt(0, -.215, .72 + abs(w) * .05 + g * .3, .05 + w * lerp(.2, .3, g) + g * .12, a.act); pt(1, .215, .72 + abs(w) * .05 + g * .3, .05 - w * lerp(.2, .3, g) + g * .12, a.act); } // somebody who lives here: arms by the side, swinging as he walks
    if (st === A.SQUAT) { pt(0, -.12, .6 + br * .01, .46, a.act); pt(1, .12, .6 - br * .01, .46, a.act); }
    if (st === A.PLANT || st === A.DEPLOY) { const k = sin(t * 7 + a.seed) * .03; pt(0, -.12 + k, .34 - k * .5, .58, a.act); pt(1, .13 - k, .36 + k, .56, a.act); }
    if (st === A.MORTAR) { const k = ramp(u, .02, .22), g = ramp(u, .3, .4); pt(1, lerp(.3, .0, k), lerp(.4, 1.16, k) - g * .5, lerp(.2, .52, k) - g * .3, a.act); pt(0, -.2, lerp(.62, 1.02, ramp(u, .32, .46) * (1 - ramp(u, .7, .9))), lerp(.4, .04, ramp(u, .32, .46) * (1 - ramp(u, .7, .9))), a.act); }
    if (st === A.VAULT) pt(0, -.3, max(.35, .75 - (e.pos.y - e.groundY) / sz), .22, sin(min(1, u * 1.3) * PI));
    if (st === A.STAGGER) pt(0, -.42, 1.0, .1 - stg * .2, stg * .9);
    const w14 = d(15), last = (r, j) => { const x = a.h[j], z = a.h[j + 2]; if (r) { rhX = x * rx + z * fx; rhY = a.h[j + 1]; rhZ = x * rz + z * fz; } else { lhX = x * rx + z * fx; lhY = a.h[j + 1]; lhZ = x * rz + z * fz; } }; // a hand on its way back leaves from where it was
    if (lf <= 0 && a.lw > .01) last(0, 0); if (rf <= 0 && a.rw > .01) last(1, 3); lf = a.lw += (lf - a.lw) * w14; rf = a.rw += (rf - a.rw) * w14; if (lf < .01) lf = a.lw = 0; if (rf < .01) rf = a.rw = 0; a.hOn[0] = lf > 0 ? 1 : 0; a.hOn[1] = rf > 0 ? 1 : 0;
    // left hand default: handguard, magazine work on a reload
    let bx, by, bz;
    if (st === A.SAW) { const w = sin(t * 71) * .006; F(W, TMP, fx * .30 + rx * .10, h + .16 + w + sin(t * 1.7) * .05, fz * .30 + rz * .10, look, -.12 + sin(t * 2.1) * .06, 0); put(P, O.extra, W, TMP); wristOf(1, W, TMP, 0, .02, .1); arm(P, 1, v.x, v.y, v.z, TMP); wristOf(0, W, TMP, .0, .2, -.17); arm(P, 0, v.x, v.y, v.z, TMP); }
    else {
      wristOf(1, W, GUN, 0, 0, 0); const gx = v.x, gy = v.y, gz = v.z; arm(P, 1, lerp(gx, rhX, rf), lerp(gy, rhY, rf), lerp(gz, rhZ, rf), rf > .5 ? -1 : GUN);
      {
        const fo = H.fore, w = min(1, rl * 1.2); wristOf(0, W, GUN, fo[0], fo[1], fo[2]); bx = v.x; by = v.y; bz = v.z; const R = (D.upper + D.fore) * .97, hx = px(W, CHE, -D.shX, D.shY, 0), hy = py(W, CHE, -D.shX, D.shY, 0), hz = pz(W, CHE, -D.shX, D.shY, 0); for (let i = 0; i < 6 && hypot(bx - hx, by - hy, bz - hz) > R; i++) { bx += W[GUN + 2] * .035; by += W[GUN + 6] * .035; bz += W[GUN + 10] * .035; }
        if (w > 0) { const M = H.mag; wristOf(0, W, GUN, M[0], M[1] - .03, M[2]); const mx = v.x, my = v.y, mz = v.z, qx = px(W, PEL, -.2, .02, -.12), qy = py(W, PEL, -.2, .02, -.12), qz = pz(W, PEL, -.2, .02, -.12); wristOf(0, W, GUN, -.02, .1, .02); const k1 = ramp(u, .05, .2), k2 = ramp(u, .24, .42), k3 = ramp(u, .46, .64), k4 = ramp(u, .68, .8), k5 = ramp(u, .86, .98), z = (b, m, p, c) => lerp(lerp(lerp(lerp(lerp(b, m, k1), p, k2), m, k3), c, k4), b, k5); bx = z(bx, mx, qx, v.x); by = z(by, my, qy, v.y); bz = z(bz, mz, qz, v.z); }
        arm(P, 0, lerp(bx, lhX, lf), lerp(by, lhY, lf), lerp(bz, lhZ, lf), lf > .5 ? -1 : GUN);
      }
      if (e.type === 'sapper' || (e.type === 'grenadier' && !e.tube)) { strap(e, W, TMP, CHE); put(P, O.extra, W, TMP); } else zero(P, O.extra);
    }
    // magazine rides in the gun, goes with the hand, disappears into the pouch
    if (mount || (rl > 0 && u > .34 && u < .5)) zero(P, O.mag); else if (rl > 0 && u > .2 && u < .64) { for (let i = 0; i < 12; i++) P[O.mag + i] = W[GUN + i]; P[O.mag + 3] = P[O.handL + 3]; P[O.mag + 7] = P[O.handL + 7] + .03; P[O.mag + 11] = P[O.handL + 11]; } else { child(W, TMP, GUN, H.mag[0], H.mag[1], H.mag[2]); put(P, O.mag, W, TMP); }

    // into the world
    const y0 = e.pos.y + e.rise; for (let i = 0; i < N; i++) { const o = i * 16; for (let r = 0; r < 12; r += 4) { P[o + r] *= sz; P[o + r + 1] *= sz; P[o + r + 2] *= sz; } P[o + 3] = P[o + 3] * sz + e.pos.x; P[o + 7] = P[o + 7] * sz + y0; P[o + 11] = P[o + 11] * sz + e.pos.z; P[o + 12] = e.flash; P[o + 13] = 1; P[o + 14] = 0; P[o + 15] = 0; }
    const g = mount ? null : O.gun, m = H.muzzle; if (g !== null) { e.mz[0] = px(P, g, m[0], m[1], m[2]); e.mz[1] = py(P, g, m[0], m[1], m[2]); e.mz[2] = pz(P, g, m[0], m[1], m[2]); } else { e.mz[0] = e.pos.x + fx * 1.55 * sz; e.mz[1] = y0 + 1.2 * sz + sin(pitch) * 1.1; e.mz[2] = e.pos.z + fz * 1.55 * sz; }
    if (st === A.GETUP && e.rag) fromRag(e, smooth(u)); hands(e, held[0], held[1]);
  }
  // Hand frames for a skinned body: origin at the wrist, fingers along -Y, thumb toward -Z, palm toward the body.
  // Right hand on a pistol grip: fingers forward and a little down, thumb up. Left hand under the handguard: palm up, fingers across.
  const GR = [1, 0, 0, 0, .342, -.94, 0, .94, .342], GL = [0, -.57, .82, 1, 0, 0, 0, .82, .57]; // rows, in gun space
  function hands(e, l, r) {
    const P = e.P, H = e.HP; for (let i = 0; i < 2; i++) { const f = i ? O.foreR : O.foreL, h = i ? O.handR : O.handL, o = i * 12, hold = i ? r : l, g = i ? GR : GL;
      for (let k = 0; k < 3; k++) { const q = o + k * 4, a = f + k * 4, b = h + k * 4; if (hold) for (let c = 0; c < 3; c++) H[q + c] = P[b] * g[c] + P[b + 1] * g[c + 3] + P[b + 2] * g[c + 6]; else { H[q] = P[a]; H[q + 1] = P[a + 1]; H[q + 2] = P[a + 2]; } H[q + 3] = P[a + 3] - P[a + 1] * D.fore; } }
  }

  // ---- ragdoll ---------------------------------------------------------------------------------------------------------
  // 0 hipL 1 hipR 2 shL 3 shR 4 head 5 elL 6 haL 7 elR 8 haR 9 knL 10 anL 11 knR 12 anR
  const RAD = [.12, .12, .13, .13, .13, .05, .05, .05, .05, .07, .07, .07, .07], MASS = [1, 1, 1, 1, 1.6, 2.4, 3, 2.4, 3, 1.6, 2, 1.6, 2];
  const STICK = [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2], [2, 4], [3, 4], [2, 5], [5, 6], [3, 7], [7, 8], [0, 9], [9, 10], [1, 11], [11, 12]], APART = [[4, 0, .5], [4, 1, .5], [2, 6, .24], [3, 8, .24], [0, 10, .36], [1, 12, .36], [9, 11, .13], [10, 12, .15], [6, 0, .2], [8, 1, .2], [4, 9, .45], [4, 11, .45]];
  function limp(e, kx = 0, ky = 0, kz = 0, twist = 0) { // start from the drawn pose; k = push in m/s at chest height
    D = e.dim ?? DIM; const P = e.P, sz = e.size, p = new Float64Array(39), q = new Float64Array(39), at = (i, o, x, y, z) => { p[i * 3] = px(P, o, x, y, z); p[i * 3 + 1] = py(P, o, x, y, z); p[i * 3 + 2] = pz(P, o, x, y, z); }, org = (i, o) => { p[i * 3] = P[o + 3]; p[i * 3 + 1] = P[o + 7]; p[i * 3 + 2] = P[o + 11]; };
    org(0, O.thighL); org(1, O.thighR); org(2, O.armL); org(3, O.armR); at(4, O.head, 0, .13, 0); org(5, O.foreL); at(6, O.foreL, 0, -D.fore, 0); org(7, O.foreR); at(8, O.foreR, 0, -D.fore, 0); org(9, O.shinL); org(10, O.footL); org(11, O.shinR); org(12, O.footR);
    const base = e.pos.y, len = STICK.map(([i, j]) => hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2])), dt = 1 / 60, H = e.a?.hit, shot = H && G.time.now - H.at < .2 && hypot(kx, kz) > .3;
    // A shot shares its push between the whole man and the few joints around the hole. A shotgun at arm's length throws; across a yard it only drops him.
    let all = 1, part = 0, sum = 1, wt = null, evx = e.vel.x, evz = e.vel.z; if (shot) { const l0 = hypot(kx, kz), along = (evx * kx + evz * kz) / l0, over = max(0, along - 1); evx -= kx / l0 * over; evz -= kz / l0 * over; // every pellet has already shoved him once: do not count that twice
      let c = CALIBRE[H.gun] ?? .9; if (H.gun === 'brute') c = lerp(1.15, .6, clamp((H.near - 3) / 12)); kx *= c; ky = ky * c + (H.gun === 'brute' ? c - .6 : 0); kz *= c; all = .62; part = 2.5; sum = 0; wt = new Float64Array(13); for (let i = 0; i < 13; i++) { const x = p[i * 3] - e.pos.x - H.x, y = p[i * 3 + 1] - base - H.y, z = p[i * 3 + 2] - e.pos.z - H.z; sum += wt[i] = exp(-(x * x + y * y + z * z) / (.075 * sz * sz)); } sum = max(1, sum); const l = hypot(kx, kz) || 1; twist += clamp((H.z * kx - H.x * kz) / l, -.25, .25) * 11; }
    for (let i = 0; i < 13; i++) { const hgt = clamp((p[i * 3 + 1] - base) / (1.5 * sz), 0, 1.15), s = (i === 0 || i === 2 || i === 5 || i === 6 || i === 9 || i === 10) ? -1 : 1, fw = s * twist * hgt, m = min(1.6, hgt * all + (wt ? part * wt[i] / sum : 0)); q[i * 3] = p[i * 3] - (evx * .85 + kx * m - sin(e.yaw) * fw) * dt; q[i * 3 + 1] = p[i * 3 + 1] - (e.vel.y * .5 + ky * min(1.15, m)) * dt; q[i * 3 + 2] = p[i * 3 + 2] - (evz * .85 + kz * m - cos(e.yaw) * fw) * dt; }
    const g = O.gun, r = { p, q, len, t: 0, acc: 0, sz, still: false, yaw: e.yaw, gun: { v: [e.vel.x + kx * .5 + (G.rng() - .5), 1.4 + ky * .4, e.vel.z + kz * .5 + (G.rng() - .5)], w: (G.rng() - .5) * 5, on: false }, kick: ky };
    r.gunHad = P[g] !== 0 || P[g + 1] !== 0; e.rag = r; return r;
  }
  function solve(r, e) {
    const { p, q, len } = r, h2 = 1 / 3600, damp = r.t > .9 ? .9 : .985;
    for (let i = 0; i < 39; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; p[i] += (x - q[i]) * damp; p[i + 1] += (y - q[i + 1]) * damp - 15 * h2; p[i + 2] += (z - q[i + 2]) * damp; q[i] = x; q[i + 1] = y; q[i + 2] = z; }
    for (let it = 0; it < 7; it++) {
      for (let s = 0; s < STICK.length; s++) { const i = STICK[s][0], j = STICK[s][1], a = i * 3, b = j * 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], l = sqrt(dx * dx + dy * dy + dz * dz) || 1e-4, k = (l - len[s]) / l, wi = MASS[i] / (MASS[i] + MASS[j]), ka = k * wi, kb = k * (1 - wi); p[a] += dx * ka; p[a + 1] += dy * ka; p[a + 2] += dz * ka; p[b] -= dx * kb; p[b + 1] -= dy * kb; p[b + 2] -= dz * kb; }
      for (let s = 0; s < APART.length; s++) { const a = APART[s][0] * 3, b = APART[s][1] * 3, m = APART[s][2] * r.sz, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], l = sqrt(dx * dx + dy * dy + dz * dz) || 1e-4; if (l >= m) continue; const k = (l - m) / l * .5; p[a] += dx * k; p[a + 1] += dy * k; p[a + 2] += dz * k; p[b] -= dx * k; p[b + 1] -= dy * k; p[b + 2] -= dz * k; }
      // knees bend forward, elbows back: push joints to the right side of their limb
      for (let n = 0; n < 4; n++) { const [i, j, k, sgn] = HINGE[n], fx = r.fx * sgn, fy = r.fy * sgn, fz = r.fz * sgn, mx = (p[i] + p[k]) / 2, my = (p[i + 1] + p[k + 1]) / 2, mz = (p[i + 2] + p[k + 2]) / 2, dot = (p[j] - mx) * fx + (p[j + 1] - my) * fy + (p[j + 2] - mz) * fz; if (dot < .01) { const c = (.01 - dot) * .5; p[j] += fx * c; p[j + 1] += fy * c; p[j + 2] += fz * c; } }
      for (let i = 0; i < 13; i++) { const a = i * 3, g = height(p[a], p[a + 2]) + RAD[i] * r.sz * (i === 10 || i === 12 ? 1 : 1); if (p[a + 1] < g) { p[a + 1] = g; const fr = it ? 0 : r.t < .3 && i > 8 ? .85 : .45; q[a] += (p[a] - q[a]) * fr; q[a + 2] += (p[a + 2] - q[a + 2]) * fr; if (!it) q[a + 1] = p[a + 1] + (q[a + 1] - p[a + 1]) * .15; } }
    }
    void e;
  }
  const HINGE = [[0, 27, 30, 1], [3, 33, 36, 1], [6, 15, 18, -1], [9, 21, 24, -1]];
  // Torso axes from the shoulder and hip points; also the forward direction the hinges use.
  function axes(r) {
    const p = r.p; let ux = p[6] + p[9] - p[0] - p[3], uy = p[7] + p[10] - p[1] - p[4], uz = p[8] + p[11] - p[2] - p[5], l = 1 / (hypot(ux, uy, uz) || 1); ux *= l; uy *= l; uz *= l; let sx = p[9] - p[6] + (p[3] - p[0]) * .5, sy = p[10] - p[7] + (p[4] - p[1]) * .5, sz = p[11] - p[8] + (p[5] - p[2]) * .5, d = sx * ux + sy * uy + sz * uz; sx -= ux * d; sy -= uy * d; sz -= uz * d; l = 1 / (hypot(sx, sy, sz) || 1); sx *= l; sy *= l; sz *= l;
    r.sx = sx; r.sy = sy; r.sz3 = sz; r.ux = ux; r.uy = uy; r.uz = uz; r.fx = -(sy * uz - sz * uy); r.fy = -(sz * ux - sx * uz); r.fz = -(sx * uy - sy * ux);
  }
  const setM = (P, o, s, x, y, z, xx, xy, xz, yx, yy, yz, zx, zy, zz) => { P[o] = xx * s; P[o + 1] = yx * s; P[o + 2] = zx * s; P[o + 3] = x; P[o + 4] = xy * s; P[o + 5] = yy * s; P[o + 6] = zy * s; P[o + 7] = y; P[o + 8] = xz * s; P[o + 9] = yz * s; P[o + 10] = zz * s; P[o + 11] = z; };
  // Advance and write the matrices. Returns false once settled: the last matrices then stay valid for good.
  function ragdoll(e, dt) {
    D = e.dim ?? DIM; const r = e.rag, P = e.P, s = r.sz, p = r.p; axes(r); r.t += dt; gunFall(e, dt); if (r.still) return r.gun.on; r.acc = min(.05, r.acc + dt); let n = 0; while (r.acc >= 1 / 60 && n++ < 3) { r.acc -= 1 / 60; solve(r, e); axes(r); }
    if (r.t > 1.1) { let mv = 0; for (let i = 0; i < 39; i++) mv = max(mv, abs(p[i] - r.q[i])); if (mv < .0016 || r.t > 2.4) r.still = true; }
    const { sx, sy, sz3, ux, uy, uz } = r, bx = -r.fx, by = -r.fy, bz = -r.fz, hx = (p[0] + p[3]) / 2, hy = (p[1] + p[4]) / 2, hz = (p[2] + p[5]) / 2, cx = (p[6] + p[9]) / 2, cy = (p[7] + p[10]) / 2, cz = (p[8] + p[11]) / 2;
    const body = (o, x, y, z) => setM(P, o, s, x, y, z, sx, sy, sz3, ux, uy, uz, bx, by, bz); body(O.pelvis, hx + ux * .04 * s, hy + uy * .04 * s, hz + uz * .04 * s); body(O.spine, hx + ux * .12 * s, hy + uy * .12 * s, hz + uz * .12 * s); const q = D.shY * s; body(O.chest, cx - ux * q, cy - uy * q, cz - uz * q);
    { const nx = cx + ux * (D.neck - D.shY) * s, ny = cy + uy * (D.neck - D.shY) * s, nz = cz + uz * (D.neck - D.shY) * s; let ax = p[12] - nx, ay = p[13] - ny, az = p[14] - nz, l = 1 / (hypot(ax, ay, az) || 1); ax = ax * l * .7 + ux * .3; ay = ay * l * .7 + uy * .3; az = az * l * .7 + uz * .3; l = 1 / hypot(ax, ay, az); ax *= l; ay *= l; az *= l; let xx = ay * bz - az * by, xy = az * bx - ax * bz, xz = ax * by - ay * bx; l = 1 / (hypot(xx, xy, xz) || 1); xx *= l; xy *= l; xz *= l; setM(P, O.head, s, nx, ny, nz, xx, xy, xz, ax, ay, az, xy * az - xz * ay, xz * ax - xx * az, xx * ay - xy * ax); }
    for (let i = 0; i < 2; i++) {
      const L = i ? 1 : 0, h = L * 3, kn = 27 + L * 6, an = 30 + L * 6, sh = 6 + L * 3, el = 15 + L * 6, ha = 18 + L * 6, qx = r.fx, qy = r.fy, qz = r.fz; limb(P, L ? O.thighR : O.thighL, L ? O.shinR : O.shinL, p[h], p[h + 1], p[h + 2], p[kn], p[kn + 1], p[kn + 2], p[an], p[an + 1], p[an + 2], -1, qx, qy, qz, e.hinge, 6 + L * 3); limb(P, L ? O.armR : O.armL, L ? O.foreR : O.foreL, p[sh], p[sh + 1], p[sh + 2], p[el], p[el + 1], p[el + 2], p[ha], p[ha + 1], p[ha + 2], 1, qx, qy, qz, e.hinge, L * 3);
      const sk = L ? O.shinR : O.shinL, ft = L ? O.footR : O.footL, fo = L ? O.foreR : O.foreL, hd = L ? O.handR : O.handL, w = L ? D.wristR : D.wristL; const tl = -.55, c = cos(tl), n1 = sin(tl); for (let k = 0; k < 12; k += 4) { const y = P[sk + k + 1], z = P[sk + k + 2]; P[ft + k] = P[sk + k]; P[ft + k + 1] = y * c + z * n1; P[ft + k + 2] = -y * n1 + z * c; P[hd + k] = P[fo + k]; P[hd + k + 1] = P[fo + k + 2]; P[hd + k + 2] = -P[fo + k + 1]; }
      P[ft + 3] = p[an]; P[ft + 7] = p[an + 1]; P[ft + 11] = p[an + 2]; for (let k = 0; k < 3; k++) { const b = hd + k * 4; P[b + 3] = p[ha + k] - (P[b] * w[0] + P[b + 1] * w[1] + P[b + 2] * w[2]) * s; }
      for (const o of [L ? O.thighR : O.thighL, sk, L ? O.armR : O.armL, fo, ft, hd]) for (let k = 0; k < 12; k += 4) { P[o + k] *= s; P[o + k + 1] *= s; P[o + k + 2] *= s; }
    }
    hands(e, 0, 0); if (P[O.extra] || P[O.extra + 1] || P[O.extra + 2]) { strap(e, P, O.extra, O.chest); } // tools stay strapped on
    return true;
  }
  // The rifle leaves the hands, tumbles once and lies flat.
  function gunFall(e, dt) {
    const r = e.rag, g = r.gun, P = e.P; if (dt <= 0) return; if (g.y === undefined) { g.on = true; g.y = 0; zero(P, O.mag); }
    if (!g.on) return; const o = O.gun, s = r.sz; if (!P[o] && !P[o + 1] && !P[o + 2]) { g.on = false; return; } const floor = height(P[o + 3], P[o + 11]) + .04, down = P[o + 7] <= floor + .01 && r.t > .15; let moving = !down;
    if (!down) { P[o + 3] += g.v[0] * dt; P[o + 11] += g.v[2] * dt; P[o + 7] = max(floor, P[o + 7] + g.v[1] * dt); }
    // roll until one side faces up: ease the x axis to vertical, keep the barrel where it points
    let xx = P[o] / s, xy = P[o + 4] / s, xz = P[o + 8] / s, zx = P[o + 2] / s, zy = P[o + 6] / s, zz = P[o + 10] / s; const k = min(1, dt * (down ? 16 : 5)), up = xy >= 0 ? 1 : -1; xx *= 1 - k; xz *= 1 - k; xy += (up - xy) * k; let l = 1 / (hypot(xx, xy, xz) || 1); xx *= l; xy *= l; xz *= l;
    const q = xx * zx + xy * zy + xz * zz; zx -= xx * q; zy -= xy * q; zz -= xz * q; l = 1 / (hypot(zx, zy, zz) || 1); zx *= l; zy *= l; zz *= l; if (abs(xy) < .995) moving = true; setM(P, o, s, P[o + 3], P[o + 7], P[o + 11], xx, xy, xz, zy * xz - zz * xy, zz * xx - zx * xz, zx * xy - zy * xx, zx, zy, zz);
    g.v[1] -= 15 * dt; if (!moving) g.on = false;
  }
  // Getting up: from the settled ragdoll matrices to the live pose.
  function fromRag(e, k) {
    const P = e.P, R = e.ragP; if (!R || k >= 1) return; const pick = clamp((k - .35) / .35); for (let i = 0; i < N; i++) { const o = i * 16; if (o === O.extra) continue; if (o === O.mag) { if (pick < 1) zero(P, o); continue; } const w = o === O.gun ? pick : k; for (let j = 0; j < 12; j++) P[o + j] = lerp(R[o + j], P[o + j], w); // the rifle lies there until he reaches for it
     
      for (let c = 0; c < 3; c++) { const l = e.size / (hypot(P[o + c], P[o + 4 + c], P[o + 8 + c]) || 1); P[o + c] *= l; P[o + 4 + c] *= l; P[o + 8 + c] *= l; } }
  }
  return { newRig, plant, pose, limp, ragdoll, O };
}
