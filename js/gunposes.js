// How each gun is held and handled. Positions are millimetres (x right, y up, z forward), rotations degrees
// [pitch up, yaw left, roll left]. Reload tracks are keyed on 0..1 of the reload time.
//   g  gun offset [t, x,y,z, pitch,yaw,roll]      m  magazine offset from its seat [t, x,y,z, rx,ry,rz]
//   l  left-hand anchors [t, name]                b  bolt / slide [t, 0..1 back]      s  sound beats [t, name]
//   lift = brings the gun up and away from the eye while hands work on it
//   seat = when the ammo counts as loaded (reload can be cancelled after it without losing it)
//   drop = when the old magazine leaves; free: thumbed out to fall by itself while the hand is already after the next one
//   punch = [camera lens kick in degrees, camera roll in degrees] per shot
// The tables hold the big moves. season() below adds what makes them read as hands: a wind-up before, a stop with weight behind it, a settle after.
const R = { on: 'gun', at: [21, 6, -84], rot: [-13, 7, -4], pose: 'grip' };
const away = { on: 'cam', at: [-150, -420, 170], rot: [30, -20, 20], pose: 'open' };

export const VIEW = {
  sidekick: {
    punch: [.7, .22], lift: [-34, 58, 112], hip: [86, -104, 226], rot: [0.4, 2.6, -3], fov: 50, fovAds: 34, kick: { z: 28, pitch: 10, up: 5, roll: 2.8 }, adsKick: .42, bolt: 36, cycle: .1, weight: .7,
    sprint: { p: [6, -4, -30], r: [38, 10, 8] }, right: { ...R, at: [20, 10, -84] },
    left: { fore: { on: 'gun', at: [-31, -10, -76], rot: [-6, -24, 14], pose: 'wrap' }, mag: { on: 'mag', at: [-10, -88, -66], rot: [34, -42, 64], pose: 'mag' }, away },
    tac: { seat: .66, g: [[0, 0, 0, 0, 0, 0, 0], [.16, -14, 26, -36, 13, 8, -20], [.42, -12, 30, -38, 15, 9, -24], [.62, -12, 26, -34, 12, 8, -20], [.68, -12, 38, -34, 16, 8, -19], [.8, -8, 14, -16, 5, 4, -8], [1, 0, 0, 0, 0, 0, 0]], m: [[0, 0, 0, 0, 0, 0, 0], [.14, 0, 0, 0, 0, 0, 0], [.34, -20, -330, -90, 20, 0, 0], [.4, -60, -330, -60, -20, 0, 20], [.58, -8, -64, -18, -4, 0, 4], [.66, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]], l: [[0, 'fore'], [.1, 'fore'], [.24, 'away'], [.4, 'away'], [.44, 'mag'], [.7, 'mag'], [.9, 'fore']], b: [[0, 0], [1, 0]], drop: .34, s: [[.14, 'magout'], [.66, 'magin']] },
    empty: { seat: .55, drop: .1, free: true, g: [[0, 0, 0, 0, 0, 0, 0], [.13, -14, 26, -36, 13, 8, -20], [.34, -12, 30, -38, 15, 9, -24], [.5, -12, 26, -34, 12, 8, -20], [.55, -12, 38, -34, 16, 8, -19], [.68, -14, 16, -22, 5, 8, -11], [.73, -12, 11, -2, 2, 6, -8], [1, 0, 0, 0, 0, 0, 0]], m: [[0, 0, 0, 0, 0, 0, 0], [.1, 0, 0, 0, 0, 0, 0], [.27, -10, -340, -90, 20, 0, 0], [.33, -60, -330, -60, -20, 0, 20], [.48, -8, -64, -18, -4, 0, 4], [.55, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]], l: [[0, 'fore'], [.08, 'fore'], [.2, 'away'], [.32, 'away'], [.36, 'mag'], [.59, 'mag'], [.82, 'fore']], b: [[0, 1], [.68, 1], [.715, 0], [1, 0]], s: [[.1, 'magout'], [.55, 'magin'], [.713, 'slide']] },
  },
  kestrel: {
    punch: [.6, .16], lift: [-40, 92, 84], hip: [90, -181, 206], rot: [1.4, 2.2, -3.5], fov: 50, fovAds: 21.5, kick: { z: 21, pitch: 1.9, up: 2.6, roll: 1.9 }, adsKick: .5, bolt: 40, cycle: .07, weight: 1,
    sprint: { p: [-26, 34, 14], r: [-13, 40, 16] }, right: R,
    left: { fore: { on: 'gun', at: [-34, 4, 224], rot: [6, -34, 66], pose: 'clamp' }, mag: { on: 'mag', at: [-30, -52, 62], rot: [16, -28, 38], pose: 'mag' }, charge: { on: 'bolt', at: [-66, 92, 66], rot: [2, -34, 48], pose: 'pinch' }, palm: { on: 'mag', at: [-36, -168, 76], rot: [4, -6, 6], pose: 'ball' }, away },
    tac: { seat: .66, g: [[0, 0, 0, 0, 0, 0, 0], [.14, -16, 14, -34, 8, 8, -19], [.3, -20, 24, -42, 11, 10, -26], [.56, -18, 18, -40, 9, 9, -23], [.65, -18, 34, -38, 14, 9, -22], [.71, -16, 22, -34, 9, 8, -18], [.86, -4, 4, -8, 1, 2, -4], [1, 0, 0, 0, 0, 0, 0]], m: [[0, 0, 0, 0, 0, 0, 0], [.15, 0, 0, 0, 0, 0, 0], [.2, -2, -30, -4, -6, 0, 3], [.36, -90, -330, -90, -30, 0, 30], [.44, -90, -330, -60, -34, 0, 30], [.57, -8, -60, -14, -14, 0, 8], [.66, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]], l: [[0, 'fore'], [.13, 'mag'], [.7, 'mag'], [.9, 'fore']], b: [[0, 0], [1, 0]], drop: .37, s: [[.155, 'magout'], [.66, 'magin']] },
    empty: { seat: .5, drop: .1, free: true, g: [[0, 0, 0, 0, 0, 0, 0], [.06, -10, 20, -30, 10, 4, 6], [.115, -26, 4, -30, 3, 12, -38], [.2, -24, 20, -40, 9, 10, -29], [.42, -18, 18, -40, 9, 9, -23], [.49, -18, 34, -38, 14, 9, -22], [.6, -20, 14, -30, 6, 6, -10], [.69, -24, 14, -26, 4, 4, 10], [.755, -26, 8, -62, 9, 7, 13], [.8, -18, 6, -12, 1, 3, 4], [.86, -14, 7, -18, 2, 3, 3], [1, 0, 0, 0, 0, 0, 0]], m: [[0, 0, 0, 0, 0, 0, 0], [.1, 0, 0, 0, 0, 0, 0], [.2, -60, -360, -120, -40, 0, 20], [.33, -90, -330, -60, -34, 0, 30], [.43, -8, -60, -14, -14, 0, 8], [.5, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]], l: [[0, 'fore'], [.05, 'fore'], [.19, 'away'], [.29, 'away'], [.35, 'mag'], [.54, 'mag'], [.67, 'charge'], [.785, 'charge'], [.95, 'fore']], b: [[0, .92], [.69, .92], [.75, 1.25], [.785, 0], [1, 0]], s: [[.1, 'magout'], [.5, 'magin'], [.7, 'boltback'], [.785, 'boltfwd']] },
  },
  brute: {
    punch: [1.5, .6], lift: [0, 0, 0], hip: [98, -165, 216], rot: [-1, 2.6, -4], fov: 50, fovAds: 36, kick: { z: 62, pitch: 8.5, up: 10, roll: 4 }, adsKick: .55, bolt: 48, cycle: .12, weight: 1.1,
    sprint: { p: [-26, 24, 14], r: [-12, 38, 14] }, right: R,
    left: { fore: { on: 'pump', at: [-36, -20, 262], rot: [4, -30, 70], pose: 'clamp' }, shell: { on: 'shell', at: [-22, 2, 4], rot: [10, -16, 74], pose: 'pinch' }, saddle: { on: 'gun', at: [-62, 34, -26], rot: [24, -14, 24], pose: 'pinch' }, away },
    pump: [[0, 0], [.2, 0], [.36, 1], [.46, 1], [.62, 0], [1, 0]], pumpG: [[0, 0, 0, 0, 0, 0, 0], [.18, 0, 0, 0, 0, 0, 0], [.36, 4, -6, -16, 4, 2, -5], [.62, 2, 4, 12, -2, 1, 3], [1, 0, 0, 0, 0, 0, 0]], pumpTravel: 82,
    hold: [-44, 88, 62, 13, 9, -27],
    shell: { p: [[0, -46, 30, -14, 34, 0, 0], [.22, -52, -46, -20, 20, 0, 0], [.44, -8, -40, -26, 6, 0, 0], [.58, 0, -18, -10, 0, 0, 0], [.72, 0, 0, 30, 0, 0, 0], [1, 0, 0, 60, 0, 0, 0]], l: [[0, 'saddle'], [.12, 'shell'], [.74, 'shell'], [1, 'saddle']], show: [.08, .74], seat: .68 },
  },
  longbow: {
    punch: [1.5, .5], lift: [-44, 108, 86], hip: [104, -214, 220], rot: [0.2, 3.2, -4], fov: 50, fovAds: 34, kick: { z: 70, pitch: 9, up: 12, roll: 4 }, adsKick: .8, bolt: 74, cycle: .1, weight: 1.35,
    sprint: { p: [-20, 46, -10], r: [24, 34, 12] }, right: { ...R, at: [22, 6, -84] },
    left: { fore: { on: 'gun', at: [-36, 6, 246], rot: [4, -28, 72], pose: 'clamp' }, mag: { on: 'mag', at: [-34, -34, 62], rot: [14, -26, 40], pose: 'mag' }, palm: { on: 'mag', at: [-46, -108, 80], rot: [6, -12, 8], pose: 'ball' }, away },
    boltHand: { on: 'bolt', at: [58, 70, -124], rot: [-4, 6, -52], pose: 'pinch' },
    work: { l: [[0, 'grip'], [.2, 'grip'], [.34, 'bolt'], [.76, 'bolt'], [.94, 'grip']], turn: [[0, 0], [.34, 0], [.42, 1], [.68, 1], [.76, 0], [1, 0]], b: [[0, 0], [.42, 0], [.54, 1], [.58, 1], [.68, 0], [1, 0]], g: [[0, 0, 0, 0, 0, 0, 0], [.32, -6, 6, -10, 3, 3, 8], [.54, -8, 4, -30, 6, 4, 11], [.68, -6, 6, -4, 1, 2, 8], [1, 0, 0, 0, 0, 0, 0]], eject: .5, lift: [-74, 46, 84] },
    tac: { seat: .7, g: [[0, 0, 0, 0, 0, 0, 0], [.12, -18, 16, -40, 8, 8, -18], [.3, -22, 28, -46, 11, 10, -25], [.58, -20, 20, -44, 9, 9, -22], [.69, -20, 36, -42, 14, 9, -21], [.76, -18, 22, -38, 8, 8, -16], [.88, -4, 4, -8, 1, 2, -4], [1, 0, 0, 0, 0, 0, 0]], m: [[0, 0, 0, 0, 0, 0, 0], [.16, 0, 0, 0, 0, 0, 0], [.21, 0, -34, 0, 0, 0, 3], [.36, -90, -330, -90, -20, 0, 30], [.46, -90, -330, -60, -24, 0, 30], [.6, -8, -60, -8, -8, 0, 8], [.7, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]], l: [[0, 'fore'], [.14, 'mag'], [.75, 'mag'], [.92, 'fore']], b: [[0, 0], [1, 0]], drop: .37, s: [[.165, 'magout'], [.7, 'magin']] },
    empty: { seat: .56, drop: .3, g: [[0, 0, 0, 0, 0, 0, 0], [.1, -18, 16, -40, 8, 8, -18], [.24, -22, 28, -46, 11, 10, -25], [.46, -20, 20, -44, 9, 9, -22], [.55, -20, 36, -42, 14, 9, -21], [.64, -14, 10, -20, 4, 4, 2], [.76, -8, 4, -32, 6, 4, 10], [.86, -6, 6, -6, 1, 2, 7], [1, 0, 0, 0, 0, 0, 0]], m: [[0, 0, 0, 0, 0, 0, 0], [.13, 0, 0, 0, 0, 0, 0], [.17, 0, -34, 0, 0, 0, 3], [.29, -90, -330, -90, -20, 0, 30], [.37, -90, -330, -60, -24, 0, 30], [.48, -8, -60, -8, -8, 0, 8], [.56, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]], l: [[0, 'fore'], [.12, 'mag'], [.6, 'mag'], [.74, 'fore']], b: [[0, 0], [.7, 0], [.77, 1], [.8, 1], [.86, 0], [1, 0]], turn: [[0, 0], [.65, 0], [.7, 1], [.86, 1], [.91, 0], [1, 0]], r: [[0, 'grip'], [.56, 'grip'], [.65, 'bolt'], [.91, 'bolt'], [.99, 'grip']], s: [[.135, 'magout'], [.56, 'magin'], [.735, 'boltback'], [.857, 'boltfwd']] },
  },
  hailstorm: {
    punch: [.75, .22], lift: [-34, 66, 92], hip: [116, -222, 216], rot: [1.6, 2.8, -3], fov: 51, fovAds: 30, kick: { z: 19, pitch: 1.5, up: 2.2, roll: 1.6 }, adsKick: .8, bolt: 0, cycle: .05, weight: 1.9,
    sprint: { p: [-6, 22, 0], r: [-22, 22, 6] }, right: R,
    left: { fore: { on: 'gun', at: [-108, 52, 104], rot: [-6, -14, 12], pose: 'post' }, mag: { on: 'mag', at: [-96, -26, 30], rot: [8, -24, 22], pose: 'wrap' }, away },
    tac: { seat: .66, g: [[0, 0, 0, 0, 0, 0, 0], [.08, -10, 24, -30, 8, 6, -10], [.18, -16, 30, -40, 10, 8, -15], [.27, -16, 44, -44, 13, 9, -17], [.5, -16, 34, -40, 10, 8, -14], [.57, -16, 46, -40, 14, 8, -14], [.72, -20, 26, -34, 7, 8, -8], [.8, -20, 14, -34, 4, 7, -6], [.92, -4, 4, -6, 1, 1, -2], [1, 0, 0, 0, 0, 0, 0]], m: [[0, 0, 0, 0, 0, 0, 0], [.2, 0, 0, 0, 0, 0, 0], [.24, -8, -30, 0, 0, 0, 6], [.33, -120, -420, -60, -10, 0, 24], [.41, -120, -420, -40, -10, 0, 24], [.52, -14, -50, 0, 0, 0, 8], [.57, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]], l: [[0, 'fore'], [.05, 'fore'], [.19, 'mag'], [.62, 'mag'], [.82, 'fore']], cover: [[0, 0], [.08, 0], [.13, 1], [.7, 1], [.77, 0], [1, 0]], b: [[0, 0], [1, 0]], drop: .34, s: [[.105, 'coveropen'], [.205, 'magout'], [.57, 'magin'], [.768, 'coverclose']] },
  },
  anvil: {
    punch: [1.4, .5], lift: [-26, 40, 46], hip: [150, -220, 246], rot: [0.8, 3.4, -3.5], fov: 52, fovAds: 38, kick: { z: 90, pitch: 7, up: 14, roll: 5 }, adsKick: .9, bolt: 0, cycle: .1, weight: 1.6,
    sprint: { p: [-10, 26, 0], r: [22, 24, 8] }, right: R,
    left: { fore: { on: 'gun', at: [-22, -2, 138], rot: [-10, -12, 6], pose: 'post' }, rocket: { on: 'rocket', at: [-64, 72, 322], rot: [6, -34, 62], pose: 'wrap' }, away },
    tac: { seat: .7, g: [[0, 0, 0, 0, 0, 0, 0], [.14, -40, -26, -90, -4, 14, -8], [.3, -60, -36, -130, -7, 20, -12], [.52, -60, -36, -130, -7, 20, -12], [.7, -56, -30, -156, -4, 18, -9], [.78, -46, -24, -120, -4, 14, -8], [1, 0, 0, 0, 0, 0, 0]], m: [[0, -260, -300, 420, -40, 30, 0], [.16, -260, -300, 420, -40, 30, 0], [.4, -60, -40, 470, -10, 14, 0], [.52, 0, 0, 380, 0, 0, 0], [.7, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]], l: [[0, 'fore'], [.16, 'away'], [.2, 'rocket'], [.72, 'rocket'], [.9, 'fore']], b: [[0, 0], [1, 0]], s: [[.44, 'magout'], [.68, 'magin']] },
  },
  // The knife follows the hand, not the other way round: these are poses of the fist, and the forearm lines up behind it.
  // Cuts: a forehand with the palm turned up, a backhand with it turned down, and a thrust for a man just out of reach.
  knife: {
    byHand: true, shoulder: [.27, -.36, .05], punch: [0, 0], lift: [0, 0, 0], hip: [122, -138, 322], rot: [12, 22, 24], fov: 50, fovAds: 50, kick: { z: 6, pitch: 2, up: 1, roll: 1 }, adsKick: 1, bolt: 0, cycle: .1, weight: .5,
    sprint: { p: [16, -4, -36], r: [14, 8, -8] }, right: { ...R, at: [20, 10, -84] }, left: { fore: away, away },
    swings: [
      [[0], [.14, 208, -78, 262, 12, -22, -40], [.29, 62, -94, 394, 20, 14, -56], [.40, -86, -120, 380, 14, 50, -62], [.58, -70, -240, 300, 0, 46, -26], [1]],
      [[0], [.14, -64, -96, 286, 8, 58, 66], [.29, 58, -74, 404, 2, 22, 82], [.40, 196, -88, 366, 0, -18, 86], [.58, 214, -216, 300, -4, -6, 50], [1]],
      [[0], [.15, 168, -92, 226, -8, 10, 20], [.27, 46, -66, 470, -26, 14, 12], [.38, 44, -72, 462, -24, 14, 14], [.62, 120, -190, 320, -6, 18, 22], [1]],
    ],
  },
  tool: {
    hip: [98, -209, 226], rot: [3, 4, -5], fov: 52, fovAds: 46, kick: { z: 8, pitch: 3, up: 1, roll: 1 }, adsKick: 1, bolt: 0, cycle: .1, weight: .8,
    sprint: { p: [6, 26, -10], r: [26, 14, 8] }, right: { ...R, at: [20, 8, -84] }, left: { fore: { on: 'gun', at: [-46, 6, -10], rot: [2, -36, 54], pose: 'clamp' }, away },
  },
};

