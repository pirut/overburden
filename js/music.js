// OVERBURDEN: the score. D minor, dark industrial-orchestral, written out bar by bar and played live on sampled synth instruments.
//
// The motif is five notes, D A Bb G# A: a leap up a fifth that then circles the fifth like a drill bit. It is the menu theme's opening
// phrase, is spelled out in fragments over the build loop, drives the assault bass (…A, G#) and brass, and is the boss's whole theme in low brass.
//
// createMusic({ ctx, out, rev, get }) → { set(cue), sting(name), update(now), intensity, work, cue, … }. `get(name)` returns rendered
// instrument samples or null while they are still being made; missing ones are simply not played.
import { define, Strip, hz } from './synth.js';
const { sin, cos, exp, pow, min, max, PI, floor, ceil, abs, round } = Math, TAU = PI * 2, LO = 22050, MID = 32000;
const S = (sec, sr = MID, loop) => new Strip(sec, sr, loop), pick = (r, a, b) => a + r() * (b - a);
const spread = (s, p) => { const a = (p + 1) * PI / 4, l = new Strip(s.n / s.sr, s.sr), q = new Strip(s.n / s.sr, s.sr); return [l.add(s, cos(a) * 1.41), q.add(s, sin(a) * 1.41)]; };

/* ------------------------------------------------------------------ instruments ------------------------------------------------------------------ */
// roots: midi notes actually rendered; anything else is the nearest root resampled. rr: takes per root.
const inst = (name, { roots = [60], rr = 1, ...o }, fn) => define(name, { bus: 'music', roots, rr, v: roots.length * rr, vary: 0, first: 4, ...o }, (r, k) => fn(r, roots[k % roots.length], k));
inst('mus_pad', { roots: [38, 45, 52, 59, 66], loop: true, db: -23, first: 1 }, function* (r, m) {
  const out = [], f = hz(m); for (let c = 0; c < 2; c++) {
    const L = S(4, LO, true); for (const [d, g] of [[-.25, .5], [.25, .5], [.75, .3], [-.75, .3]]) { L.saw(f + d * (c ? 1 : -1) * (m > 50 ? 1 : .5), g, { ph: r() }); yield; }
    const a = r() * TAU; if (m > 50) L.saw(f / 2, .2, { ph: r() }); L.wah('lp', (t, p) => min(5200, f * 4 + 520 + 300 * sin(p * TAU + a)), .7).lp(3600, .6).hp(70, .6); L.hum(f, .2, .2, .5, c); out.push(L); yield;
  } return out;
});
inst('mus_drone', { roots: [38], loop: true, db: -26, first: 1 }, function* (r, m) {
  const out = [], f = hz(m); for (let c = 0; c < 2; c++) {
    const L = S(6, LO, true).saw(f, .5, { ph: r(), wob: 6, wobF: .5 }).saw(f * 1.5, .22, { ph: r() }).saw(f * 2.003, .3, { ph: r() }); yield; const a = r() * TAU;
    L.add(S(6, LO, true).noise(r), .16).wah('bp', (t, p) => 260 + 150 * sin(p * TAU + a) + 60 * sin(p * TAU * 3), .9).hum(f, .3, .2, .33); yield; for (let i = 0; i < 5; i++) L.modes([[pick(r, 900, 2600), .05, .3], [pick(r, 300, 700), .06, .5]], 1, r() * 6); out.push(L); yield;
  } return out;
});
inst('mus_bell', { roots: [62, 71, 80, 88], db: -17.5, first: 1 }, function* (r, m) { const f = hz(m), k = pow(62 / m, 1.5), s = S(3.4); s.modes([[f, 1, .95 * k], [f * 1.003, .5, .8 * k], [f * 2.002, .5, .6 * k], [f * 3.01, .34, .36 * k], [f * 4.23, .26, .18 * k], [f * 6.8, .14, .07], [f * 9.1, .08, .04]]); yield; s.fm(f, 3.5, 1.5, .3, .001, .3 * k, { di: .1 }).add(S(.03).noise(r).bp(2600, .8).env(.0004, .004), .35).modes([[190, .3, .02]]); return s; });
const horn = function* (r, f, sec, sr, { a, open, hold, sus, q = 1.1, grit = 1.6, breath = .1 }) { // blown metal: detuned saws, a filter that opens with the breath
  const s = S(sec, sr); for (const [d, g] of [[1, .5], [1.0035, .42], [.9962, .42]]) { s.saw(f * d, g, { ph: r(), wob: 5, wobF: 4.6 + d }); yield; } s.add(S(sec, sr).noise(r).bp(900, .6), breath); yield;
  s.wah('lp', t => f * (1.3 + open * (t < a ? pow(t / a, 1.4) : sus + (1 - sus) * exp(-(t - a) / hold))), q); yield; return s.drive(grit).biquad('peak', 430, .9, 4).biquad('peak', 1150, 1.1, 3);
};
inst('mus_brass', { roots: [33, 38, 43, 48, 53, 58, 63, 69], db: -16.5, first: 2 }, function* (r, m) { const s = yield* horn(r, hz(m), 3.6, LO, { a: .16, open: 8, hold: .7, sus: .62, grit: 2 }); return s.shape(t => min(1, pow(t / .07, 1.2)) * (.8 + .2 * min(1, t / 1.2)) * (t < 2.6 ? 1 : exp(-(t - 2.6) / .28)) * (m < 45 ? .92 + .08 * sin(t * 128) : 1)); });
inst('mus_stab', { roots: [38, 43, 48, 53, 58, 63], rr: 1, db: -14 }, function* (r, m) { const s = yield* horn(r, hz(m), 1, 28000, { a: .025, open: 13, hold: .13, sus: .2, q: 1.3, grit: 2.4, breath: .25 }); return s.shape(t => min(1, t / .008) * (t < .1 ? 1 : exp(-(t - .1) / .15))); });
inst('mus_bass', { roots: [31, 36, 41, 46], rr: 1, db: -15.5 }, (r, m) => { const f = hz(m), s = S(.6, MID).saw(f * 2, .5, { ph: r() }).saw(f, .6, { ph: r(), square: true }).saw(f * 2.012, .4, { ph: r() }); return s.sweep('lp', 2900, 330, .06, 1.6).drive(3.2, .12).add(S(.02).noise(r).bp(1800, .8).env(.0004, .003), .4).tone(f * 2, f * 2, 1, .45, .003, .16).hp(48).biquad('peak', 760, .7, 7).env(.0015, .11, .045); });
inst('mus_pulse', { roots: [38, 45, 52, 59], db: -21, first: 1 }, (r, m) => { const f = hz(m); return S(.7, LO).saw(f, .5, { ph: r() }).saw(f * 1.006, .4, { ph: r() }).tone(f, f, 1, .5, .002, .16).sweep('lp', min(2600, f * 11), f * 1.6, .055, 1.3).add(S(.03, LO).noise(r).bp(1500, 1).env(.0005, .004), .25).env(.002, .13, .01); });
inst('mus_spic', { roots: [50, 55, 60, 65, 70, 75], rr: 2, db: -17 }, (r, m) => { const f = hz(m) * (1 + (r() - .5) * .003), s = S(.42, MID); for (const d of [1, 1.004, .9965, 1.0075]) s.saw(f * d, .4, { ph: r() }); return s.sweep('lp', min(12000, f * 18), f * 5, .06, .8).add(S(.05).noise(r).bp(2400, .9).env(.002, .009), .7).biquad('peak', 290, 1.2, 4).biquad('peak', 1250, 1, 4).biquad('high', 2600, .7, 5).env(.005, .072, .012).drive(1.3); });
inst('mus_trem', { roots: [57, 66, 75], loop: true, db: -22.5, first: 3 }, function* (r, m) { const out = [], f = hz(m); for (let c = 0; c < 2; c++) { const L = S(3, LO, true); for (const d of [-1.3, -.33, .67, 1.6]) L.saw(f + d, .35, { ph: r() }); yield; L.add(S(3, LO, true).noise(r).bp(2600, .7), .3).bp(f * 3.2, .35); const a = r() * TAU; L.shape((t, p) => .34 + .66 * pow(.5 + .5 * sin(p * TAU * 31 + a + .5 * sin(p * TAU * 5)), 1.3)); out.push(L); yield; } return out; });
inst('mus_choir', { roots: [45, 52, 59], loop: true, db: -21, first: 5 }, function* (r, m) { const out = [], f = hz(m); for (let c = 0; c < 2; c++) { const src = S(3, LO, true); for (let i = 0; i < 5; i++) src.saw(f * (1 + (i - 2) * .0021), .3, { ph: r(), wob: pick(r, 9, 20), wobF: pick(r, 4.6, 6) }); yield; src.add(S(3, LO, true).noise(r), .05); const L = S(3, LO, true); for (const [q, w, g] of [[560, 5, 1], [900, 6, .75], [2450, 9, .3], [3200, 10, .16]]) { const b = S(3, LO, true); b.d.set(src.d); L.add(b.bp(q, w), g * 2.4); yield; } out.push(L.add(src.lp(300), .5)); } return out; });

const skin = (r, f, o) => { const s = S(o.sec); s.tone(f * 1.75, f, .02, 1.3, .0012, o.dec).modes([[f * 1.59, .5, o.dec * .5], [f * 2.14, .36, o.dec * .32], [f * 2.65, .24, o.dec * .22], [f * 3.5, .16, o.dec * .13]].map(([a, b, c]) => [a * pick(r, .985, 1.015), b, c])); return s.add(S(.1).noise(r).bp(o.slap, .7).env(.0004, .011), o.hard).add(S(.4).noise(r).bp(f * 3.4, .5).env(.001, .05), 1.3).drive(o.drive); };
inst('mus_taiko', { roots: [0], rr: 4, db: -13.5, first: 2 }, r => skin(r, 82 * pick(r, .97, 1.03), { sec: 1.4, dec: .26, slap: 1300, hard: 1.7, drive: 2 }).biquad('low', 85, .7, -5).biquad('peak', 300, .6, 5).biquad('high', 2500, .7, 4));
inst('mus_tom', { roots: [0], rr: 4, db: -15.5, first: 3 }, r => spread(skin(r, 126 * pick(r, .95, 1.06), { sec: .9, dec: .14, slap: 1500, hard: 1, drive: 1.7 }), pick(r, -.35, .35)));
inst('mus_boom', { roots: [0], db: -14, first: 3 }, r => { const s = S(3.4, LO).tone(130, 41, .06, 1.1, .002, .6).tone(190, 73.4, .05, 1.2, .002, .4).add(S(1.5, LO).noise(r).bp(260, .4).env(.002, .16), 5).add(S(3, LO).noise(r).lp(180).env(.01, .6), 2.4).drive(2.4); return s; });
const steel = (r, f, n, dec) => [1, 1.483, 1.932, 2.546, 2.63, 3.39, 4.31, 5.16, 6.37].slice(0, n).map((k, i) => [f * k * pick(r, .99, 1.01), pow(.84, i), dec / (1 + i * .3)]);
inst('mus_clank', { roots: [0], rr: 4, db: -14.5, first: 2 }, r => spread(S(.8).modes(steel(r, pick(r, 390, 430), 9, .1), .45).add(S(.3).noise(r).bp(1700, .5).env(.0005, .045), 1.5).tone(230, 160, .02, .9, .001, .04).drive(2.2), pick(r, -.2, .2)));
inst('mus_tick', { roots: [0], rr: 6, db: -24, first: 1 }, r => { const f = pick(r, 2300, 4300); return spread(S(.12).add(S(.02).noise(r).hp(3000).env(.0002, .002), .8).modes([[f, .6, .014], [f * 1.51, .4, .01], [f * .52, .4, .012]]), pick(r, -.7, .7)); });
inst('mus_hat', { roots: [0], rr: 4, db: -21, first: 2 }, r => spread(S(.2).noise(r).hp(5200).bp(7800, .5).env(.001, .024), pick(r, -.4, .4)));
inst('mus_chuff', { roots: [0], rr: 3, db: -23, first: 1 }, r => spread(S(.45).noise(r).wah('bp', t => 2400 * exp(-t / .09) + 420, .8).env(.006, .06).add(S(.1).tone(150, 82, .012, 1, .001, .02), .9), pick(r, -.5, .5))); // piston exhaust
inst('mus_anvil', { roots: [62], db: -18, first: 3 }, (r, m) => spread(S(2.4).modes([[hz(m + 12), .8, .5], [hz(m + 12) * 1.506, .5, .32], [hz(m + 12) * 2.76, .5, .4], [hz(m + 12) * 4.07, .3, .2], [hz(m) * .5, .5, .12]]).add(S(.05).noise(r).hp(2000).env(.0002, .005), 1.2).drive(1.5), .15));
inst('mus_crash', { roots: [0], db: -16, first: 3 }, function* (r) { const out = []; for (let c = 0; c < 2; c++) { const s = S(4, MID).noise(r).hp(1500).sweep('lp', 14000, 2600, .5, .6).env(.002, .75); yield; s.modes(steel(r, 311, 9, 1.4), .1).modes(steel(r, 523, 7, 1), .07); out.push(s); yield; } return out; });
inst('mus_swell', { roots: [0], db: -18, first: 3 }, function* (r) { const out = []; for (let c = 0; c < 2; c++) { const s = S(1.9, MID).noise(r).wah('bp', t => 700 + 5200 * pow(t / 1.9, 3), .5); yield; s.modes(steel(r, 311, 6, 2.5), .02).shape(t => pow(t / 1.9, 3.2) * min(1, max(0, 1.9 - t) / .02)); out.push(s); yield; } return out; });
inst('mus_riser', { roots: [0], db: -19, first: 5 }, function* (r) { const T = 60 / 84 * 8, out = []; for (let c = 0; c < 2; c++) { const s = S(T, LO).saw(hz(50), .3, { ph: r(), f1: hz(68), tau: T * .8 }).saw(hz(50) * 1.01, .3, { ph: r(), f1: hz(67.6), tau: T * .8 }); yield; s.noise(r, .5).wah('bp', t => 300 + 3400 * pow(t / T, 2.2), .8).shape(t => pow(t / T, 1.8) * (.6 + .4 * sin(TAU * (2 * t + .9 * t * t))) * min(1, (T - t) / .03)); out.push(s); yield; } return out; });