// Left-hand actions in camera space (x right, y up, z forward, mm).
export const NADE = { l: [[0, -150, -420, 170, 20, 0, 0], [.18, -185, -170, 300, 30, -10, 10], [.3, -196, -46, 290, 62, -14, 14], [.44, -150, 60, 470, 6, -10, 4], [.56, -70, -40, 540, -34, -6, -10], [.74, -60, -240, 420, -30, 0, 0], [1, -150, -420, 170, 10, 0, 0]], g: [[0, 0, 0, 0, 0, 0, 0], [.2, 40, -30, -30, -6, -8, 12], [.42, 46, -20, -20, -2, -10, 14], [.62, 30, -26, -24, -5, -6, 8], [1, 0, 0, 0, 0, 0, 0]], release: .42 };
export const MELEE_SWING = { // the knife in the left hand while the right keeps the gun: the forehand cut, mirrored
  l: [[0, -230, -360, 180, 10, 10, 20], [.13, -206, -92, 262, 12, 20, 42], [.28, -60, -92, 394, 20, -14, 56], [.40, 92, -118, 380, 14, -50, 62], [.60, 40, -330, 280, 0, -40, 34], [1, -230, -430, 160, 10, 0, 0]],
  g: [[0, 0, 0, 0, 0, 0, 0], [.14, 44, -40, -34, -6, -10, 12], [.32, 70, -74, -46, -10, -16, 18], [.62, 40, -44, -26, -5, -7, 9], [1, 0, 0, 0, 0, 0, 0]] };