/* ------------------------------------------------------------------ the score ------------------------------------------------------------------ */
// Drum lines: one character per sixteenth, 1-9 is how hard. Melodies: [bar, sixteenth, midi, length in sixteenths, loudness].
const vel = c => c === '.' || c === undefined ? 0 : +c / 9;
const line = notes => { const m = new Map(); for (const n of notes) { const k = n[0] * 16 + n[1]; (m.get(k) ?? m.set(k, []).get(k)).push(n); } return m; };
const each = (map, i, fn) => { const l = map.get(i); if (l) for (const n of l) fn(n[2], n[3], n[4] ?? .8); };
const up = (list, bars, semis = 0, g = 1) => list.map(([b, s, m, l, v = .8]) => [b + bars, s, m + semis, l, v * g]);

const MOTIF = [[0, 0, 62, 12, .85], [0, 12, 69, 4, .75], [1, 0, 70, 12, .9], [1, 12, 68, 4, .8], [2, 0, 69, 22, .85]]; // D A Bb G# A

// Menu, 72 bpm. Statement, answer, lift, then the statement again an octave down in the brass.
const MENU = {
  bpm: 72, bars: 16, level: 1,
  bass: [38, 34, 33, 33, 38, 41, 31, 33, 34, 36, 38, 41, 38, 34, 33, 33],
  pads: [[57, 62, 65], [58, 62, 65], [57, 62, 64], [57, 61, 64], [57, 62, 65], [57, 60, 65], [58, 62, 67], [57, 61, 67], [58, 62, 65], [55, 60, 64], [57, 62, 65], [57, 60, 65], [57, 62, 65], [58, 62, 65], [57, 62, 64], [55, 61, 64]],
  bell: line([...up(MOTIF, 0, 12), [3, 4, 76, 4, .4], [3, 8, 73, 8, .45], ...up(MOTIF.slice(0, 2), 4, 12), [5, 0, 84, 8, .8], [5, 8, 82, 4, .7], [5, 12, 81, 4, .7], [6, 0, 79, 16, .8], [7, 0, 77, 8, .7], [7, 8, 76, 8, .65],
    [8, 0, 86, 12, .75], [8, 12, 84, 4, .6], [9, 0, 88, 12, .8], [9, 12, 86, 4, .65], [10, 0, 89, 8, .85], [10, 8, 88, 4, .7], [10, 12, 84, 4, .65], [11, 0, 81, 16, .75], [13, 8, 89, 4, .35], [13, 12, 86, 4, .35], [14, 8, 88, 8, .35], [15, 8, 85, 8, .35]]),
  low: line([...up(MOTIF, 12, -12, 1.05)]),
};
// Build, 84 bpm. Warm ninths over a tresillo pulse; the machines play the percussion and get busier as the factory does.
const BUILD = {
  bpm: 84, bars: 16, level: 1,
  bass: [38, 38, 34, 34, 41, 41, 40, 40, 38, 38, 31, 31, 34, 34, 33, 33],
  pads: [[57, 60, 64, 65], 0, [57, 58, 62, 65], 0, [57, 60, 64, 67], 0, [55, 60, 62, 64], 0, [57, 60, 64, 65], 0, [58, 62, 65, 69], 0, [57, 60, 62, 65], 0, [57, 62, 64, 69], [57, 61, 64, 69]],
  pulse: ['7..4..5.6..4..5.', '7..4..5.6..45.4.'], degrees: [12, 0, 0, 12, 0, 0, 19, 0, 12, 0, 0, 12, 24, 0, 19, 0],
  tick: ['5..3..4.3..3.4..', '5..3..4.3.4.3.43', '5.33..4.3..354.3'], chuff: ['....6.......5...', '....6.....3.5...'], clank: ['................', '............4...', '................', '......3.....4..3'], drum: ['6.........3.....', '6.........3...2.', '6.....3...3.....', '6.........4.3.2.'],
  bell: line([[6, 0, 74, 12, .5], [6, 12, 81, 12, .45], [14, 0, 82, 12, .5], [14, 12, 80, 4, .45], [15, 0, 81, 16, .5], [2, 8, 77, 8, .28], [3, 0, 74, 8, .28], [10, 8, 77, 4, .3], [10, 12, 74, 4, .28], [11, 0, 70, 12, .3]]),
};
// Tension, 84 bpm: a D pedal, a pulse that will not sit still, and the last three notes of the motif climbing out of the floor.
const TENSION = {
  bpm: 84, bars: 8, level: 1, pulse: '8.5.6.5.7.5.6.56', heart: '9..6....8..5....', tick: ['....3.....3...3.', '4.3.4.3.4.3.4.33', '4343434343434343'],
  trem: [[69], 0, [69, 70], 0, [68, 69, 74], 0, [69, 70, 75], [69, 73, 76]], low: line([[2, 0, 46, 24, .6], [4, 0, 44, 24, .75], [6, 0, 45, 30, .95], [6, 8, 57, 22, .6]]),
};
// Assault, 126 bpm (build's tempo times 3:2). 32 bars: riff, motif in brass, riff again higher, then the lift that turns it round.
const RIFF = [0, , 0, 0, , 0, , 12, 0, , 0, 0, , 7, , 6], RIFF2 = [0, , 0, 0, , 0, 0, 12, , 0, 0, , 12, 7, , 6];
const ROOTS = [38, 38, 38, 38, 34, 34, 31, 33, 38, 38, 41, 41, 31, 31, 34, 33, 38, 38, 38, 38, 34, 34, 31, 33, 34, 34, 36, 36, 38, 38, 32, 33];
const TRI = { 38: [50, 57, 62, 65], 34: [46, 53, 58, 62], 31: [43, 50, 58, 62], 33: [45, 52, 57, 61], 41: [53, 57, 60, 65], 36: [48, 55, 60, 64], 32: [44, 53, 59, 62], 39: [51, 55, 58, 63], 29: [41, 48, 56, 60], 37: [49, 53, 56, 61], 35: [47, 53, 56, 62] };
const ASSAULT = {
  bpm: 126, bars: 32, level: 1,
  taiko: ['9..5..7.9..5.77.', '9..5..7.9.6.9.7.', '9..5..7.9..5.77.', '9..7..9.7.9.7979'], fill: '9.7.9.779977997.', tom: ['..4..4....4..4.4', '..4..4..4.4..455'], clank: ['....8.......8...', '....8.......8..4'], hat: ['5.3.5.3.5.3.5.35', '5333533353335335'],
  stab: [[0, 6], [], [0, 6, 12], [], [0], [6, 12], [0, 8], [0, 4, 8, 12]], arp: [0, 2, 1, 2, 3, 2, 1, 2, 0, 2, 1, 2, 3, 2, 3, 1],
  lead: line([...up(MOTIF, 8, 0, 1.1), [12, 0, 67, 12, .85], [12, 12, 74, 4, .8], [13, 0, 75, 12, .95], [13, 12, 73, 4, .85], [14, 0, 74, 16, .95], [15, 0, 73, 8, .85], [15, 8, 69, 8, .8],
    [24, 0, 62, 8, .7], [24, 8, 65, 8, .75], [25, 0, 70, 16, .8], [26, 0, 64, 8, .8], [26, 8, 67, 8, .8], [27, 0, 72, 16, .85], [28, 0, 74, 12, .95], [28, 12, 77, 4, .85], [29, 0, 76, 8, .95], [29, 8, 74, 8, .85], [30, 0, 74, 16, .95], [31, 0, 73, 14, 1]]),
};
// Boss, 100 bpm felt at 50. The motif as a machine the size of a building; answered a third up; a double-time grind; then both at once.
const BOSS = {
  bpm: 100, bars: 16, level: 1, bass: [[38, 38], [34, 32], [33, 33], [33, 33], [41, 41], [37, 35], [36, 36], [36, 36], [38, 38], [39, 39], [38, 38], [32, 32], [38, 34], [33, 33], [34, 32], [33, 33]],
  taiko: ['9.....7.9..7....', '9.....7.9..7..77', '9.....7.9..7....', '9..7..9.7.9.9777'], grind: '9.779.779.779977', clank: ['........9.......', '........9.....5.'], hat: '4.3.4.3.4.3.4.33',
  low: line([[0, 0, 38, 8, 1], [0, 8, 45, 8, .9], [1, 0, 46, 8, 1], [1, 8, 44, 8, .95], [2, 0, 45, 24, 1], [4, 0, 41, 8, 1], [4, 8, 48, 8, .9], [5, 0, 49, 8, 1], [5, 8, 47, 8, .95], [6, 0, 48, 24, 1],
    [12, 0, 50, 4, 1], [12, 4, 57, 4, .9], [12, 8, 58, 4, 1], [12, 12, 56, 4, .95], [13, 0, 57, 14, 1], [14, 0, 58, 4, 1], [14, 4, 57, 4, .9], [14, 8, 56, 8, 1], [15, 0, 57, 14, 1]]),
  high: line([[12, 0, 62, 8, .8], [12, 8, 65, 8, .8], [13, 0, 64, 16, .85], [14, 0, 65, 8, .85], [14, 8, 62, 8, .8], [15, 0, 61, 14, .9]]), stab: [[0, 6, 12], [0, 6, 10], [0, 6, 12], [0, 4, 8, 12]],
};
// Afterwards, 60 bpm: the motif with nobody left to finish it.
const OVER = { bpm: 60, bars: 8, level: 1, bass: [38, 38, 34, 34, 31, 31, 33, 33], pads: [[57, 62, 65], 0, [58, 62, 65], 0, [55, 58, 62], 0, [57, 62, 64], 0], bell: line([[0, 0, 74, 12, .55], [0, 12, 81, 4, .45], [1, 0, 82, 14, .5], [4, 0, 79, 12, .45], [4, 12, 74, 4, .4], [5, 0, 70, 16, .45], [6, 0, 69, 16, .45]]) };

const CUES = {
  menu: { ...MENU, play(b, s, i, t, M) {
    if (!s) { M.hold('mus_drone', 38, t, M.bar, .5, 'pad', 1.2); for (const m of this.pads[b]) M.hold('mus_pad', m, t, M.bar, .55, 'pad', .9); M.hold('mus_pad', this.bass[b], t, M.bar, .8, 'pad', .5); }
    each(this.bell, i, (m, l, v) => { M.note('mus_bell', m, t, 0, v, 'lead'); if (b > 7 && b < 12) M.note('mus_bell', m - 12, t, 0, v * .4, 'lead'); }); each(this.low, i, (m, l, v) => { M.note('mus_brass', m, t, l * M.s, v * .8, 'brass'); M.note('mus_brass', m - 12, t, l * M.s, v * .7, 'brass'); });
    if (s === 0 && !(b & 1)) M.hit('mus_taiko', t, b < 8 ? .4 : .62, 'drum'); if (s === 8 && b % 4 === 3) M.hit('mus_taiko', t, .35, 'drum'); if (b === 15 && s > 7 && !(s & 1)) M.hit('mus_taiko', t, .25 + (s - 8) * .06, 'drum');
    if (b > 3) { const v = vel('3.....2...3..2..'[s]); if (v) M.hit('mus_tick', t, v * 1.6, 'perc'); if (s === 12 && b % 4 === 3) M.hit('mus_clank', t, .2, 'perc'); if (s === 4 && b & 1) M.hit('mus_chuff', t, .55, 'perc'); }
    if (b > 7 && !(s & 1)) { const p = this.pads[b]; M.note('mus_spic', p[[0, 1, 2, 1][(s >> 1) & 3]] + (b > 9 && b < 12 ? 12 : 0), t, 0, (.3 + (b - 8) * .025) * (s % 4 ? .7 : 1), 'str'); }
    if (b === 7 && s === 0) M.hit('mus_swell', t + M.bar - 1.9, .3, 'fx'); if (b === 12 && !s) M.hit('mus_boom', t, .34, 'drum');
  } },
  build: { ...BUILD, play(b, s, i, t, M) {
    const w = M.work, p = this.pads[b], full = b >= 8;
    if (!s) { if (p) { const two = this.pads[b + 1] === 0 ? 2 : 1; for (const m of p) M.hold('mus_pad', m, t, M.bar * two, .5, 'pad', 1); M.hold('mus_pad', this.bass[b], t, M.bar * two, .75, 'pad', .7); } }
    const v = vel(this.pulse[b & 1][s]); if (v && (full || b % 4 > 1 || s < 8)) M.note('mus_pulse', this.bass[b] + this.degrees[s], t, 0, v * .8, 'bass');
    const k = vel(this.tick[w > .55 ? 2 : w > .2 ? 1 : 0][s]); if (k && b > 0) M.hit('mus_tick', t, k * (.9 + w * .6), 'perc'); const c = vel(this.chuff[b & 1][s]); if (c && b > 1) M.hit('mus_chuff', t, c * (.7 + w * .5), 'perc');
    const q = vel(this.clank[b & 3][s]); if (q && (w > .3 || full)) M.hit('mus_clank', t, q * (.35 + w * .35), 'perc'); const d = vel(this.drum[b & 3][s]); if (d) M.hit('mus_taiko', t, d * (.42 + w * .25), 'drum');
    if (w > .45 && s % 4 === 2) M.hit('mus_hat', t, .45 + w * .3, 'perc'); each(this.bell, i, (m, l, v) => M.note('mus_bell', m, t, 0, v, 'lead'));
    if (full && b < 14 && s % 4 === 2 && p !== undefined) { const c4 = this.pads[b] || this.pads[b - 1]; M.note('mus_spic', c4[(s >> 2) % c4.length], t, 0, .2 + w * .1, 'str'); }
  } },
  tension: { ...TENSION, play(b, s, i, t, M) {
    if (!s) { M.hold('mus_drone', 38, t, M.bar, .85, 'pad', .6); if (this.trem[b]) for (const m of this.trem[b]) M.hold('mus_trem', m, t, M.bar * (this.trem[b + 1] === 0 ? 2 : 1), .5 + b * .07, 'str', 1); if (b === 6) M.hit('mus_riser', t, .8, 'fx'); }
    const v = vel(this.pulse[s]); if (v) M.note('mus_pulse', (s % 8 === 6 && b & 1 ? 39 : 38) + (b > 3 && s % 4 === 0 ? 12 : 0), t, 0, v * (.7 + b * .04), 'bass');
    const h = vel(this.heart[s]); if (h) M.hit('mus_taiko', t, h * (.45 + b * .04), 'drum'); const k = vel(this.tick[b < 2 ? 0 : b < 5 ? 1 : 2][s]); if (k) M.hit('mus_tick', t, k * (1 + b * .1), 'perc');
    each(this.low, i, (m, l, v) => M.note('mus_brass', m, t, l * M.s, v, 'brass')); if (s === 12 && b % 4 === 3) M.hit('mus_clank', t, .5, 'perc'); if (b === 7 && s > 7) M.hit('mus_tom', t, .3 + (s - 8) * .07, 'drum');
  } },
  assault: { ...ASSAULT, play(b, s, i, t, M) {
    const I = M.intensity, root = ROOTS[b], tri = TRI[root], sec = b >> 3, q = b & 7, lift = sec === 3, last = q === 7;
    if (!s) { M.hold('mus_drone', root + 12, t, M.bar, .4, 'pad', .1); if (q === 0) { M.hit('mus_boom', t, .55 + I * .25, 'drum'); if (b) M.hit('mus_crash', t, .5, 'fx'); } if (last) M.hit('mus_swell', t + M.bar - 1.9, .5, 'fx');
      if (lift || I > .72) for (const m of [tri[1], tri[2], tri[3]]) M.hold('mus_choir', m, t, M.bar, lift ? .6 : .4, 'choir', .12); }
    const r = (I > .5 && b & 1 ? RIFF2 : RIFF)[s]; if (r !== undefined && !(lift && q < 4 && s % 4)) M.note('mus_bass', root + r, t, M.s * .92, s % 4 ? .72 : .92, 'bass');
    const d = vel((last ? this.fill : this.taiko[b & 3])[s]); if (d && (I > .12 || d > .7)) M.hit('mus_taiko', t, d * .85, 'drum'); if (I > .28 || last) { const v = vel(this.tom[b & 1][s]); if (v) M.hit('mus_tom', t, v * (.8 + I * .5), 'drum'); }
    if (I > .2) { const v = vel(this.clank[b & 1][s]); if (v) M.hit('mus_clank', t, v * (.45 + I * .35), 'perc'); } const h = vel(this.hat[I > .6 ? 1 : 0][s]); if (h && I > .1) M.hit('mus_hat', t, h * 1.5, 'perc');
    if (I > .16 || lift) M.note('mus_spic', tri[this.arp[s]] + (sec > 1 ? 12 : 0) + (tri[0] < 50 && sec < 2 ? 12 : 0), t, 0, (s % 4 ? .55 : .85) * (.6 + I * .5), 'str');
    if (sec !== 1 && this.stab[q].includes(s) && (I > .22 || q === 0)) for (const m of [tri[0], tri[1], tri[2], tri[3]]) M.note('mus_stab', m, t, M.s * (s === 0 ? 3 : 1.7), (s ? .62 : .8) * (.55 + I * .45), 'brass');
    if (I > .3 || lift) each(this.lead, i, (m, l, v) => { M.note('mus_brass', m, t, l * M.s, v * .8, 'brass'); M.note('mus_brass', m - 12, t, l * M.s, v * .8, 'brass'); });
  } },
  boss: { ...BOSS, play(b, s, i, t, M) {
    const half = s < 8 ? 0 : 1, root = this.bass[b][half], tri = TRI[root], grind = b > 7 && b < 12, end = b > 11, I = max(.45, M.intensity);
    if (!s) { M.hold('mus_drone', 50, t, M.bar, .55, 'pad', .1); if (!(b & 3)) { M.hit('mus_crash', t, .7, 'fx'); M.hit('mus_boom', t, .9, 'drum'); } else if (!grind) M.hit('mus_boom', t, .45, 'drum'); if (b % 4 === 3) { M.hit('mus_swell', t + M.bar - 1.9, .7, 'fx'); M.hit('mus_anvil', t, .7, 'perc'); } }
    if ((s === 0 || s === 8) && tri && !grind) for (const m of [tri[1], tri[2]]) M.hold('mus_choir', m, t, M.bar / 2, .55 + (end ? .25 : 0), 'choir', .15);
    each(this.low, i, (m, l, v) => { M.note('mus_brass', m, t, l * M.s, v, 'brass'); M.note('mus_brass', m + (end ? -12 : 12), t, l * M.s, v * .62, 'brass'); }); each(this.high, i, (m, l, v) => M.note('mus_brass', m, t, l * M.s, v * .7, 'brass'));
    if (grind) { const r = RIFF2[s]; if (r !== undefined) M.note('mus_bass', root + r, t, M.s * .95, s % 4 ? .75 : .95, 'bass'); if (this.stab[b & 3].includes(s)) for (const m of tri) M.note('mus_stab', m, t, M.s * 2, .72, 'brass'); if (s % 4 === 2) M.hit('mus_tom', t, .5, 'drum'); }
    else if (!(s & 1)) M.note('mus_bass', root, t, M.s * 1.7, s % 8 ? .6 : .9, 'bass');
    const d = vel((grind ? this.grind : this.taiko[b & 3])[s]); if (d) M.hit('mus_taiko', t, d, 'drum'); const c = vel(this.clank[b & 1][s]); if (c) { M.hit('mus_clank', t, c * .8, 'perc'); if (b & 1) M.hit('mus_anvil', t, .4, 'perc'); }
    const h = vel(this.hat[s]); if (h && I > .5) M.hit('mus_hat', t, h * 1.5, 'perc'); if ((end || grind) && tri) M.note('mus_spic', tri[ASSAULT.arp[s]] + 12, t, 0, s % 4 ? .5 : .75, 'str');
    if (b === 0 && !s) M.hold('mus_trem', 69, t, M.bar * 2, .5, 'str', .4); if (b === 4 && !s) M.hold('mus_trem', 72, t, M.bar * 2, .5, 'str', .4);
  } },
  over: { ...OVER, play(b, s, i, t, M) { if (!s) { M.hold('mus_drone', 38, t, M.bar, 1, 'pad', .8); if (this.pads[b]) for (const m of [...this.pads[b], this.bass[b]]) M.hold('mus_pad', m, t, M.bar * 2, .6, 'pad', .7); if (b % 4 === 0) M.hit('mus_taiko', t, .35, 'drum'); } each(this.bell, i, (m, l, v) => M.note('mus_bell', m, t, 0, v, 'lead')); } },
};
// Stings: a few bars at their own tempo that sit between two cues.
const STINGS = {
  clear: { bpm: 84, bars: 2, play(b, s, i, t, M) { // Bb, C, then D major: the only major third in the game
    const ch = (ns, len, v) => { for (const m of ns) M.note('mus_brass', m, t, len * M.s, v, 'brass'); };
    if (i === 0) { ch([34, 46, 53, 58, 62], 7.5, .7); M.hit('mus_boom', t, .6, 'drum'); M.hit('mus_crash', t, .5, 'fx'); M.hit('mus_taiko', t, .9, 'drum'); } if (i === 6) M.hit('mus_taiko', t, .6, 'drum');
    if (i === 8) { ch([36, 48, 55, 60, 64], 7.5, .78); M.hit('mus_taiko', t, .8, 'drum'); } if (i > 11 && i < 16) M.hit('mus_tom', t, .45 + (i - 12) * .15, 'drum');
    if (i === 16) { ch([38, 50, 57, 62, 66, 69], 13, .9); M.hit('mus_boom', t, .85, 'drum'); M.hit('mus_crash', t, .8, 'fx'); M.hit('mus_taiko', t, 1, 'drum'); M.hit('mus_anvil', t, .5, 'perc'); }
    const k = { 0: 74, 4: 77, 8: 76, 12: 79, 16: 78, 18: 81, 20: 86, 24: 90 }[i]; if (k) M.note('mus_bell', k, t, 0, .7, 'lead');
  } },
  over: { bpm: 60, bars: 3, play(b, s, i, t, M) { // the motif backwards into the ground
    if (i === 0) { M.hit('mus_boom', t, 1, 'drum'); M.hit('mus_crash', t, .7, 'fx'); for (const m of [45, 57, 52]) M.note('mus_brass', m, t, 7, 1, 'brass'); M.hit('mus_taiko', t, 1, 'drum'); } if (i === 8) for (const m of [44, 56, 53]) M.note('mus_brass', m, t, 7.5 * M.s, .85, 'brass');
    if (i === 16) { for (const m of [46, 58, 50]) M.note('mus_brass', m, t, 7.5 * M.s, .8, 'brass'); M.hit('mus_taiko', t, .6, 'drum'); } if (i === 24) for (const m of [45, 57]) M.note('mus_brass', m, t, 7.5 * M.s, .7, 'brass');
    if (i === 32) { for (const m of [38, 50, 33]) M.note('mus_brass', m, t, 17 * M.s, .9, 'brass'); M.hit('mus_boom', t, .8, 'drum'); M.hit('mus_taiko', t, .7, 'drum'); M.note('mus_bell', 74, t, 0, .5, 'lead'); }
  } },
};
// How cues are entered: the grid they wait for in the outgoing cue (sixteenths), how the old one leaves, and an entrance hit.
const ENTER = { menu: { grid: 16, fade: 1.2 }, build: { grid: 16, fade: 1.1 }, tension: { grid: 16, fade: .5 }, assault: { grid: 4, fade: .1, hit: true }, boss: { grid: 4, fade: .15, hit: true }, over: { grid: 4, fade: 1.6 } };
const LAYERS = { pad: [1, .25], bass: [.9, .04], drum: [1, .22], perc: [.9, .18], str: [.85, .3], brass: [.95, .32], choir: [.9, .45], lead: [1, .5], fx: [.8, .4] }; // level, reverb send
export const NEEDS = { menu: ['mus_pad', 'mus_drone', 'mus_bell'], build: ['mus_pad', 'mus_pulse', 'mus_tick'], tension: ['mus_drone', 'mus_pulse', 'mus_taiko'], assault: ['mus_taiko', 'mus_bass', 'mus_boom'], boss: ['mus_taiko', 'mus_brass', 'mus_boom'], over: ['mus_pad', 'mus_bell'] };
export const LEVEL = { menu: 1.35, build: 1.05, tension: .95, assault: .56, boss: .58, over: .95, clear: .72 }; // cue faders, set from measured loudness