// Hands do not move like keyframes. For every reload: a small wind-up against the first move, the magazine and the bolt arriving at full speed
// (`slam` keys, see track) instead of easing into a stop, a dip before the push, and a rest that is passed once before it is found.
// It also calls the in-between contacts: catch, pouch, lips of the magazine well, palm on the base plate.
function season(T, V) {
  const near = (keys, t) => keys.reduce((b, k) => Math.abs(k[0] - t) < Math.abs(b[0] - t) ? k : b), slam = k => { k.slam = true; return k; }, mix = (a, k) => a.map(x => x * k), G = T.g, first = G[1], last = G.at(-1), prev = G.at(-2), hands = T.l.some(k => k[1] === 'mag');
  G.splice(1, 0, [first[0] * .3, ...mix(first.slice(1), -.10)]); G.splice(-1, 0, [prev[0] + (last[0] - prev[0]) * .62, ...mix(first.slice(1), -.13)]);
  if (T.b.length > 2) for (let i = 1; i < T.b.length; i++) if (T.b[i][1] === 0 && T.b[i - 1][1] > .5) slam(T.b[i]);
  if (T.cover) for (let i = 1; i < T.cover.length; i++) if (T.cover[i][1] === 0 && T.cover[i - 1][1] > .5) slam(T.cover[i]);
  if (!hands) return; const hit = T.s.find(k => k[1] === 'magin')[0], seat = near(T.m, hit), out = T.s.find(k => k[1] === 'magout')[0]; slam(seat); const after = T.m[T.m.indexOf(seat) + 1]; T.m.splice(T.m.indexOf(after), 0, [seat[0] + .001, ...seat.slice(1)]);
  const palm = V.left.palm && !T.b.some(k => k[1] > .1); T.s.push([out - .035, 'release'], [T.free ? near(T.l, out + (hit - out) * .55)[0] - .02 : T.drop + .03, 'grab'], [hit - .055, 'guide']);
  if (palm) { T.l.splice(T.l.findIndex(k => k[0] > hit), 1, [hit + .012, 'mag'], [hit + .062, 'palm'], [hit + .096, 'mag'], [hit + .12, 'mag']); T.s.push([hit + .092, 'slap']); }
  T.s.push([T.drop + .001, 'drop']); T.back = T.m.filter(k => k[2] <= -300).at(-1)[0] - .03; T.s.sort((a, b) => a[0] - b[0]);
}
{ const K = VIEW.knife, H = [...K.hip, ...K.rot]; K.swings = K.swings.map(S => S.map(k => k.length > 1 ? [k[0], ...H.map((h, j) => k[j + 1] - h)] : [k[0], 0, 0, 0, 0, 0, 0])); }
// The submachine gun is worked like the rifle, only quicker and lighter.
VIEW.wasp = { ...JSON.parse(JSON.stringify(VIEW.kestrel)), punch: [.4, .12], hip: [88, -178, 196], rot: [1.6, 2.6, -4], kick: { z: 14, pitch: 1.5, up: 2, roll: 1.5 }, bolt: 34, cycle: .055, weight: .78 };
// The mortar and the missile sit in the hands like the launcher does.
VIEW.stork = { ...JSON.parse(JSON.stringify(VIEW.anvil)), punch: [1.6, .5], hip: [132, -226, 214], rot: [9, 3, -4], fovAds: 46, kick: { z: 60, pitch: -5, up: -10, roll: 3 }, weight: 1.4 };
VIEW.heron = { ...JSON.parse(JSON.stringify(VIEW.anvil)), punch: [1.2, .4], hip: [158, -232, 236], fovAds: 34, kick: { z: 60, pitch: 4, up: 9, roll: 3 }, weight: 1.9 };
for (const id of ['sidekick', 'wasp', 'kestrel', 'longbow', 'hailstorm', 'anvil', 'stork', 'heron']) for (const k of ['tac', 'empty']) if (VIEW[id][k]) season(VIEW[id][k], VIEW[id]);
for (const k of [VIEW.brute.pump[2], VIEW.brute.pump[4], VIEW.longbow.work.b[2], VIEW.longbow.work.b[4], VIEW.longbow.work.turn[2], VIEW.longbow.work.turn[4]]) k.slam = true; // steel stops against steel
// What the hands do to the gun on each contact: [back mm, up mm, pitch up, yaw left, roll left, camera roll, camera lens], as a shove the springs carry off.
export const NUDGE = {
  release: [0, -.6, .5, 0, 1, 0, 0], magout: [-1, -5, -2.4, .9, -2.6, -.14, .05], guide: [0, 1.4, .6, 0, -.8, 0, 0], magin: [-1, 7.5, 2.8, -.5, 2.4, .22, .16], slap: [0, 6.5, 2.4, .5, 1.6, .18, .12],
  boltback: [5, -1, 1.4, -1, -2.4, -.14, 0], boltfwd: [-9, 0, -2.4, .6, 2, .24, .18], slide: [-7, 0, -3, .3, 1.4, .2, .14], coveropen: [0, -3, 1.6, 0, 1.8, .1, 0], coverclose: [0, -8, -3, 0, -1.4, -.22, .16],
  pumpback: [8, -1, 1.6, .4, -1.6, -.18, .08], pumpfwd: [-10, 1, -2.2, -.3, 1.8, .24, .18], shell: [-2, 3.6, 1.3, 0, -1.5, -.08, .05], dry: [1.2, 0, -.5, 0, .4, 0, 0],
};