/* ------------------------------------------------------------------ the player ------------------------------------------------------------------ */
export function createMusic({ ctx, out, rev, get, rng = Math.random, ahead = .22 }) {
  let run = null, queued = null, group = null, live = 0; const last = {}, dying = [];
  const makeGroup = (at, level) => { // one set of layer faders per cue, so a cue can leave as a whole
    const g = ctx.createGain(), w = ctx.createGain(), L = {}; g.gain.setValueAtTime(level, at); w.gain.setValueAtTime(level, at); g.connect(out); if (rev) w.connect(rev);
    for (const k in LAYERS) { const a = ctx.createGain(); a.gain.value = LAYERS[k][0]; a.connect(g); if (rev) { const b = ctx.createGain(); b.gain.value = LAYERS[k][1]; a.connect(b); b.connect(w); } L[k] = a; } return { g, w, L };
  };
  const leave = (gr, at, fade) => { if (!gr) return; for (const n of [gr.g, gr.w]) n.gain.setTargetAtTime(0, at, fade); dying.push({ gr, at: at + fade * 9 + .5 }); };
  const M = {
    cue: null, intensity: 0, work: 0, bar: 0, s: 0, log: null, get voices() { return live; }, get step() { return run && { cue: run.name, bar: run.i >> 4, step: run.i & 15, t: run.t }; },
    // One note. len 0 lets the sample ring out.
    note(name, midi, t, len, v, layer) {
      const b = get(name); if (!b || v <= 0) return; const { roots, rr } = b.def; let k = 0; for (let i = 1; i < roots.length; i++) if (abs(roots[i] - midi) < abs(roots[k] - midi)) k = i; if (rr > 1) k += roots.length * floor(rng() * rr);
      if (!b.bufs[k]) return; M.voice(b, k, midi ? pow(2, (midi - roots[k % roots.length]) / 12) : 1, t, len, v * (.95 + rng() * .1), layer, 0);
    },
    hit(name, t, v, layer) { const b = get(name); if (!b || v <= 0) return; let k = floor(rng() * b.def.v); if (k === last[name]) k = (k + 1) % b.def.v; last[name] = k; if (b.bufs[k]) M.voice(b, k, 1, max(t, 0), 0, v, layer, 0); },
    // Sustained loop with a soft attack that overlaps the next one
    hold(name, midi, t, len, v, layer, att = .5) { const b = get(name); if (!b) return; const { roots } = b.def; let k = 0; for (let i = 1; i < roots.length; i++) if (abs(roots[i] - midi) < abs(roots[k] - midi)) k = i; if (b.bufs[k]) M.voice(b, k, pow(2, (midi - roots[k]) / 12), t, len, v, layer, att); },
    voice(b, k, rate, t, len, v, layer, att) {
      const src = ctx.createBufferSource(), g = ctx.createGain(), p = g.gain, lv = v * b.gains[k]; t = max(t, ctx.currentTime + .004); p.value = 0; src.buffer = b.bufs[k]; // silent until t: the default gain of 1 would leak one sample of a loop that starts mid-wave
      src.playbackRate.value = rate; src.connect(g); g.connect(run.group.L[layer]);
      if (M.log) M.log.push({ name: b.def.name, t, cue: run.name, layer, v });
      if (b.def.loop) { src.loop = true; p.setValueAtTime(0, t); p.linearRampToValueAtTime(lv, t + att); const end = t + len + att * .25; p.setValueAtTime(lv, max(end, t + att)); p.setTargetAtTime(0, max(end, t + att), .12 + att * .28); src.start(t, rng() * src.buffer.duration * .9); src.stop(end + 1 + att * 2.4); }
      else { p.setValueAtTime(lv, t); src.start(t); if (len && len < src.buffer.duration / rate) { p.setTargetAtTime(0, t + len, .045); src.stop(t + len + .4); } }
      live++; src.onended = () => { live--; g.disconnect(); };
    },
    // Ask for a cue; it enters on the next musical boundary. sting plays in between.
    set(name, { sting = null, now = false } = {}) {
      if (!CUES[name] && name) return; if (M.cue === name && !sting) return; M.cue = name;
      if (!run && !queued) { queued = name ? { name, sting, at: ctx.currentTime + .08, wait: ctx.currentTime + 5 } : null; return; }
      const E = ENTER[name] ?? { grid: 4, fade: .6 }; let at = ctx.currentTime + .08; if (run && !now) { const i = ceil(run.i / E.grid) * E.grid; at = run.t + (i - run.i) * run.s; }
      queued = { name, sting, at, wait: at };
    },
    stop() { M.cue = null; if (group) leave(group, ctx.currentTime, .2); run = null; group = null; queued = null; },
    start(def, name, at, next = null) { const from = group; group = makeGroup(at, LEVEL[name] * (def.level ?? 1)); if (from) leave(from, at, next ? .12 : ENTER[name].fade); run = { def, name, i: 0, t: at, s: 60 / def.bpm / 4, group, next }; M.s = run.s; M.bar = run.s * 16; },
    enter(q) {
      if (q.sting && STINGS[q.sting]) M.start(STINGS[q.sting], q.sting, q.at, q.name); else if (q.name) { M.start(CUES[q.name], q.name, q.at); if (ENTER[q.name].hit) { M.hit('mus_boom', q.at, .9, 'drum'); M.hit('mus_crash', q.at, .8, 'fx'); for (const m of [38, 50, 57]) M.note('mus_stab', m, q.at, .5, .9, 'brass'); } } else M.stop();
    },
    update() {
      const now = ctx.currentTime;
      for (let i = dying.length - 1; i >= 0; i--) if (dying[i].at < now) { const { gr } = dying[i]; gr.g.disconnect(); gr.w.disconnect(); dying.splice(i, 1); }
      if (queued && !run) { const need = NEEDS[queued.sting ? 'assault' : queued.name] ?? []; if (now < queued.wait && need.some(n => !get(n))) { queued.at = now + .08; return; } const q = queued; queued = null; q.at = max(q.at, now + .05); M.enter(q); }
      if (!run) return;
      if (run.t < now - .05) { const skip = ceil((now + .03 - run.t) / run.s); run.i += skip; run.t += skip * run.s; } // the tab slept: rejoin on the grid rather than play a pile-up
      while (run && run.t < now + ahead) {
        if (queued && run.t >= queued.at - 1e-4) { const q = queued; queued = null; q.at = run.t; M.enter(q); if (!run) return; }
        const { def } = run, total = def.bars * 16;
        if (run.i >= total) { if (run.next) { M.start(CUES[run.next], run.next, run.t); continue; } run.i %= total; }
        const i = run.i, r = run; def.play(i >> 4, i & 15, i, run.t, M); r.i++; r.t += r.s;
      }
    },
  };
  return M;
}