// Monotone cubic through keys [t, a, b, ...]: passes every key, never overshoots, flat where values repeat. A key marked `slam` is hit at speed.
export function track(keys, t, out) {
  const n = keys.length, d = keys[0].length - 1; if (t <= keys[0][0]) { for (let j = 0; j < d; j++) out[j] = keys[0][j + 1]; return out; } if (t >= keys[n - 1][0]) { for (let j = 0; j < d; j++) out[j] = keys[n - 1][j + 1]; return out; }
  let i = 0; while (i < n - 2 && t >= keys[i + 1][0]) i++; const A = keys[i], B = keys[i + 1], h = B[0] - A[0], u = (t - A[0]) / h, u2 = u * u, u3 = u2 * u, Z = keys[i - 1], D = keys[i + 2];
  for (let j = 1; j <= d; j++) {
    const s = (B[j] - A[j]) / h, sa = Z ? (A[j] - Z[j]) / (A[0] - Z[0]) : 0, sb = D ? (D[j] - B[j]) / (D[0] - B[0]) : 0; const ma = Z && sa * s > 0 ? 2 * sa * s / (sa + s) : 0, mb = B.slam ? 2.4 * s : D && sb * s > 0 ? 2 * sb * s / (sb + s) : 0;
    out[j - 1] = (2 * u3 - 3 * u2 + 1) * A[j] + (u3 - 2 * u2 + u) * h * ma + (3 * u2 - 2 * u3) * B[j] + (u3 - u2) * h * mb;
  }
  return out;
}
// Where in a list of [t, name] keys are we: writes {a, b, k}.
export function between(keys, t, o) { let i = 0; while (i < keys.length - 1 && t >= keys[i + 1][0]) i++; const A = keys[i], B = keys[i + 1]; o.a = A[1]; o.b = B ? B[1] : A[1]; const k = B ? Math.max(0, Math.min(1, (t - A[0]) / (B[0] - A[0]))) : 0; o.k = o.a === o.b ? 0 : k * k * k * (k * (k * 6 - 15) + 10); return o; }
