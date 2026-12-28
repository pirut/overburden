// OVERBURDEN: sound synthesis. Pure sample math with no Web Audio in it, so it renders the same in a browser and in node.
//   Strip          a mono work buffer with chainable generators, filters and shapers
//   define()       registers a sound: mix options + a function that renders one variation
//   SOUNDS         name → definition (music.js adds its instruments to the same table)
//   render()       generator: renders one variation, yields between slices so nobody has to block a frame
//   space()        impulse responses: pit, canyon, forest, open ground, and a hall for the score
export const SR = 44100;
const { sin, cos, tan, exp, pow, min, max, abs, sqrt, floor, round, ceil, tanh, PI } = Math, TAU = PI * 2;
export const hz = m => 440 * pow(2, (m - 69) / 12);

export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

/* ------------------------------------------------------------------ work buffer ------------------------------------------------------------------ */
// A strip made with loop = true is circular: whatever runs off the end lands at the start, oscillators snap to whole cycles and
// filters run once round to settle before they write. The seam is therefore exact, with no crossfade.
export class Strip {
  constructor(sec, sr = SR, loop = false) { this.sr = sr; this.n = max(8, round(sec * sr)); this.d = new Float32Array(this.n); this.loop = loop; }
  fit(f) { return this.loop ? max(1, round(f * this.n / this.sr)) * this.sr / this.n : f; }
  noise(r, g = 1) { const d = this.d, k = g * 4.656612873e-10; let x = (r() * 4294967295 | 0) || 1; for (let i = 0; i < d.length; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; d[i] += x * k; } return this; }
  // Sine whose pitch falls (or climbs) from f0 to f1 with time constant tau, amplitude attack a then decay dec
  tone(f0, f1 = f0, tau = .03, g = 1, a = .001, dec = .1, at = 0, ph = 0) {
    const { d, sr } = this, kd = exp(-1 / (dec * sr)), kf = exp(-1 / (tau * sr)), na = max(1, a * sr), w = TAU / sr; let f = f0 - f1, e = g, p = ph;
    for (let i = floor(at * sr), k = 0; i < d.length; i++, k++) { d[i] += sin(p) * (k < na ? e * k / na : e); p += w * (f1 + f); f *= kf; if (k >= na) { e *= kd; if (abs(e) < 1e-5) break; } }
    return this;
  }
  // Steady sine for loops and beds, with optional whole-cycle tremolo
  hum(f, g = 1, am = 0, amF = 1, ph = 0) { // both sines are rotating phasors: no trig in the loop
    const { d, sr } = this, w = TAU * this.fit(f) / sr, v = TAU * this.fit(amF) / sr, c = cos(w), s = sin(w), vc = cos(v), vs = sin(v); let x = sin(ph), y = cos(ph), a = cos(ph), b = sin(ph);
    for (let i = 0; i < d.length; i++) { d[i] += x * g * (1 - am * (.5 + .5 * a)); const nx = x * c + y * s; y = y * c - x * s; x = nx; const na = a * vc - b * vs; b = b * vc + a * vs; a = na; } return this;
  }
  // Band-limited saw (or square) with a slow pitch wobble in cents
  saw(f, g = 1, { ph = 0, wob = 0, wobF = 5, f1 = 0, tau = .1, square = false } = {}) {
    const { d, sr } = this, base = this.fit(f) / sr, w = TAU * this.fit(wobF) / sr, kf = f1 ? exp(-32 / (tau * sr)) : 1; let p = ph - floor(ph), dt = base, glide = f1 ? base - f1 / sr : 0; const end = f1 / sr;
    const blep = t => t < dt ? (t /= dt, t + t - t * t - 1) : t > 1 - dt ? (t = (t - 1) / dt, t * t + t + t + 1) : 0;
    for (let i = 0; i < d.length; i++) {
      if (!(i & 31)) { if (f1) { dt = end + glide; glide *= kf; } if (wob) dt = (f1 ? dt : base) * (1 + wob * .000578 * sin(w * i)); }
      let v = 2 * p - 1 - blep(p); if (square) { let q = p + .5; if (q >= 1) q -= 1; v -= 2 * q - 1 - blep(q); }
      d[i] += v * g; p += dt; if (p >= 1) p -= 1;
    }
    return this;
  }
  // Two-operator FM. fc glides to f1 over tau; the index dies with time constant di.
  fm(fc, ratio, idx, g = 1, a = .001, dec = .2, { f1 = fc, tau = .05, di = dec * .6, at = 0, ph = 0 } = {}) {
    const { d, sr } = this, kd = exp(-1 / (dec * sr)), ki = exp(-1 / (di * sr)), kf = exp(-1 / (tau * sr)), na = max(1, a * sr), w = TAU / sr; let f = fc - f1, e = g, I = idx, p = ph, q = 0;
    for (let i = floor(at * sr), k = 0; i < d.length; i++, k++) { d[i] += sin(p + I * sin(q)) * (k < na ? e * k / na : e); const s = w * (f1 + f); p += s; q += s * ratio; f *= kf; I *= ki; if (k >= na) { e *= kd; if (abs(e) < 1e-5) break; } }
    return this;
  }
  // Struck metal: a sum of decaying partials [freq, amp, decay]
  modes(list, g = 1, at = 0) {
    const { d, sr, n, loop } = this, i0 = floor(at * sr);
    for (const [f, a, dec] of list) {
      if (f > sr * .46) continue; const w = TAU * f / sr, R = exp(-1 / (dec * sr)), c = 2 * R * cos(w), R2 = R * R, len = min(ceil(dec * sr * 7), loop ? n : n - i0); let y1 = 0, y2 = -sin(w) / R * a * g;
      for (let k = 0, i = i0; k < len; k++, i++) { d[i >= n ? i - n : i] += y1; const y = c * y1 - R2 * y2; y2 = y1; y1 = y; }
    }
    return this;
  }
  env(a, dec, hold = 0) { const { d, sr } = this, na = max(1, a * sr), nh = na + hold * sr, k = exp(-1 / (dec * sr)); let e = 1; for (let i = 0; i < d.length; i++) { if (i < na) d[i] *= i / na; else { if (i > nh) e *= k; d[i] *= e; } } return this; }
  // Multiply by fn(t in seconds, phase 0..1), evaluated every 32 samples and interpolated
  shape(fn) { const { d, sr, n } = this; let a = fn(0, 0); for (let i = 0; i < n; i += 32) { const e = min(n, i + 32), b = fn(e / sr, e / n), s = (b - a) / (e - i); for (let k = i; k < e; k++) { d[k] *= a; a += s; } a = b; } return this; }
  gain(g) { const d = this.d; for (let i = 0; i < d.length; i++) d[i] *= g; return this; }
  norm(p = 1) { let k = 1e-9; for (const x of this.d) { const a = abs(x); if (a > k) k = a; } return this.gain(p / k); }
  drive(k, bias = 0) { const d = this.d, o = tanh(bias), g = 1 / tanh(k + abs(bias)); for (let i = 0; i < d.length; i++) { const x = d[i]; if (x !== 0 || bias) d[i] = (tanh(x * k + bias) - o) * g; } return this; }
  add(s, g = 1, at = 0) { const d = this.d, e = s.d ?? s, n = d.length, i0 = max(0, round(at * this.sr)), len = this.loop ? e.length : min(e.length, n - i0); for (let k = 0, i = i0 % n; k < len; k++) { d[i] += e[k] * g; if (++i >= n) i = 0; } return this; }
  biquad(type, f, q = .707, db = 0) {
    const { d, sr } = this, w = TAU * min(f, sr * .48) / sr, cw = cos(w), al = sin(w) / (2 * q), A = pow(10, db / 40); let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b1 = 1 - cw; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
    else if (type === 'hp') { b1 = -1 - cw; b0 = b2 = -b1 / 2; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
    else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
    else if (type === 'peak') { b0 = 1 + al * A; b1 = a1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; }
    else { const s = 2 * sqrt(A) * al, k = type === 'high' ? 1 : -1; b0 = A * (A + 1 + k * (A - 1) * cw + s); b1 = -2 * k * A * (A - 1 + k * (A + 1) * cw); b2 = A * (A + 1 + k * (A - 1) * cw - s); a0 = A + 1 - k * (A - 1) * cw + s; a1 = 2 * k * (A - 1 - k * (A + 1) * cw); a2 = A + 1 - k * (A - 1) * cw - s; }
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0; let z1 = 0, z2 = 0;
    if (this.loop) for (let i = 0; i < d.length; i++) { const x = d[i], y = b0 * x + z1; z1 = b1 * x - a1 * y + z2; z2 = b2 * x - a2 * y; }
    for (let i = 0; i < d.length; i++) { const x = d[i], y = b0 * x + z1; z1 = b1 * x - a1 * y + z2; z2 = b2 * x - a2 * y; d[i] = y; }
    return this;
  }
  lp(f, q) { return this.biquad('lp', f, q); }
  hp(f, q) { return this.biquad('hp', f, q); }
  bp(f, q) { return this.biquad('bp', f, q); }
  // State-variable filter whose cutoff follows fn(t, phase). type 'lp' | 'bp' | 'hp'. Circular strips need fn periodic in phase.
  wah(type, fn, q = .8) {
    const { d, sr, n, loop } = this, k = 1 / q; let s1 = 0, s2 = 0;
    for (let pass = loop ? 0 : 1; pass < 2; pass++) for (let i = 0; i < n; i += 16) {
      const g = tan(PI * min(.46, max(15, fn(i / sr, i / n)) / sr)), a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2, e = min(n, i + 16);
      for (let j = i; j < e; j++) { const x = d[j], v3 = x - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2; if (pass) d[j] = type === 'lp' ? v2 : type === 'bp' ? v1 * k : x - k * v1 - v2; }
    }
    return this;
  }
  sweep(type, f0, f1, tau, q) { return this.wah(type, t => f1 + (f0 - f1) * exp(-t / tau), q); }
}
const S = (sec, sr, loop) => new Strip(sec, sr, loop);

/* ------------------------------------------------------------------ building blocks ------------------------------------------------------------------ */
const vary = (r, a) => 1 + (r() * 2 - 1) * a, pick = (r, a, b) => a + r() * (b - a);
// Shock wave of a bullet passing: an N-shaped pulse, T seconds long
const nwave = (T, sr = SR) => { const s = S(T * 1.6 + .0008, sr), m = max(3, T * sr); for (let i = 0; i < s.n; i++) s.d[i] = i < m ? 1 - 2 * i / m : -exp(-(i - m) / (m * .12)); s.d[0] = .5; return s; };
// Muzzle or bomb blast: Friedlander pressure curve, positive phase T
const blast = (T, sr = SR) => { const s = S(T * 9, sr); for (let i = 0; i < s.n; i++) { const t = i / sr / T; s.d[i] = (1 - t) * exp(-1.1 * t); } s.d[0] *= .4; return s; };
const PLATE = [1, 1.506, 2.094, 2.717, 3.391, 4.18, 5.27, 6.61];
const plate = (r, f, n = 6, dec = .1, tilt = .75) => PLATE.slice(0, n).map((k, i) => [f * k * vary(r, .035), pow(tilt, i) * vary(r, .3), dec / (1 + i * .55)]);
const bell = (f, dec = .5, g = 1) => [[f, g, dec], [f * 2.003, g * .42, dec * .6], [f * 2.76, g * .3, dec * .35], [f * 5.4, g * .14, dec * .14]];
// Small mechanical contact: a hard tick on a resonant part
const click = (r, f = 2500, dec = .009, sr = SR) => S(max(.03, dec * 7), sr).noise(r, .5).hp(f * .5).env(.0001, .0016).modes(plate(r, f, 5, dec, .8), .55);
const thud = (f0, f1, dec, sr = SR) => S(dec * 7, sr).tone(f0, f1, dec * .35, 1, .0012, dec);
const puff = (r, sec, type, f0, f1, tau, a, dec, q = .8, sr = SR) => S(sec, sr).noise(r).sweep(type, f0, f1, tau, q).env(a, dec);
// Scatter of tiny bright contacts: gravel, glass, spent parts
function scatter(out, r, n, t0, t1, f0, f1, g, { dec = .012, metal = .5, fall = 2 } = {}) {
  for (let i = 0; i < n; i++) { const at = t0 + (t1 - t0) * pow(r(), 1.6), f = pick(r, f0, f1), a = g * pow(r(), 1.5) * exp(-fall * (at - t0) / (t1 - t0)); if (r() < metal) out.modes(plate(r, f, 3, dec * pick(r, .6, 2.2)), a, at); else out.add(S(.02, out.sr).noise(r).bp(f, 1.4).env(.0004, dec * .4), a * 2, at); }
  return out;
}
// Servo motor: a buzzy glide through a resonant housing
const servo = (r, sec, f0, f1, tau = sec * .5, sr = SR) => S(sec, sr).saw(f0, .5, { f1, tau }).saw(f0 * 2.02, .22, { f1: f1 * 2.02, tau, square: true }).noise(r, .08).bp(1500, .7).shape(t => min(1, t / .012) * min(1, max(0, sec - t) / .03));
const hiss = (r, sec, f = 4200, dec = sec * .3, sr = SR) => S(sec, sr).noise(r).bp(f, .6).hp(1400).env(.006, dec);

// Outdoor tail: the pit answers. Broadband wash that darkens as it dies, plus discrete slaps off the far walls. Returns [left, right].
function* pitTail(r, sec, { f0 = 3200, f1 = 260, dec = sec / 5, slaps = [], g = 1, low = .7, sr = 32000 }) {
  const out = [];
  for (let c = 0; c < 2; c++) {
    const T = S(sec, sr), ph = r() * 6.28, rate = pick(r, 2.2, 3.6); T.noise(r).sweep('lp', f0, f1 * 1.5, dec * 1.7, .6); yield;
    T.env(.05, dec).shape(t => 1 + .35 * sin(ph + t * rate * 6.28) * min(1, t * 3));
    if (low) { const L = S(sec, sr).noise(r); L.lp(210, .7).lp(330, .7).env(.05, dec * 1.2); T.add(L, low * 2.4); } yield;
    for (const [at, a, f] of slaps) { const w = at * vary(r, .04) + (c ? .006 : 0), k = a * pick(r, .7, 1.05); T.add(S(.32, sr).noise(r).lp(f, .8).env(.003, .05), k * 1.7, w).add(S(.3, sr).tone(210, 95, .03, 1, .004, .05), k * .5, w); }
    out.push(T); yield;
  }
  for (const T of out) T.norm(g); // g is the tail's peak against a full-scale shot
  return out;
}
const wide = (mono, pair, g = 1) => pair.map(p => { const o = S(max(mono.n, p.n) / mono.sr, mono.sr); o.add(mono).add(p, g); return o; });

/* Guns. Every shot is: pressure blast + supersonic crack + bright snap, a saturated body, a pitch-dropping thump, hot gas, then moving parts.
   Two layers go on after the saturation so it cannot flatten them: `top`, a millisecond of raw crack that gives the attack its edge, and `bass`, a clean sub-thump [from, to, glide, level, decay]. */
function shot(r, o) {
  const sr = o.sr ?? SR, s = S(o.len, sr), j = vary(r, .05);
  s.add(blast(o.blastT * vary(r, .08), sr), o.blast);
  if (o.crack) { s.add(nwave(o.crackT * vary(r, .1), sr), o.crack, .0004); if (o.crack2) s.add(nwave(o.crackT * 1.2, sr), o.crack2, .0065 * vary(r, .15)); }
  s.add(S(o.snapD * 7, sr).noise(r).hp(o.snapF).env(.0001, o.snapD * vary(r, .15)), o.snap);
  s.add(S(o.bodyD * 6.5, sr).noise(r).bp(o.bodyF * vary(r, .08), o.bodyQ ?? .7).env(.0005, o.bodyD).gain(3).drive(2), o.body);
  if (o.low) s.add(S(o.lowD * 6.5, sr).noise(r).lp(o.lowF, .9).env(.001, o.lowD).gain(4).drive(1.6), o.low);
  s.tone(o.thump[0] * j, o.thump[1] * j, o.thump[2], o.thump[3], .0008, o.thump[4]);
  if (o.gas) s.add(puff(r, o.gasD * 6, 'lp', o.gasF, 620, o.gasD * .8, .002, o.gasD, .7, sr), o.gas);
  s.drive(o.drive).biquad('low', 95, .7, o.sub ?? -5).biquad('peak', o.punch ?? 480, .55, 6);
  if (o.top || o.bass) s.norm();
  if (o.bass) s.tone(o.bass[0] * j, o.bass[1] * j, o.bass[2], o.bass[3], .002, o.bass[4]);
  if (o.top) s.add(nwave((o.crackT ?? .0003) * .8, sr), o.top).add(S(.02, sr).noise(r).hp(o.topF ?? 3600).env(.0001, .0011), o.top * 1.5);
  for (const [at, f, g, dec] of o.mech ?? []) s.add(click(r, f * vary(r, .06), dec ?? .009, sr), g, at * vary(r, .08));
  return s.hp(o.bass ? 28 : 34).norm();
}
const GUN = {
  sidekick: { len: .3, blastT: .0009, blast: .8, crackT: .00026, crack: .75, snapF: 3000, snapD: .0055, snap: 1.05, bodyF: 1250, bodyD: .02, body: 1.3, thump: [310, 118, .011, .9, .034], gas: .32, gasF: 9000, gasD: .028, drive: 2, top: .55, bass: [135, 74, .016, .34, .026], mech: [[.024, 3300, .3], [.052, 2350, .3, .013]] },
  kestrel: { len: .3, blastT: .0014, blast: 1, crackT: .00033, crack: 1, snapF: 2500, snapD: .0068, snap: 1.05, bodyF: 780, bodyD: .029, body: 1.25, low: .7, lowF: 300, lowD: .034, thump: [225, 74, .017, 1.45, .055], gas: .42, gasF: 7600, gasD: .042, drive: 2.5, top: .6, bass: [104, 54, .022, .5, .042], mech: [[.02, 2750, .24], [.046, 1750, .26, .015]] },
  wasp: { len: .24, blastT: .001, blast: .85, crackT: .00028, crack: .7, snapF: 2800, snapD: .0052, snap: 1, bodyF: 1080, bodyD: .02, body: 1.35, low: .4, lowF: 330, lowD: .022, thump: [275, 104, .012, 1.05, .034], gas: .3, gasF: 7800, gasD: .026, drive: 2.2, top: .5, bass: [124, 70, .016, .36, .026], mech: [[.018, 3000, .32], [.038, 2050, .32, .013]] },
  brute: { len: .8, blastT: .0046, blast: 1.5, crackT: .0005, crack: .55, snapF: 1700, snapD: .012, snap: .95, bodyF: 430, bodyD: .08, bodyQ: .5, body: 1.35, low: 1.1, lowF: 240, lowD: .1, thump: [175, 52, .034, 1.9, .15], gas: .65, gasF: 4600, gasD: .11, drive: 3.1, top: .55, topF: 2600, bass: [90, 42, .045, .42, .12], mech: [[.05, 1500, .1, .02]] },
  longbow: { len: .8, blastT: .003, blast: 1.3, crackT: .00052, crack: 1.7, crack2: 1.1, snapF: 2300, snapD: .011, snap: 1.35, bodyF: 620, bodyD: .055, body: 1.3, low: 1, lowF: 250, lowD: .08, thump: [195, 54, .028, 1.8, .13], gas: .6, gasF: 8200, gasD: .08, drive: 2.9, top: .9, topF: 2900, bass: [94, 39, .05, .44, .15], mech: [[.035, 1700, .12, .025]] },
  hailstorm: { len: .36, blastT: .0019, blast: 1.2, crackT: .0004, crack: 1, snapF: 2100, snapD: .008, snap: 1, bodyF: 600, bodyD: .036, bodyQ: .65, body: 1.4, low: .9, lowF: 280, lowD: .04, thump: [205, 64, .018, 1.6, .058], gas: .42, gasF: 6000, gasD: .045, drive: 2.8, punch: 520, top: .55, topF: 3000, bass: [104, 52, .024, .4, .045], mech: [[.018, 1450, .3, .02], [.042, 2500, .22, .01], [.058, 980, .22, .026]] },
  hail: { len: .06, blastT: .0011, blast: 1, crackT: .0003, crack: .9, snapF: 2600, snapD: .0036, snap: .9, bodyF: 820, bodyD: .008, body: 1, thump: [230, 105, .008, 1.1, .012], drive: 2.3, mech: [[.012, 2900, .2, .006]] },
  turret: { len: .32, blastT: .0021, blast: 1.1, crack: 0, snapF: 1900, snapD: .006, snap: .5, bodyF: 520, bodyD: .034, bodyQ: .9, body: 1.25, low: .7, lowF: 260, lowD: .03, thump: [172, 84, .014, 1.3, .045], gas: .2, gasF: 4200, gasD: .035, drive: 2.3, mech: [[.032, 980, .4, .024], [.07, 720, .22, .02]] },
  foe_smg: { len: .16, blastT: .0008, blast: .7, crackT: .00024, crack: .6, snapF: 3300, snapD: .0035, snap: .8, bodyF: 1300, bodyD: .012, bodyQ: 1, body: 1.4, thump: [290, 170, .009, .55, .016], drive: 2, punch: 1350, sub: -12, mech: [[.018, 3500, .3, .007], [.036, 2600, .16, .008]] },
  foe_rifle: { len: .26, blastT: .0014, blast: .9, crackT: .0004, crack: 1.1, snapF: 2000, snapD: .008, snap: 1, bodyF: 1000, bodyD: .021, bodyQ: .9, body: 1.6, thump: [235, 140, .012, .7, .026], gas: .35, gasF: 6000, gasD: .035, drive: 2.6, punch: 1080, sub: -10, mech: [[.034, 1450, .3, .02]] },
  foe_lmg: { len: .3, blastT: .002, blast: 1.1, crackT: .00042, crack: .9, snapF: 1800, snapD: .009, snap: .8, bodyF: 640, bodyD: .034, bodyQ: .8, body: 1.6, low: .4, lowF: 330, lowD: .03, thump: [190, 100, .015, 1, .04], gas: .3, gasF: 4800, gasD: .04, drive: 2.7, punch: 720, sub: -7, mech: [[.038, 900, .42, .03], [.074, 1300, .26, .016]] },
  foe_marksman: { len: .6, blastT: .0026, blast: 1, crackT: .0005, crack: .5, snapF: 1700, snapD: .012, snap: .7, bodyF: 560, bodyD: .05, body: 1.4, low: .7, lowF: 240, lowD: .07, thump: [170, 66, .026, 1.2, .1], gas: .5, gasF: 5200, gasD: .07, drive: 2.6, punch: 620, sub: -6 },
  mounted_mg: { len: .42, blastT: .0025, blast: 1.2, crackT: .00045, crack: 1.1, snapF: 1900, snapD: .009, snap: .9, bodyF: 520, bodyD: .042, bodyQ: .7, body: 1.5, low: .8, lowF: 270, lowD: .045, thump: [195, 66, .018, 1.6, .062], gas: .4, gasF: 5600, gasD: .05, drive: 2.8, punch: 560, sub: -4, mech: [[.034, 1050, .3, .026], [.068, 780, .2, .02]] },
  autocannon: { len: .7, blastT: .0044, blast: 1.5, crackT: .0006, crack: .8, snapF: 1500, snapD: .013, snap: .8, bodyF: 360, bodyD: .08, bodyQ: .55, body: 1.5, low: 1.2, lowF: 220, lowD: .09, thump: [150, 46, .034, 2.1, .14], gas: .5, gasF: 4200, gasD: .09, drive: 3.2, punch: 400, sub: -3, mech: [[.07, 620, .22, .045], [.125, 860, .14, .03]] },
  tank_cannon: { len: 1.9, blastT: .011, blast: 1.7, crackT: .0009, crack: 1.5, crack2: .8, snapF: 1300, snapD: .022, snap: 1.2, bodyF: 260, bodyD: .19, bodyQ: .42, body: 1.5, low: 1.7, lowF: 170, lowD: .28, thump: [128, 33, .07, 2.4, .4], gas: .8, gasF: 5200, gasD: .24, drive: 3.6, punch: 330, sub: -2, mech: [[.34, 420, .05, .09]] },
  dredge: { len: 1.4, blastT: .007, blast: 1.6, crackT: .0007, crack: .5, snapF: 1200, snapD: .02, snap: .7, bodyF: 300, bodyD: .16, bodyQ: .45, body: 1.5, low: 1.5, lowF: 190, lowD: .2, thump: [140, 42, .055, 2.1, .28], gas: .7, gasF: 3400, gasD: .22, drive: 3.4 },
};
function* gunWith(r, id, tail) { yield; const s = shot(r, { ...GUN[id], sr: 32000 }); yield; return wide(s, yield* pitTail(r, tail.sec, tail)); } // long stereo buffers live at 32 kHz

// Explosions. size 1 = hand grenade.
function* boom(r, { size = 1, sec = 2, crack = 1, metal = .3, debris = 26, drive = 2.8, zap = 0, sr = 32000 }) {
  const k = pow(size, .5), s = S(sec, sr);
  s.add(blast(.0045 * k, sr), 1.6).add(nwave(.0007 * k, sr), crack).add(S(.12, sr).noise(r).hp(1400).env(.0002, .014 * k), crack);
  s.tone(150 / pow(k, .7), 38 / pow(k, .3), .05 * k, 2, .0015, .2 * k); yield; s.add(S(min(sec, .8 * k), sr).noise(r).bp(620 / pow(k, .5), .45).env(.0008, .1 * k).gain(3).drive(2.4), 1.15); yield;
  s.add(puff(r, min(sec, .9 * k), 'lp', 7200 / k, 520 / pow(k, .5), .1 * k, .001, .15 * k, .7, sr), 1.35); s.add(S(min(sec, 1.4 * k), sr).noise(r).lp(170 / k, .9).lp(260, .7).env(.004, .26 * k), 6); s.drive(drive).biquad('low', 70, .7, -4).biquad('peak', 300, .5, 5); yield;
  if (zap) for (let i = 0; i < zap; i++) s.add(S(.05, sr).noise(r).bp(pick(r, 1800, 5200), 2).env(.0003, pick(r, .003, .012)), pick(r, .3, .9), .03 + r() * .5);
  scatter(s, r, debris, .09 * k, min(sec * .85, 1.3 * k), 900, 5200, .55, { metal, dec: .024, fall: 1.5 }); yield;
  const p = yield* pitTail(r, sec, { f0: 2200 / k, f1: 170, dec: sec / 5.2, slaps: [[.21 * k, .6, 1500], [.47 * k, .4, 900], [.86, .25, 620]], g: .56, low: .9, sr });
  return wide(s.hp(24).norm(), p);
}

/* ------------------------------------------------------------------ the table ------------------------------------------------------------------ */
// v variations · db loudness target (short-term, weighted) · bus sfx|bed|ui · pri 0..10 · ref/far metres · rev reverb send ·
// cap max at once · gap min seconds between starts · vary random pitch · duck how hard it pushes music down · own = your gun, kept clear of the other effects · loop ·
// first = render order, 1 soonest · lazy = only rendered once something asks for it (far biomes, the boss)
export const SOUNDS = {};
export const BASE = { v: 1, db: -20, bus: 'sfx', pri: 5, ref: 6, far: 110, rev: .25, cap: 6, gap: .012, vary: .03, duck: 0, loop: false, first: 5 };
export function define(name, opts, fn) { SOUNDS[name] = { ...BASE, ...opts, name, fn }; }
const loop = (name, opts, fn) => define(name, { v: 1, loop: true, bus: 'bed', pri: 3, vary: 0, cap: 4, gap: 0, ...opts }, fn);
const ui = (name, opts, fn) => define(name, { bus: 'ui', pri: 9, rev: 0, vary: 0, first: 1, ...opts }, fn);

/* -- player guns -- */
const mine = { own: true, gun: true, pri: 9, rev: .3, ref: 9, far: 190, first: 2 }, echo = { own: true, pri: 6, rev: .3, ref: 9, far: 190, first: 3, cap: 2, gap: .07, vary: .05 };
define('sidekick', { ...mine, v: 5, db: -14, cap: 4, duck: .22, vary: .035 }, r => shot(r, GUN.sidekick));
define('kestrel', { ...mine, v: 5, db: -13.3, cap: 5, duck: .28, vary: .03 }, r => shot(r, GUN.kestrel));
define('wasp', { ...mine, v: 6, db: -14.2, cap: 6, duck: .24, vary: .03 }, r => shot(r, GUN.wasp));
define('kestrel_tail', { ...mine, v: 3, db: -21, pri: 6, cap: 2, gap: .07, vary: .05, rev: .3 }, r => pitTail(r, 1.35, { f0: 3400, f1: 300, dec: .2, slaps: [[.11, .5, 1900], [.25, .4, 1300], [.46, .22, 800]], low: .9 }));
define('sidekick_tail', { ...echo, v: 2, db: -26 }, r => pitTail(r, .8, { f0: 3600, f1: 420, dec: .11, slaps: [[.14, .5, 1700], [.29, .3, 1000]], low: .3 }));
define('brute', { ...mine, v: 4, db: -8, cap: 3, duck: .5, vary: .03 }, r => shot(r, { ...GUN.brute, sr: 32000 }));
define('brute_tail', { ...echo, v: 2, db: -18 }, r => pitTail(r, 1.9, { f0: 2500, f1: 210, dec: .33, slaps: [[.17, .7, 1300], [.36, .5, 850], [.66, .3, 560]], low: 1 }));
define('longbow', { ...mine, v: 3, db: -7.5, cap: 3, duck: .6, vary: .02, far: 260 }, r => shot(r, { ...GUN.longbow, sr: 32000 }));
define('longbow_tail', { ...echo, v: 2, db: -16.5, far: 260 }, r => pitTail(r, 2.8, { f0: 3300, f1: 230, dec: .52, slaps: [[.19, .9, 2300], [.41, .75, 1500], [.72, .5, 1000], [1.12, .3, 700]], low: .85 }));
define('hailstorm', { ...mine, v: 6, db: -11, cap: 6, duck: .32, vary: .03 }, r => shot(r, GUN.hailstorm));
// The first hard surface answering: a cluster of early slaps, played from where that surface is. Only heard close to walls.
define('gun_slap', { ...echo, v: 4, db: -20, cap: 3, gap: .06, vary: .08, ref: 12, far: 60, rev: .25, first: 3 }, r => { const s = S(.42, 32000); for (let i = 0; i < 9; i++) { const at = i ? .006 + pow(r(), 1.4) * .13 : 0; s.add(S(.04, 32000).noise(r).bp(pick(r, 900, 2600), .7).env(.0006, pick(r, .004, .011)), pick(r, .5, 1) * exp(-at / .06), at); } return s.add(S(.4, 32000).noise(r).sweep('lp', 2600, 420, .07, .7).env(.004, .055), .6).tone(190, 105, .02, .4, .002, .03); });
define('anvil', { ...mine, v: 2, db: -9.5, cap: 2, duck: .5 }, function* (r) {
  const s = S(1.5, 32000); s.add(blast(.006, 32000), 1.1).tone(155, 56, .04, 1.9, .001, .13).add(S(.5, 32000).noise(r).bp(420, .5).env(.001, .075).gain(3).drive(2), 1.4).drive(2.5).biquad('low', 90, .7, -4); yield;
  s.add(S(1.4, 32000).noise(r).wah('bp', t => 420 + 2300 * exp(-pow((t - .12) / .12, 2)) + 500 * exp(-t * 3), .8).shape(t => min(1, t / .05) * exp(-max(0, t - .1) / .26)), 1.7).add(hiss(r, 1.2, 5200, .2, 32000), .5); yield;
  s.add(click(r, 900, .03, 32000), .35, .012); return wide(s.hp(28), yield* pitTail(r, 1.7, { f0: 2200, f1: 200, dec: .28, slaps: [[.2, .4, 1100], [.45, .22, 700]], g: .34 }));
});
// A suppressed shot is mostly the gun itself: a short breath of gas, the bolt, and nothing coming back from the hills.
define('supp', { ...mine, v: 5, db: -20, cap: 5, duck: .05, vary: .05, far: 60, ref: 5 }, r => S(.26).add(S(.12).noise(r).bp(1100, .5).env(.0006, .016).gain(2.4), 1.1).add(S(.2).noise(r).lp(520).env(.001, .03).gain(3), .9).add(thud(190, 92, .014), .7).add(click(r, 2300, .012), .55, .012).add(click(r, 1500, .016), .5, .034).add(S(.2).noise(r).hp(3200).env(.004, .045), .14).drive(1.3));
define('stork', { ...mine, v: 2, db: -12, cap: 2, duck: .3 }, function* (r) { const s = S(.9, 32000).tone(210, 66, .05, 1.8, .001, .12).add(S(.5, 32000).noise(r).bp(260, .8).env(.002, .07).gain(3), 1.3).add(blast(.003, 32000), .5).modes([[118, 1, .16], [236, .5, .1], [402, .3, .07]], .9).drive(1.9); yield; return wide(s.hp(30), yield* pitTail(r, 1.1, { f0: 1300, f1: 180, dec: .2, slaps: [[.2, .3, 700]], g: .22 })); });
define('heron', { ...mine, v: 2, db: -10, cap: 2, duck: .45 }, function* (r) { // it is thrown out first, then the motor lights
  const s = S(1.9, 32000).tone(150, 70, .04, 1.3, .001, .09).add(S(.3, 32000).noise(r).bp(520, .6).env(.001, .05).gain(2.6), 1.1).drive(1.8); yield; s.add(S(1.6, 32000).noise(r).wah('bp', t => 700 + 2600 * min(1, t / .5), .7).shape(t => min(1, t / .06) * exp(-max(0, t - .2) / .42)), 1.6, .25).add(blast(.004, 32000), .8, .25).add(S(1.5, 32000).noise(r).lp(260).shape(t => min(1, t / .05) * exp(-t / .5)), 1.2, .26); yield; return wide(s.hp(28), yield* pitTail(r, 1.8, { f0: 2000, f1: 200, dec: .3, slaps: [[.3, .3, 900]], g: .28 })); });
const foley = { v: 3, db: -25, pri: 7, rev: .04, cap: 3, vary: .04, first: 3 };
define('lock_beep', { ...foley, v: 1, db: -25, gap: .05 }, r => S(.07).hum(1480, .5, 0, 0).hum(2960, .12, 0, 0).shape(t => min(1, t / .003) * (t < .045 ? 1 : exp(-(t - .045) / .006))));
define('lock_on', { ...foley, v: 1, db: -21, gap: .2 }, r => S(.7).hum(2090, .5, 0, 0).hum(4180, .12, 0, 0).shape(t => min(1, t / .004) * (t < .62 ? .75 + .25 * sin(t * 220) : exp(-(t - .62) / .02))));
define('lock_none', { ...foley, v: 1, db: -24, gap: .2 }, r => S(.2).hum(420, .6, 0, 0).hum(840, .2, 0, 0).shape(t => min(1, t / .004) * (t % .1 < .06 ? 1 : 0)));
define('nv_on', { ...foley, v: 1, db: -26 }, r => S(1.1).add(click(r, 1700, .014), .9).add(thud(320, 180, .01), .5, .01).add(S(1).fm(900, 1, .2, .16, .2, 1.2, { f1: 5200, tau: .28 }), .3, .06).add(S(.9).noise(r).hp(5200).shape(t => min(1, t / .2) * exp(-t / .3)), .12, .08));
define('nv_off', { ...foley, v: 1, db: -27 }, r => S(.5).add(click(r, 1400, .014), .9).add(S(.45).fm(3800, 1, .2, .14, .004, .4, { f1: 500, tau: .1 }), .3, .02));
loop('hail_fire', { lazy: true, own: true, bus: 'sfx', pri: 9, db: -11.5, rev: .2, ref: 9, far: 190, first: 3 }, r => { // 14 shots in 0.6 s = 1400 rpm
  const L = S(.6, SR, true); for (let i = 0; i < 14; i++) L.add(shot(r, GUN.hail), pick(r, .86, 1), i * .6 / 14 + (r() - .5) * .0016);
  return L.add(S(.6, SR, true).noise(r).bp(2100, .8).shape((t, p) => .55 + .45 * cos(p * 28 * PI)), .14).add(S(.6, SR, true).noise(r).lp(170, .8), .3).drive(1.15);
});
loop('hail_spin', { lazy: true, bus: 'sfx', pri: 8, db: -23, rev: .05, first: 3 }, r => { const L = S(.5, SR, true); L.saw(212, .4, { wob: 6, wobF: 4 }).saw(636, .2).hum(1272, .3).hum(1906, .16, .4, 18).hum(3180, .06, .5, 36); return L.add(S(.5, SR, true).noise(r).bp(3000, .7), .2).lp(5200).drive(1.2); });
define('hail_tail', { ...mine, v: 2, db: -16, cap: 2 }, r => pitTail(r, 1.8, { f0: 3600, f1: 260, dec: .28, slaps: [[.1, .6, 2000], [.22, .5, 1400], [.4, .35, 900], [.7, .2, 600]], low: 1.1 }));

/* -- weapon handling -- */
define('mag_rel', { ...foley, db: -25 }, r => S(.09).add(click(r, 2700, .008), 1).add(click(r, 1500, .012), .5, .006)); // the catch, before anything moves
define('mag_out', { ...foley, db: -22 }, r => S(.26).add(click(r, 1350, .015), .9).add(S(.2).noise(r).bp(2300, .8).shape(t => min(1, t / .012) * exp(-t / .045)), .8, .004).modes(plate(r, 620, 5, .028, .8), .28, .002).add(thud(170, 105, .016), .6, .004));
define('mag_grab', { ...foley, db: -29 }, r => S(.26).add(S(.22).noise(r).bp(1000, .6).shape(t => exp(-pow((t - .07) / .045, 2)) * min(1, t / .01)), 1).add(click(r, 1900, .01), .45, .1).add(click(r, 1500, .012), .35, .135)); // pouch flap, rounds shifting
define('mag_guide', { ...foley, db: -27 }, r => S(.13).add(click(r, 2100, .008), .6).add(S(.11).noise(r).bp(2100, 1).shape(t => min(1, t / .012) * min(1, max(0, .1 - t) / .02) * (.4 + 6 * t)), 1));
define('mag_in', { ...foley, db: -19 }, r => S(.24).add(thud(215, 104, .018), 1).add(S(.06).noise(r).bp(620, .6).env(.0004, .01), 4.2).drive(1.9).add(click(r, 1250, .018), .9).add(click(r, 2900, .009), .6, .012).modes(plate(r, 540, 5, .03, .8), .22)); // seats on the first sample
define('mag_drop', { ...foley, v: 4, db: -24, pri: 5, ref: 3.5, far: 26, rev: .12, vary: .07 }, r => { const s = S(.7); let at = 0, a = 1, gap = pick(r, .1, .14); for (let i = 0; i < 4; i++) { s.add(click(r, pick(r, 900, 1500), .018), a, at).modes(plate(r, pick(r, 480, 640), 5, .035, .8), a * .35, at).add(thud(190, 110, .014), a * .7, at); at += gap; gap *= .62; a *= .5; } return s; });
define('mag_drop_soft', { ...foley, v: 3, db: -27, pri: 4, ref: 3, far: 20, vary: .08 }, r => S(.22).add(thud(150, 80, .022), 1).add(S(.12).noise(r).bp(900, .6).env(.001, .018), 1.4).add(click(r, 1100, .014), .25, .004));
define('mag_tap', { ...foley, db: -21 }, r => S(.18).add(thud(240, 125, .014), .9).add(S(.06).noise(r).bp(780, .6).env(.0004, .009), 3.4).drive(1.6).add(click(r, 1700, .01), .55).add(click(r, 2600, .007), .3, .014)); // palm on the base plate
define('rack_back', { ...foley, db: -21 }, r => S(.3).add(click(r, 2300, .008), .45).add(S(.13).noise(r).bp(2900, 1).shape(t => min(1, t / .02) * min(1, max(0, .115 - t) / .012) * (.5 + 5 * t)), .75).add(click(r, 1450, .02), 1, .112).add(thud(220, 130, .014), .7, .112));
define('bolt', { ...foley, db: -18 }, r => S(.3).add(S(.03).noise(r).hp(2400).env(.0001, .0022), .9).add(thud(255, 126, .014), .9).add(S(.05).noise(r).bp(760, .7).env(.0003, .007), 3).drive(1.7).add(click(r, 1500, .022), 1).add(click(r, 3300, .012), .6, .009).modes(plate(r, 760, 6, .05, .8), .3)); // let go: it slams on the first sample
define('slide_rack', { ...foley, db: -18.5 }, r => S(.26).add(S(.03).noise(r).hp(2800).env(.0001, .002), .9).add(thud(290, 150, .012), .9).drive(1.5).add(click(r, 2200, .016), 1).add(click(r, 3700, .009), .6, .008).modes(plate(r, 1180, 5, .035, .8), .28));
define('pump', { ...foley, v: 4, db: -17.5 }, r => S(.5).add(S(.1).noise(r).bp(1500, .8).shape(t => min(1, t / .012) * min(1, max(0, .085 - t) / .01) * (.5 + 7 * t)), .8).add(thud(195, 98, .018), .9, .08).add(S(.06).noise(r).bp(560, .6).env(.0004, .01), 3.2, .08).add(S(.1).noise(r).bp(2000, .8).shape(t => min(1, t / .012) * min(1, max(0, .08 - t) / .01) * (.5 + 7 * t)), .8, .172).add(thud(230, 110, .018), 1, .252).add(S(.06).noise(r).bp(680, .6).env(.0004, .01), 3.8, .252).drive(1.5).add(click(r, 1050, .026), 1, .08).add(click(r, 1350, .024), 1.2, .252).add(click(r, 2700, .01), .5, .262)); // back stop at 80 ms, home at 252: viewmodel.js moves the fore-end on the same clock
define('longbolt', { ...foley, v: 3, db: -17.5 }, r => S(.6).add(click(r, 1900, .016), .9).add(S(.12).noise(r).bp(2600, 1).shape(t => min(1, t / .02) * min(1, max(0, .11 - t) / .01) * (.5 + 5 * t)), .7, .022).add(thud(190, 100, .02), .9, .132).add(S(.1).noise(r).bp(2300, 1).shape(t => min(1, t / .02) * min(1, max(0, .09 - t) / .01) * (.5 + 6 * t)), .7, .175).add(thud(205, 92, .026), 1.3, .265).drive(1.5).add(click(r, 1150, .03), 1, .132).add(click(r, 1300, .026), 1.1, .265).add(click(r, 2300, .013), .9, .335).add(click(r, 1500, .014), .6, .34)); // up, back, home, down
define('shell_grab', { ...foley, v: 4, db: -31 }, r => S(.14).add(S(.12).noise(r).bp(1400, .8).shape(t => exp(-pow((t - .03) / .02, 2)) * min(1, t / .006)), 1).add(click(r, 1700, .008), .5, .03));
define('shell_in', { ...foley, v: 5, db: -19.5 }, r => S(.22).add(S(.03).noise(r).bp(1700, 1).env(.002, .007), .7).add(thud(230, 116, .02), 1.1, .006).drive(1.4).add(click(r, 850, .022), 1, .006).add(click(r, 2500, .01), .7, .02));
define('belt_in', { ...foley, v: 2, db: -22 }, r => { const s = S(.75); for (let i = 0; i < 9; i++) s.add(click(r, pick(r, 1700, 2800), .012), pick(r, .35, .7), .02 + i * .052 * vary(r, .1)); return s.add(click(r, 800, .035), 1.1, .56).add(thud(150, 80, .03), 1.1, .56); });
define('lid', { ...foley, v: 2, db: -21 }, r => S(.4).modes(plate(r, 520, 6, .05), .5).add(click(r, 1100, .03), 1).add(thud(160, 90, .025), .9));
define('rocket_in', { ...foley, v: 2, db: -21 }, r => S(.7).add(S(.35).noise(r).bp(900, .9).shape(t => min(1, t / .12) * exp(-max(0, t - .12) / .06)), .8).add(thud(140, 70, .04), 1.2, .3).add(click(r, 640, .045), 1, .3).add(click(r, 1700, .015), .7, .42));
define('dry', { ...foley, v: 3, db: -21, gap: .1 }, r => S(.11).add(click(r, 2900, .008), 1).add(click(r, 1600, .012), .7, .009).add(thud(300, 190, .007), .5));
// The spring is nearly at the top of the magazine: a hollow tick under each of the last rounds, played higher and louder as they go. The final one lets the action lock open.
define('last_click', { ...foley, own: true, v: 3, db: -23, cap: 3, gap: .02, vary: .012, first: 2 }, r => S(.16).add(S(.01).noise(r).hp(3800).env(.0001, .0009), .7).modes([[1980, .8, .016], [2960, 1, .022], [4410, .6, .014], [6150, .3, .008]], .8, .001));
define('last_ping', { ...foley, own: true, v: 2, db: -19, cap: 2, gap: .05, vary: .01, first: 2 }, r => S(.55).add(thud(260, 150, .012), .7, .012).add(click(r, 1900, .014), .9, .012).modes([[2960, .8, .11], [4405, .7, .075], [5980, .4, .045], [7900, .2, .025]], .55, .014));
define('holster', { ...foley, db: -29 }, r => S(.26).add(S(.24).noise(r).bp(900, .7).shape(t => exp(-pow((t - .07) / .05, 2)) * min(1, t / .012)), 1).add(click(r, 1300, .012), .25, .11));
define('switch', { ...foley, v: 4, db: -23.5 }, r => S(.4).add(S(.24).noise(r).bp(1150, .7).shape(t => min(1, t / .03) * exp(-max(0, t - .04) / .05)), .75).add(click(r, 1500, .014), .5, .05).add(thud(210, 120, .018), .8, .135).add(click(r, 1250, .02), .9, .135).add(click(r, 2500, .011), .6, .15).modes(plate(r, 690, 5, .03, .8), .18, .137)); // sling, then the stock and fore-end landing in the hands
define('ads_in', { ...foley, v: 3, db: -30, pri: 4 }, r => S(.16).add(S(.15).noise(r).bp(1700, .7).shape(t => min(1, t / .04) * exp(-max(0, t - .04) / .03)), 1).add(click(r, 2600, .006), .3, .07));
define('ads_out', { ...foley, v: 3, db: -32, pri: 4 }, r => S(.15).noise(r).bp(1250, .7).shape(t => min(1, t / .03) * exp(-max(0, t - .03) / .03)));
define('swing', { ...foley, v: 4, db: -18, first: 4 }, r => { const s = S(.34).noise(r).wah('bp', t => 380 + 2100 * exp(-pow((t - .125) / .05, 2)), 1.5).shape(t => exp(-pow((t - .125) / (t < .125 ? .055 : .035), 2)) * min(1, t / .02)); return s.add(S(.34).noise(r).wah('bp', t => 220 + 520 * exp(-pow((t - .115) / .07, 2)), .8).shape(t => exp(-pow((t - .12) / .06, 2)) * min(1, t / .02)), .9).add(S(.12).noise(r).bp(1300, .7).env(.01, .02), .25); }); // sleeve, arm, blade: loudest 125 ms in, which is when it connects
define('melee_wall', { ...foley, db: -15, pri: 9, duck: .12, first: 4 }, r => S(.5).add(blast(.002), .7).add(thud(260, 120, .016), .9).add(S(.03).noise(r).hp(1800).env(.0001, .003), 1).drive(2).modes(plate(r, 940, 7, .12, .86), .55).add(click(r, 2100, .02), .5, .03));
define('melee_hit', { ...foley, db: -13, pri: 9, duck: .2, first: 4 }, r => S(.5).add(blast(.003), 1).tone(190, 82, .018, 1.1, .001, .05).add(S(.2).noise(r).bp(760, .5).env(.0004, .028).gain(3).drive(2), 1.6).drive(2.4).modes(plate(r, 430, 7, .09), .6));
define('pin', { ...foley, v: 2, db: -24 }, r => S(.3).modes(plate(r, 3600, 4, .03), .5).add(click(r, 4300, .02), .7, .02).add(click(r, 2100, .014), .8, .12).modes([[5200, .3, .06], [6900, .2, .04]], .7, .13));
define('throw', { ...foley, v: 2, db: -26 }, r => S(.3).noise(r).wah('bp', t => 300 + 900 * exp(-pow((t - .09) / .06, 2)), .9).shape(t => exp(-pow((t - .1) / .05, 2)) * min(1, t / .02)));
define('tink', { ...foley, v: 4, db: -18, ref: 4, far: 60, rev: .25, gap: .03 }, r => S(.3).add(click(r, pick(r, 2300, 2900), .03), .8).modes(plate(r, pick(r, 1700, 2100), 6, .06, .85), .7).add(thud(240, 160, .01), .5));
define('casing', { v: 5, db: -32, pri: 1, ref: 3, far: 14, rev: .1, cap: 4, gap: .07, vary: .09, first: 5 }, r => { const s = S(.5), f = pick(r, 4300, 5600); let at = 0, gap = pick(r, .07, .12), a = 1; for (let i = 0; i < 5; i++) { s.modes([[f * vary(r, .02), .6, .035], [f * 1.53, .5, .025], [f * 2.31, .3, .015]], a, at).add(S(.006).noise(r).hp(4000).env(.0001, .0008), a * .4, at); at += gap; gap *= .66; a *= .6; } return s; });
define('casing_soft', { v: 3, db: -38, pri: 1, ref: 3, far: 9, rev: .05, cap: 3, gap: .09, vary: .1, first: 6 }, r => S(.1).add(S(.05).noise(r).bp(pick(r, 1500, 2300), 1.2).env(.0006, .007), 1).modes([[pick(r, 3900, 4800), .3, .012]], .8, .001));
define('hull', { v: 3, db: -33, pri: 1, ref: 3, far: 14, cap: 2, vary: .08, first: 6 }, r => { const s = S(.34); let at = 0, a = 1; for (let i = 0; i < 3; i++) { s.add(S(.05).noise(r).bp(pick(r, 900, 1300), 2.5).env(.0004, .008), a, at).modes([[pick(r, 700, 950), .5, .018]], a, at); at += pick(r, .07, .11); a *= .5; } return s; });

/* -- body and feet -- */
const step = { pri: 4, rev: .1, ref: 3, far: 42, cap: 6, gap: .025, vary: .07, first: 3 };
define('step_snow', { ...step, v: 6, db: -31 }, r => { // heel then toe, each a crumble of tiny grains, with the squeak of cold snow
  const s = S(.3), part = (t0, len, g, n) => { for (let i = 0; i < n; i++) { const at = t0 + r() * len; s.add(S(.012).noise(r).bp(pick(r, 1300, 5200), 1.6).env(.0003, pick(r, .001, .0035)), g * pick(r, .3, 1) * sin(PI * min(1, (at - t0) / len + .12)), at); } };
  part(0, .07, 1, 26); part(.085, .1, .8, 34); s.add(S(.22).noise(r).bp(pick(r, 2300, 2900), 5).shape(t => sin(PI * min(1, t / .2)) ** 2 * .5), .7, .02);
  return s.tone(150, 85, .02, .3, .003, .02).add(S(.1).noise(r).lp(300).env(.002, .02), .5);
});
define('step_metal', { ...step, v: 5, db: -29, rev: .14 }, r => S(.42).add(thud(120, 72, .022), .9).modes(plate(r, pick(r, 260, 330), 8, .085, .8), .32).add(click(r, pick(r, 1500, 2100), .02), .28).modes(plate(r, pick(r, 700, 850), 4, .06), .1, pick(r, .06, .09)));
define('step_rock', { ...step, v: 5, db: -30 }, r => { const s = S(.24).add(thud(115, 65, .018), .8).add(S(.08).noise(r).bp(1100, .8).env(.0006, .012), .9); return scatter(s, r, 12, .01, .16, 1500, 4300, .35, { metal: 0, dec: .008 }); });
define('step_dirt', { ...step, v: 5, db: -30 }, r => { const s = S(.26).add(thud(118, 66, .02), .9).add(S(.1).noise(r).bp(620, .6).env(.0008, .016), 1.4); for (let i = 0; i < 24; i++) s.add(S(.01).noise(r).bp(pick(r, 1800, 5800), 1.4).env(.0003, pick(r, .0008, .0025)), pick(r, .15, .5), .008 + r() * .14); return s; });
define('step_mud', { ...step, v: 5, db: -30 }, r => S(.3).add(thud(120, 64, .024), .9).add(S(.14).noise(r).wah('bp', t => 500 + 1500 * exp(-t / .02), 1.2).env(.001, .022), 1.6).add(S(.12).noise(r).wah('bp', t => 700 + 1700 * min(1, t / .08), 2.4).shape(t => sin(PI * min(1, t / .1)) ** 2), .55, pick(r, .1, .14)));
define('step_sand', { ...step, v: 5, db: -31 }, r => S(.32).add(thud(105, 62, .022), .55).add(S(.26).noise(r).wah('bp', t => 2600 - 1300 * min(1, t / .16), .8).shape(t => sin(PI * min(1, pow(t / .2, .6))) ** 2), 1).add(S(.16).noise(r).bp(5200, .9).shape(t => sin(PI * min(1, t / .15)) ** 2), .35, .1)); // no edge at all: a sink and a slide of grains
define('step_grass', { ...step, v: 6, db: -31 }, r => { const s = S(.3).add(thud(112, 64, .022), .8).add(S(.24).noise(r).wah('bp', t => 3000 + 900 * sin(t * 40 + r() * .1), .7).shape(t => exp(-pow((t - .05) / .035, 2)) * min(1, t / .01) + .5 * exp(-pow((t - .14) / .03, 2))), .8); for (let i = 0; i < 9; i++) s.add(S(.006).noise(r).hp(2600).env(.0002, .0009), pick(r, .15, .6), r() * .18); return s; }); // blades brushed, stalks snapping
define('step_wood', { ...step, v: 4, db: -29, rev: .16 }, r => S(.34).add(thud(128, 84, .026), 1).modes([[pick(r, 185, 215), .6, .045], [pick(r, 330, 390), .4, .03], [pick(r, 620, 720), .22, .018]], .9).add(S(.05).noise(r).bp(1200, .8).env(.0004, .007), .8).add(S(.12).saw(pick(r, 70, 110), .25).bp(760, 3).shape(t => sin(PI * min(1, t / .1)) ** 2), r() < .4 ? .5 : 0, .08)); // boards, and now and then one that complains
define('step_ash', { ...step, v: 5, db: -31 }, r => { const s = S(.3).add(thud(100, 58, .024), .8).add(S(.2).noise(r).bp(1000, .6).shape(t => sin(PI * min(1, pow(t / .16, .5))) ** 2), .8); for (let i = 0; i < 16; i++) { const f = pick(r, 2600, 6800), at = r() * .15; s.modes([[f, .16, .004]], pick(r, .3, 1), at).add(S(.006).noise(r).bp(f, 2).env(.0002, .0012), pick(r, .1, .5), at); } return s; }); // cinders: soft on top, glassy underneath
define('gear', { ...step, v: 4, db: -37, pri: 2 }, r => S(.2).add(S(.18).noise(r).bp(1500, .7).shape(t => exp(-pow((t - .06) / .035, 2)) * min(1, t / .01)), .9).add(click(r, pick(r, 2200, 3600), .012), .25, pick(r, .03, .1)));
define('jump', { ...step, v: 2, db: -28 }, r => S(.26).add(S(.2).noise(r).bp(900, .7).shape(t => exp(-pow((t - .05) / .035, 2)) * min(1, t / .008)), 1).add(thud(130, 80, .02), .7).add(click(r, 2100, .012), .25, .03));
define('land', { ...step, v: 3, db: -23, pri: 6 }, r => S(.4).tone(150, 72, .022, 1, .001, .045).add(S(.2).noise(r).bp(520, .5).env(.001, .035), 3).add(S(.2).noise(r).bp(2600, .9).env(.004, .035), .5).add(click(r, 1700, .015), .3, .02).drive(1.5));
define('land_hard', { ...step, v: 2, db: -17, pri: 7 }, r => S(.6).tone(135, 56, .032, 1.3, .001, .08).add(S(.3).noise(r).bp(430, .45).env(.001, .055), 4).add(S(.3).noise(r).bp(2300, .8).env(.003, .06), .6).modes(plate(r, 420, 5, .05), .18, .015).drive(1.9));
define('slide', { ...step, v: 2, db: -22, pri: 6, cap: 1 }, r => { const s = S(.95).noise(r).wah('bp', t => 2600 - 1500 * min(1, t / .8), .7).shape(t => min(1, t / .03) * pow(max(0, 1 - t / .93), 1.2) * (1 + .25 * sin(t * 150) * sin(t * 47))); s.add(S(.9).noise(r).lp(340).shape(t => min(1, t / .02) * pow(max(0, 1 - t / .85), 1.5)), 1.4); return scatter(s, r, 26, .02, .75, 1800, 5200, .3, { metal: .12, dec: .008, fall: 1.4 }); });
define('mantle', { ...step, v: 2, db: -24 }, r => S(.5).add(thud(140, 80, .03), 1).add(S(.36).noise(r).bp(1300, .7).shape(t => exp(-pow((t - .16) / .08, 2)) * min(1, t / .02)), 1).add(thud(110, 60, .03), .9, .3).add(click(r, 1500, .02), .3, .31));
define('hurt', { v: 3, db: -15, pri: 9, rev: .03, cap: 2, gap: .07, vary: .06, first: 4 }, r => S(.36).add(blast(.0024), .9).tone(210, 92, .018, 1.1, .001, .045).add(S(.18).noise(r).bp(640, .5).env(.0006, .026), 3.4).drive(2.2).add(S(.12).noise(r).bp(3300, 1).env(.0005, .008), .25)); // plate carrier taking a round: thud and cloth, no voice
define('hurt_heavy', { v: 2, db: -12, pri: 9, rev: .05, cap: 1, gap: .1, duck: .4, first: 4 }, r => S(.8).add(blast(.004), 1.1).tone(165, 58, .034, 1.5, .001, .1).add(S(.4).noise(r).bp(480, .45).env(.0006, .055), 4.5).drive(2.6).modes(plate(r, 610, 6, .07), .16, .004));
define('clank', { v: 4, db: -18, pri: 7, ref: 6, far: 70, rev: .2, cap: 3, gap: .06, vary: .06, first: 4 }, r => S(.3).add(S(.03).noise(r).hp(2400).env(.0001, .0026), .9).modes(plate(r, pick(r, 980, 1250), 6, .028, .82), .5).add(S(.1).noise(r).bp(620, .7).env(.0005, .014), 1.8).add(thud(220, 120, .016), 1).drive(1.6)); // a round stopped by a plate carrier: a crack and a thump, hardly any ring
define('heart', { v: 1, db: -19, pri: 8, rev: 0, vary: .01, cap: 2, first: 5 }, () => S(.55, 22050).tone(128, 72, .03, 1, .005, .045).tone(108, 64, .03, .72, .005, .05, .2).drive(3, .35).lp(560).biquad('low', 90, .7, -5));
define('down', { v: 1, db: -14, pri: 10, rev: .3, cap: 1, duck: .6, first: 5 }, r => S(2.2, 32000).add(thud(150, 44, .2, 32000), 1.4).add(S(.6, 32000).noise(r).bp(420, .5).env(.001, .1), 4).drive(2).fm(180, 1.007, 3, .35, .02, .7, { f1: 52, tau: .5 }).add(S(1.8, 32000).noise(r).sweep('lp', 3000, 120, .3).env(.01, .4), .5));
ui('respawn', { db: -20, first: 5 }, r => S(1.5).add(S(1).noise(r).wah('bp', t => 300 + 4200 * pow(min(1, t / .55), 2), 1).shape(t => t < .55 ? pow(t / .55, 2) : exp(-(t - .55) / .06)), .5).modes(bell(hz(74), .4), .3, .55).modes(bell(hz(81), .5), .26, .63).tone(60, 73.4, .1, .7, .01, .25, .55));
define('ring', { v: 1, db: -28, pri: 8, rev: 0, cap: 1, vary: 0, gap: 1.5, first: 6 }, () => S(2.4).hum(4180, .6).hum(4193, .4).hum(6270, .12).shape(t => min(1, t / .04) * exp(-t / .55) * max(0, 1 - t / 2.4))); // ears after a near miss

/* -- hit feedback: the most-heard sounds in the game, so short, dry and in key (D minor) -- */
const tickSet = { rev: 0, vary: .012, cap: 4, gap: .025, first: 2, pri: 9 };
ui('hit', { ...tickSet, v: 4, db: -18.5 }, r => S(.07).add(S(.02).noise(r).bp(4600, .8).env(.0001, .0013), 1.6).tone(2150, 1500, .004, .75, .0002, .0075).tone(760, 420, .005, .55, .0003, .009).tone(3520, 3520, 1, .2, .0002, .004));
ui('hit_armor', { ...tickSet, v: 4, db: -18 }, r => { const f = pick(r, 1180, 1290); return S(.2).add(S(.012).noise(r).bp(3000, .8).env(.0001, .0012), 1.1).tone(420, 240, .006, .7, .0003, .012).modes([[f, .8, .026], [f * 1.41, .6, .02], [f * 2.27, .5, .014], [f * 3.6, .25, .007]], .6); }); // plate: lower and duller than the head shot, no ring to it
ui('hit_weak', { ...tickSet, v: 4, db: -15 }, r => { const f = pick(r, 2480, 2620); return S(.36).add(S(.02).noise(r).hp(4600).env(.0001, .0014), 1.5).modes([[f, 1, .06], [f * 1.483, .75, .045], [f * 2.09, .6, .03], [f * 2.71, .4, .018], [f * 3.55, .25, .01]], .8).tone(1500, 800, .004, .6, .0002, .007).tone(520, 300, .005, .4, .0003, .01); }); // round on a helmet
// A kill is a low thunk that never changes, with the ping laid over it by audio.js so a run of kills can climb.
const thunk = (r, len, g = 1) => S(len).tone(255, 88, .018, 1.1 * g, .0006, .045).tone(520, 210, .009, .8 * g, .0005, .02).add(S(.09).noise(r).bp(700, .5).env(.0003, .013), 5 * g).drive(2.4).tone(92, 50, .028, .4, .002, .06).add(S(.012).noise(r).bp(3200, .7).env(.0001, .0014), 1.1);
ui('kill', { ...tickSet, v: 3, db: -13, cap: 3, gap: .04 }, r => thunk(r, .5).add(click(r, 1500, .012), .35, .004));
ui('kill_head', { ...tickSet, v: 3, db: -12, cap: 3, gap: .04 }, r => { const f = 2550 * vary(r, .02); return thunk(r, .7, 1.05).add(S(.02).noise(r).hp(4600).env(.0001, .0016), .8).modes([[f, .6, .1], [f * 1.483, .45, .07], [f * 2.09, .32, .045], [f * 2.71, .2, .02]], .8); });
ui('kill_ping', { ...tickSet, v: 2, db: -22, cap: 4, gap: .03, vary: 0 }, r => S(.5).modes(bell(hz(81), .09), .24).modes(bell(hz(86), .15), .3, .042).add(S(.01).noise(r).hp(5000).env(.0001, .001), .12, .042));
ui('kill_far', { ...tickSet, v: 2, db: -25, pri: 5 }, r => S(.3).tone(250, 150, .012, 1, .0008, .025).modes(bell(hz(86), .07), .16, .02));
ui('medal', { db: -18, cap: 2, gap: .08, vary: 0, first: 4 }, r => S(1.3).tone(98, 73.4, .03, .8, .001, .12).add(S(.06).noise(r).bp(2600, .8).env(.0004, .01), .7).modes(bell(hz(74), .28), .3).modes(bell(hz(81), .32), .3, .085).modes(bell(hz(86), .42), .34, .17).drive(1.2));
ui('rank', { db: -16, cap: 1, first: 5 }, function* (r) { const s = S(2.6); for (const [at, ...ns] of [[0, 50, 57, 62], [.2, 58, 62, 65], [.4, 57, 64, 69], [.62, 62, 66, 69, 74]]) for (const m of ns) { yield; const len = at > .6 ? 1.7 : .3; s.add(S(len).saw(hz(m), .5, { ph: r() }).saw(hz(m) * 1.004, .4, { ph: r() }).sweep('lp', 2600, 500, len * .3, .8).env(.012, len * .3), .24, at); } return s.modes(bell(hz(86), .6), .2, .62).modes(bell(hz(93), .5), .12, .72).tone(110, 36.7, .06, .9, .002, .3, .62); });
ui('streak_ready', { db: -18, cap: 2, gap: .3, first: 5 }, () => { const s = S(1.1); [[0, 62], [.11, 69], [.22, 74]].forEach(([at, m], i) => s.add(S(i === 2 ? .7 : .16).saw(hz(m), .5, { square: true }).saw(hz(m) * 1.006, .4).sweep('lp', 3400, 700, .1, 1.2).env(.004, i === 2 ? .17 : .06), .6, at)); return s.modes(bell(hz(86), .3), .2, .22); });
ui('streak_use', { db: -15, cap: 1, duck: .3, first: 5 }, r => S(1.5).add(click(r, 1300, .03), .7).tone(420, 46, .16, 1.1, .004, .3).add(S(1.2).noise(r).wah('bp', t => 700 + 3600 * exp(-t * 5), 1).env(.004, .2), .8).modes(bell(hz(62), .3), .2, .02).drive(1.5));
ui('scan', { db: -19, cap: 1, first: 6 }, function* (r) { const s = S(2.6, 32000); for (let i = 0; i < 3; i++, yield) s.add(S(1.4, 32000).tone(hz(86), hz(86) * .985, .4, .8, .004, .26).tone(hz(93), hz(93), 1, .25, .004, .12), pow(.5, i), i * .55); return s.add(S(1.6, 32000).noise(r).wah('bp', t => 500 + 5200 * min(1, t / 1.3), 2.5).shape(t => sin(PI * min(1, t / 1.6)) ** 2), .3); });
define('beacon', { v: 1, db: -18, ref: 12, far: 160, rev: .4, first: 6 }, r => S(1.4).fm(740, .5, 1.4, .6, .01, .1).fm(740, .5, 1.4, .6, .01, .1, { at: .28 }).fm(1108, .5, 1.6, .7, .01, .3, { at: .56 }).add(S(.05).noise(r).bp(2000).env(.001, .01), .4).lp(3600));

/* -- turrets: hollow, mechanical, lower and drier than your rifle -- */
const defence = { pri: 6, ref: 9, far: 120, rev: .35, first: 3 };
define('turret', { ...defence, v: 5, db: -19, cap: 7, gap: .018, vary: .05, duck: .06 }, r => shot(r, GUN.turret).modes(plate(r, 318, 5, .055, .8), .22, .002));
define('mortar', { ...defence, v: 3, db: -13, pri: 7, cap: 4, duck: .2 }, function* (r) { const s = S(1.5); s.add(blast(.004), .9).tone(210, 84, .045, 1.2, .002, .1).modes([[148, .8, .1], [307, .7, .08], [492, .5, .06], [811, .3, .04]], .9).add(S(.3).noise(r).bp(560, .5).env(.001, .045), 4).drive(2.2); yield; s.add(S(1.4).noise(r).wah('bp', t => 700 + 2300 * min(1, t / .5), .9).shape(t => min(1, max(0, t - .04) / .16) * exp(-max(0, t - .2) / .26)), 1.1); return s; });
define('tesla', { ...defence, v: 4, db: -15, pri: 7, cap: 4, vary: .06, duck: .12 }, r => {
  const s = S(.8); s.add(nwave(.0004), 1.1).add(S(.08).noise(r).hp(2200).env(.0001, .009), 1.2); let t = .004; while (t < .5) { s.add(S(.02).noise(r).bp(pick(r, 2200, 7200), 1.2).env(.0001, pick(r, .0008, .004)), pick(r, .4, 1.2) * exp(-t / .16), t); t += pick(r, .002, .016) * (1 + t * 4); }
  return s.add(S(.6).saw(118, .7, { f1: 92, tau: .3 }).saw(236.6, .6, { square: true }).bp(1300, .5).gain(1.5).shape(q => min(1, q / .003) * exp(-q / .11)), 1.4).tone(170, 90, .02, .6, .001, .045).drive(2.4).biquad('low', 140, .7, -5);
});
define('turret_empty', { ...defence, v: 1, db: -21, pri: 7, cap: 2, gap: .4, rev: .2 }, r => S(.6).add(click(r, 1500, .02), 1).add(click(r, 1500, .02), .9, .09).add(click(r, 1350, .02), .8, .18).fm(620, 1, .8, .45, .004, .06, { at: .28 }).fm(465, 1, .8, .45, .004, .09, { at: .4 }));

/* -- hostiles: people with guns. Their fire is hollow and barking with a hard slap off the rock; yours is deep and dry. -- */
const foe = { pri: 6, ref: 10, far: 170, rev: .32, first: 3 };
define('foe_smg', { ...foe, v: 5, db: -17, cap: 4, gap: .02, vary: .05 }, r => shot(r, GUN.foe_smg));
define('foe_rifle', { ...foe, v: 5, db: -15, pri: 7, cap: 5, gap: .02, vary: .05 }, r => shot(r, GUN.foe_rifle));
define('foe_lmg', { ...foe, v: 5, db: -14, pri: 7, cap: 4, gap: .02, vary: .04, duck: .08 }, r => shot(r, GUN.foe_lmg));
define('foe_tail', { ...foe, v: 3, db: -24, pri: 4, cap: 2, gap: .12, vary: .08, rev: .5 }, r => pitTail(r, .95, { f0: 3000, f1: 420, dec: .15, slaps: [[.09, .8, 2300], [.21, .6, 1600], [.37, .35, 1000]], low: .4, sr: 32000 }));
define('foe_marksman', { ...foe, v: 2, db: -10.5, pri: 8, cap: 2, vary: .02, far: 300, ref: 22, duck: .3 }, function* (r) { // the bullet arrives first: whip-crack, then the report rolls in behind it
  const s = S(2.4, 32000), rep = shot(r, { ...GUN.foe_marksman, sr: 32000 }); s.add(nwave(.00036, 32000), 1.7).add(S(.03, 32000).noise(r).hp(2600).env(.0001, .004), 1.2).add(S(.16, 32000).noise(r).wah('bp', t => 6200 * exp(-t / .05) + 1300, .9).env(.0005, .03), .55).add(rep, .85, .105); yield;
  return wide(s.norm(), yield* pitTail(r, 2.4, { f0: 3000, f1: 300, dec: .42, slaps: [[.24, .8, 2000], [.47, .65, 1300], [.8, .42, 850], [1.2, .25, 600]], g: .5, low: .7 }));
});
define('foe_mortar', { ...foe, v: 3, db: -12.5, pri: 7, ref: 13, far: 200, cap: 3 }, r => S(1).add(click(r, 700, .03), .35).add(blast(.0045), .9, .012).tone(250, 104, .035, 1.2, .002, .075, .012).modes([[176, 1, .11], [352, .5, .07], [531, .35, .05], [885, .2, .03]], .8, .012).add(S(.3).noise(r).bp(500, .5).env(.001, .04), 4, .012).drive(2.1).add(hiss(r, .6, 2600, .1), .3, .05)); // bomb down the tube, then out of it
define('dredge_fire', { ...foe, lazy: true, v: 2, db: -9, pri: 9, far: 330, ref: 18, cap: 3, duck: .5 }, function* (r) { const s = shot(r, { ...GUN.dredge, sr: 32000 }); yield; return wide(s, yield* pitTail(r, 2.6, { f0: 1900, f1: 160, dec: .45, slaps: [[.24, .5, 900], [.6, .3, 600]], g: .5, low: 1.1, sr: 32000 })); });
const passing = { ...foe, pri: 8, ref: 3, far: 16, rev: .06, cap: 4, gap: .035, vary: .1 };
define('bullet_snap', { ...passing, v: 6, db: -19, duck: .1 }, r => S(.3).add(nwave(pick(r, .0002, .0003)), 1.6).add(S(.02).noise(r).hp(3200).env(.0001, .0022), 1.1).add(S(.2).noise(r).wah('bp', t => 1500 + 6800 * exp(-t / .024), 1.3).env(.0004, .024), .8).tone(1100, 360, .02, .25, .0006, .018)); // inside a metre or so
define('bullet_whip', { ...passing, v: 6, db: -20 }, r => { const c = pick(r, .07, .1), f = pick(r, 2600, 3900); return S(.26).noise(r).wah('bp', t => f * .38 + f * .62 / (1 + exp((t - c) * 85)), 3.2).shape(t => exp(-pow((t - c) / (t < c ? .022 : .04), 2)) * min(1, t / .01)); });
define('whistle', { ...foe, v: 3, db: -17, pri: 8, ref: 14, far: 140, rev: .35, cap: 4, vary: .05 }, function* (r) { const s = S(1.6); let p = 0, q = r() * 6; for (let i = 0; i < s.n; i++) { const t = i / SR, k = t / 1.6, f = 2050 - 1250 * k * k; p += TAU * f / SR; q += TAU * f * 1.012 / SR; s.d[i] = (sin(p) + .6 * sin(q) + .22 * sin(2 * p)) * (.08 + .92 * k * k) * min(1, t / .1) * min(1, (1.6 - t) / .02); if (i % 20000 === 9999) yield; } return s.add(S(1.6).noise(r).wah('bp', t => 2050 - 480 * t * t, 7).shape(t => pow(t / 1.6, 2) * min(1, (1.6 - t) / .02)), 1.3); });
// Preparations you can hear and learn
define('tele_aim', { ...foe, v: 2, db: -23, pri: 8, ref: 20, far: 220, cap: 2 }, r => S(1).add(click(r, 2600, .012), .5).add(S(1).tone(2637, 2637, 1, .4, .3, 9).tone(2660, 2690, .5, .3, .3, 9).shape(t => pow(t, 1.6) * min(1, (1 - t) / .02) * (.7 + .3 * sin(TAU * (7 * t + 8 * t * t)))), 1)); // a scope finding you: thin, glassy, climbing
define('tele_rack', { ...foe, v: 3, db: -21, pri: 7, cap: 3, ref: 8, far: 80 }, r => S(.5).add(click(r, 1250, .02), .8).add(S(.14).noise(r).bp(2100, .9).shape(t => min(1, t / .02) * exp(-t / .03)), .6, .02).add(click(r, 850, .034), 1.1, .16).add(thud(200, 110, .022), 1, .16).add(click(r, 1900, .014), .6, .19));
define('tele_mortar', { ...foe, v: 2, db: -20, pri: 7, cap: 2, ref: 10, far: 120 }, r => S(1).add(click(r, 560, .05), 1).add(thud(150, 80, .035), 1).add(S(.3).noise(r).bp(1300, .8).shape(t => min(1, t / .05) * exp(-max(0, t - .05) / .07)), .6, .28).modes(plate(r, 420, 6, .09, .85), .5, .62).add(click(r, 1500, .02), .7, .62));
define('beep_charge', { ...foe, v: 1, db: -18, pri: 9, ref: 7, far: 70, rev: .2, cap: 3, vary: 0, gap: .03 }, r => S(.13).tone(1865, 1865, 1, 1, .001, 9).tone(3730, 3730, 1, .35, .001, 9).shape(t => t < .055 ? 1 : exp(-(t - .055) / .006)).drive(1.8).add(click(r, 3400, .004), .2));
define('plant', { ...foe, v: 2, db: -19, pri: 7, ref: 6, far: 50, cap: 2 }, r => S(.5).add(click(r, 760, .03), 1).add(thud(170, 90, .025), 1).add(click(r, 2300, .01), .6, .13).add(click(r, 2600, .01), .6, .21).tone(1865, 1865, 1, .3, .001, .03, .3));
ui('nade_warn', { v: 1, db: -15.5, cap: 1, gap: .25, first: 4 }, r => { const s = S(.5); for (let i = 0; i < 4; i++) s.add(S(.07).fm(1568, 1, .9, .7, .001, 9, { di: 9 }).tone(3136, 3136, 1, .2, .001, 9).shape(t => min(1, max(0, .045 - t) / .008)), 1 - i * .06, i * .085); return s.add(click(r, 2400, .012), .6).drive(1.4); });
define('tele_slam', { ...foe, v: 2, db: -16, pri: 8, ref: 12, far: 150, cap: 2 }, r => S(1).add(servo(r, .8, 190, 58, .35), 1).add(hiss(r, .7, 2600, .2), .5, .05).fm(82, 1.02, 2.5, .8, .25, .35, { f1: 61, tau: .4 }).add(click(r, 620, .05), .9, .62).drive(1.5));
define('tele_dredge', { ...foe, lazy: true, v: 1, db: -12, pri: 9, ref: 18, far: 300, cap: 2, duck: .25 }, r => { const s = S(1.9, 32000); [[0, 146.8], [.45, 207.7], [.9, 220]].forEach(([at, f], i) => { s.add(S(.9, 32000).saw(f, .5, { wob: 14, wobF: 6 }).saw(f * .5, .6).saw(f * 1.008, .4).wah('lp', t => 420 + 1700 * min(1, t / .3), 1.6).env(.03, .22 + i * .1), .7, at).add(S(.3, 32000).noise(r).bp(1300, .7).env(.002, .05), .9, at).add(thud(90, 45, .08, 32000), .8, at); }); return s.drive(1.8); });
define('dredge_horn', { ...foe, lazy: true, v: 1, db: -9.5, pri: 10, ref: 24, far: 500, rev: .6, cap: 1, duck: .5, vary: 0, first: 6 }, function* (r) {
  const s = S(4.4, 32000); for (const [f, g] of [[36.7, 1], [55.2, .7], [73.6, .9], [73.1, .8], [110.6, .5], [103.8, .28]]) { s.saw(f, g * .4, { wob: 9, wobF: 3.7, ph: r() }); yield; }
  s.add(S(4.4, 32000).noise(r).lp(500), .25).wah('lp', t => 170 + 1150 * min(1, t / .5) * (t < 2.9 ? 1 : exp(-(t - 2.9) / .4)), 1.3); yield; s.drive(2.4).biquad('peak', 330, 1.4, 7); return s.shape(t => min(1, t / .16) * (t < 2.9 ? 1 : exp(-(t - 2.9) / .34)) * (.86 + .14 * sin(t * 71)));
});
// Everyone walks on the same step_* sounds as you, with 'gear' moving on top; only the machine gunner is heavy enough to need his own.
const crumble = (s, r, n, t0, len, f0, f1, g) => { for (let i = 0; i < n; i++) { const at = t0 + r() * len; s.add(S(.012).noise(r).bp(pick(r, f0, f1), 1.6).env(.0003, pick(r, .001, .0035)), g * pick(r, .3, 1) * sin(PI * min(1, (at - t0) / len + .12)), at); } return s; };
define('boot_heavy', { v: 4, db: -23, pri: 5, ref: 7, far: 60, rev: .14, cap: 3, gap: .025, vary: .08, first: 4 }, r => { const s = S(.42).tone(125, 60, .026, 1.1, .001, .05).add(S(.2).noise(r).bp(430, .5).env(.001, .03), 3).drive(1.5).add(S(.16).noise(r).bp(pick(r, 1100, 1600), .7).shape(t => exp(-pow((t - .06) / .035, 2)) * min(1, t / .01)), .6, .03).add(click(r, pick(r, 1500, 2300), .014), .25, pick(r, .06, .13)); return crumble(s, r, 22, .01, .14, 1200, 4200, .5); });
define('step_dredge', { lazy: true, v: 3, db: -13, ref: 16, far: 240, cap: 2, pri: 8, rev: .35, gap: .1, vary: .05, duck: .15, first: 5 }, r => { const s = S(1.9, 32000).add(servo(r, .5, 92, 48, .3, 32000), .5).tone(92, 34, .06, 1.8, .003, .24, .34).add(S(.9, 32000).noise(r).bp(240, .4).env(.002, .14), 7, .34).modes(plate(r, 124, 8, .26, .92), .9, .345).drive(2.4); return scatter(s, r, 26, .38, 1.6, 700, 3000, .3, { metal: .4, dec: .03 }); });
// Going down: knees, then the rest, then the rifle. Weight and equipment, nothing else.
const fall = { pri: 6, ref: 7, far: 75, rev: .2, first: 4, vary: .06 };
define('fall_body', { ...fall, v: 4, db: -19, cap: 4, gap: .04 }, r => { const s = S(.85), two = pick(r, .17, .26); s.add(thud(150, 86, .026), .7).add(S(.12).noise(r).bp(800, .6).env(.002, .022), 1.4).tone(130, 62, .028, 1.1, .0015, .055, two).add(S(.3).noise(r).bp(420, .5).env(.0015, .045), 3.6, two).drive(1.5); crumble(s, r, 34, two, .2, 1200, 4200, .4); for (let i = 0; i < 4; i++) s.add(click(r, pick(r, 1300, 3000), .016), pick(r, .12, .35), two + r() * .22); return s.add(S(.3).noise(r).bp(1500, .7).shape(t => sin(PI * min(1, t / .28)) ** 2), .25, .5); });
define('fall_heavy', { ...fall, v: 2, db: -16, pri: 7, cap: 2, ref: 9, far: 90 }, r => { const s = S(1.1), two = .28; s.add(thud(130, 74, .035), 1).add(S(.2).noise(r).bp(600, .6).env(.002, .03), 2).tone(112, 50, .035, 1.4, .0015, .08, two).add(S(.4).noise(r).bp(340, .45).env(.0015, .06), 5, two).drive(1.7); for (let i = 0; i < 5; i++) s.add(click(r, pick(r, 1000, 2400), .02), pick(r, .15, .4), two + r() * .3); return crumble(s, r, 40, two, .3, 900, 3800, .5); });
define('gun_drop', { ...fall, v: 4, db: -22, pri: 4, cap: 3, ref: 5, far: 45 }, r => { const s = S(.9); let at = 0, a = 1, gap = pick(r, .11, .16); for (let i = 0; i < 4; i++) { s.add(click(r, pick(r, 800, 1500), .022), a, at).modes(plate(r, pick(r, 560, 760), 5, .035, .8), .45 * a, at).add(thud(220, 130, .012), .6 * a, at); at += gap; gap *= .62; a *= .55; } return crumble(s, r, 10, 0, .3, 2000, 5000, .25); });
define('saw_bite', { ...foe, v: 4, db: -18, pri: 6, ref: 6, far: 60, cap: 3, gap: .09 }, r => { const s = S(.5).saw(pick(r, 610, 700), .5, { f1: 430, tau: .1 }).noise(r, .5).bp(2100, .6).shape(t => min(1, t / .008) * exp(-t / .12) * (.6 + .4 * sin(t * 260))).drive(2); return scatter(s, r, 14, .02, .4, 2500, 6500, .35, { metal: 1 }); });
define('slam', { ...foe, v: 2, db: -12, pri: 7, ref: 12, far: 130, cap: 2, duck: .15 }, r => S(.9).add(blast(.004), 1.1).tone(145, 54, .035, 1.4, .001, .11).add(S(.4).noise(r).bp(460, .45).env(.001, .06), 5).modes(plate(r, 240, 8, .13, .92), .9).drive(2.3));

/* Radio barks. A throat and three moving resonances saying nothing at all: random vowels on a rhythm and a tune that carry the meaning,
   squeezed through a cheap handset. Each take is a different man.
   Irregulars have no radios: the same throat, higher and harder, heard as a shout through a scarf across open ground. */
const VOWEL = [[730, 1090, 2440], [530, 1700, 2480], [320, 2100, 2900], [570, 860, 2410], [350, 950, 2240], [640, 1190, 2390], [480, 1350, 2400]];
const PROSODY = { // [start, length, pitch from, pitch to, loudness, consonant 0..1]
  spotted: [[0, .13, 1.15, 1.35, 1, 1], [.16, .1, 1.3, 1.2, .8, .6], [.29, .24, 1.45, 1.02, 1, 1]], reload: [[0, .15, 1, .95, .8, .6], [.18, .22, .98, .84, .9, 1]],
  grenade: [[0, .1, 1.5, 1.65, 1, 1], [.12, .1, 1.6, 1.7, 1, .8], [.25, .28, 1.75, 1.3, 1.1, 1]], down: [[0, .2, 1.05, .98, .8, .5], [.25, .13, .95, .9, .7, .7], [.41, .32, .92, .72, .8, .4]],
  push: [[0, .16, 1.1, 1.15, 1, 1], [.22, .16, 1.12, 1.15, 1, 1], [.44, .24, 1.25, 1, 1.1, 1]], flank: [[0, .12, 1.02, .96, .8, .7], [.15, .16, 1.12, 1.18, .9, 1], [.35, .12, 1.02, .98, .8, .5], [.5, .22, .98, .86, .85, .9]],
};
function* bark(r, kind, k, shout = false) {
  const P = PROSODY[kind], sr = 22050, last = P[P.length - 1], len = last[0] + last[1] + .1, f0 = [104, 124, 91, 137][k % 4] * vary(r, .04) * (shout ? 1.38 : 1), size = [1, 1.07, .93, 1.1][k % 4], src = S(len, sr), n = src.n, amp = new Float32Array(n), F = [], jit = r() * 6; let p = 0;
  for (const [at, l] of P) { let a = floor(r() * 7), b = floor(r() * 7); F.push([VOWEL[a], VOWEL[b], at, l]); }
  for (let i = 0; i < n; i++) { const t = i / sr; let hit = null; for (const y of P) if (t >= y[0] - .01 && t < y[0] + y[1] + .03) hit = y; if (!hit) continue; const x = clampUnit((t - hit[0]) / hit[1]), f = f0 * (hit[2] + (hit[3] - hit[2]) * x) * (1 + .012 * sin(t * 33 + jit)); p += f / sr; p -= floor(p); const g = p < .42 ? .5 - .5 * cos(PI * p / .42) : p < .58 ? cos(PI / 2 * (p - .42) / .16) : 0; amp[i] = hit[4] * min(1, max(0, (t - hit[0] + .01) / .022)) * min(1, max(0, hit[0] + hit[1] + .03 - t) / .045); src.d[i] = (g - .3) * amp[i]; if (i % 5000 === 4999) yield; } yield;
  for (let i = n - 1; i > 0; i--) src.d[i] -= src.d[i - 1] * .96; src.add(S(len, sr).noise(r), .012); for (let i = 0; i < n; i++) if (amp[i] === 0) src.d[i] = 0; // lip radiation, breath
  const track = q => t => { let v = F[0]; for (const y of F) if (t >= y[2] - .02) v = y; const x = clampUnit((t - v[2]) / v[3]); return size * (v[0][q] + (v[1][q] - v[0][q]) * (x * x * (3 - 2 * x))); }, out = S(len + .22, sr); yield;
  for (const [q, w, g] of [[0, 7, 1], [1, 9, .7], [2, 11, .4]]) { const b = S(len, sr); b.d.set(src.d); out.add(b.wah('bp', track(q), w), g * 5, .07); yield; }
  for (const y of P) out.add(S(.05, sr).noise(r).bp(pick(r, 1700, 3000), .8).env(.001, .009), y[5] * .35, .07 + max(0, y[0] - .025)); out.norm(.9);
  if (shout) return out.add(S(len, sr).noise(r).bp(1300, .7).shape(t => .5 + .5 * sin(t * 21)), .02, .07).drive(1.8).hp(190, .7).lp(1500, .7).lp(2100, .6).biquad('peak', 640, .8, 4);
  out.add(S(.05, sr).noise(r).bp(1800, .8).env(.001, .012), .7).add(S(.12, sr).noise(r).bp(2200, .8).shape(t => t < .07 ? 1 : exp(-(t - .07) / .005)), .4, len + .07).add(S(len + .15, sr).noise(r), .035, .02);
  out.hp(520, .8).hp(420).lp(2700, .9).drive(3.6); for (let i = 0; i < out.n; i++) if (i % 3) out.d[i] = out.d[i - i % 3]; return out.lp(3300).hp(400); // clipped, then crunched to 7 kHz
}
const clampUnit = x => x < 0 ? 0 : x > 1 ? 1 : x;
const voice = { v: 4, db: -18.5, pri: 6, ref: 9, far: 85, rev: .22, cap: 1, gap: .5, vary: .02, first: 5 };
for (const kind in PROSODY) { define('bark_' + kind, voice, (r, k) => bark(r, kind, k)); define('shout_' + kind, { ...voice, db: -18, ref: 10, far: 110, rev: .5, vary: .04 }, (r, k) => bark(r, kind, k, true)); }

/* -- the dredge coming apart -- */
define('die_boss', { lazy: true, v: 1, db: -7.5, pri: 10, ref: 30, far: 500, rev: .5, cap: 1, duck: .8, first: 7, vary: .03 }, function* (r) { // runs down, breaks up, then goes
  const out = [S(6.2, 32000), S(6.2, 32000)], sr = 32000, fall = S(2.6, sr).saw(150, .5, { f1: 26, tau: .9 }).saw(152, .4, { f1: 27, tau: .9 }).lp(900).env(.02, .9).drive(2.2); yield;
  for (const [at, z] of [[.25, .8], [.75, 1.1], [1.2, .9]]) { const b = yield* boom(r, { size: z, sec: 1.4, metal: .9, debris: 12, zap: 8, sr }); out.forEach((o, i) => o.add(b[i], .55, at)); yield; }
  const b = yield* boom(r, { size: 6, sec: 4.3, crack: 1, metal: .9, debris: 60, zap: 20, drive: 3, sr }); out.forEach((o, i) => o.add(fall, .6).add(b[i], 1.15, 1.85)); return out;
});

/* -- explosions -- */
const bang = { pri: 8, rev: .5, ref: 14, far: 240, cap: 4, gap: .03, vary: .05, first: 4 };
define('exp_grenade', { ...bang, v: 3, db: -9.5, duck: .55 }, r => boom(r, { size: 1, sec: 2, crack: 1.2, metal: .35 }));
define('exp_rocket', { ...bang, v: 3, db: -8.5, duck: .65 }, r => boom(r, { size: 1.7, sec: 2.5, crack: 1, metal: .3 }));
define('exp_shell', { ...bang, v: 3, db: -9.5, duck: .5 }, r => boom(r, { size: 1.4, sec: 2.1, crack: .7, metal: .1, debris: 36, drive: 3 }));
define('exp_orbital', { ...bang, v: 2, db: -7.5, duck: .6, ref: 20, cap: 5, pri: 9 }, function* (r) { const p = yield* boom(r, { size: 3.4, sec: 3, crack: 1.4, metal: .1, debris: 44, drive: 3 }); for (const s of p) s.add(nwave(.0011, 32000), 1.3); return p; });
define('exp_enemy', { ...bang, v: 2, db: -13, pri: 6, ref: 9, far: 130, duck: .15 }, r => boom(r, { size: .6, sec: 1.3, metal: .9, debris: 20, zap: 8 }));
define('exp_building', { ...bang, v: 2, db: -11, pri: 7, ref: 11, far: 150, duck: .3 }, function* (r) { const p = yield* boom(r, { size: 1.2, sec: 2.3, crack: .5, metal: .95, debris: 44 }); for (const s of p) s.modes(plate(r, 150, 8, .3, .85), .35, .03).add(S(1.2, 32000).noise(r).bp(420, .7).shape(t => exp(-pow((t - .35) / .2, 2)) * min(1, t / .05)), .8); return p; });
define('orbital_in', { ...bang, v: 2, db: -16, pri: 8, ref: 25, cap: 4 }, r => S(.7).noise(r).wah('bp', t => 5200 - 4300 * min(1, t / .6), 2.4).shape(t => pow(min(1, t / .62), 2) * min(1, max(0, .7 - t) / .03)));
define('fall_metal', { ...bang, v: 3, db: -20, pri: 3, ref: 6, far: 60 }, r => scatter(S(1.3), r, 26, .1, 1.1, 500, 2600, .6, { metal: 1, dec: .04, fall: 1.4 }));

/* -- bullet impacts, for fx.js or whoever wants them: play('impact_' + surface, {pos}) -- */
const hitAt = { v: 4, db: -24, pri: 3, ref: 4, far: 55, rev: .2, cap: 4, gap: .03, vary: .1, first: 5 };
define('impact_snow', { ...hitAt, db: -28 }, r => S(.16).add(S(.14).noise(r).bp(1500, .7).env(.0006, .018), 1).tone(170, 80, .01, .7, .001, .016));
define('impact_rock', { ...hitAt }, r => scatter(S(.3).add(S(.06).noise(r).bp(2600, .8).env(.0001, .006), 1.6).tone(420, 160, .006, .7, .0005, .012), r, 8, .015, .22, 1800, 5200, .3, { metal: 0, dec: .008 }));
define('impact_metal', { ...hitAt, db: -21 }, r => S(.4).add(S(.03).noise(r).hp(2500).env(.0001, .0025), 1).modes(plate(r, pick(r, 900, 1500), 7, .055, .9), .55).tone(300, 180, .008, .5, .0005, .012));
define('impact_ore', { ...hitAt }, r => S(.3).add(S(.05).noise(r).bp(3200, .9).env(.0001, .005), 1.4).modes(plate(r, pick(r, 1900, 2600), 5, .03), .35));
define('impact_enemy', { ...hitAt, db: -21, v: 5 }, r => S(.24).tone(230, 125, .01, .9, .0006, .02).add(S(.08).noise(r).bp(760, .6).env(.0004, .013), 2.6).add(S(.02).noise(r).hp(2800).env(.0001, .0022), .7).drive(1.6).modes(plate(r, pick(r, 1300, 1900), 4, .014), .14)); // cloth and ceramic plate
define('impact_dirt', { ...hitAt, db: -26 }, r => { const s = S(.24).add(S(.12).noise(r).bp(900, .6).env(.0005, .018), 1.3).tone(210, 95, .01, .8, .001, .016); for (let i = 0; i < 12; i++) s.add(S(.01).noise(r).bp(pick(r, 1800, 5200), 1.4).env(.0003, .002), pick(r, .1, .35), .02 + r() * .15); return s; });
define('impact_mud', { ...hitAt, db: -27 }, r => S(.22).add(S(.16).noise(r).wah('bp', t => 420 + 1700 * exp(-t / .018), 1.1).env(.0006, .022), 1.5).tone(180, 80, .012, .8, .001, .02));
define('impact_sand', { ...hitAt, db: -28 }, r => S(.22).add(S(.18).noise(r).wah('bp', t => 700 + 2600 * min(1, t / .07), .8).shape(t => min(1, t / .002) * exp(-t / .035)), 1).tone(150, 70, .012, .8, .001, .018));
define('impact_grass', { ...hitAt, db: -28 }, r => S(.2).add(S(.1).noise(r).bp(700, .6).env(.0005, .016), 1.2).tone(180, 85, .01, .8, .001, .016).add(S(.14).noise(r).bp(3600, .8).env(.004, .025), .35, .008));
define('impact_wood', { ...hitAt, db: -23 }, r => { const s = S(.26).add(S(.02).noise(r).hp(1800).env(.0001, .002), .9).modes([[pick(r, 390, 470), .8, .03], [pick(r, 760, 900), .5, .02], [pick(r, 1500, 1800), .3, .01]], .9).tone(240, 150, .008, .8, .0005, .014); for (let i = 0; i < 6; i++) s.add(S(.008).noise(r).bp(pick(r, 1800, 4200), 1.5).env(.0002, .002), pick(r, .1, .35), .02 + r() * .1); return s; });
define('impact_ash', { ...hitAt, db: -28 }, r => { const s = S(.22).add(S(.16).noise(r).bp(620, .6).env(.0008, .024), 1.2).tone(150, 72, .012, .8, .001, .018); for (let i = 0; i < 10; i++) s.modes([[pick(r, 2800, 6400), .14, .005]], pick(r, .3, 1), .01 + r() * .13); return s; });
define('ricochet', { ...hitAt, v: 4, db: -26, cap: 2, gap: .25, far: 40 }, r => { const f = pick(r, 2600, 3800); return S(.55).fm(f, 1.003, 1.2, .8, .004, .13, { f1: f * .42, tau: .22 }).add(S(.02).noise(r).hp(3000).env(.0001, .002), .6); });

/* -- factory one-shots -- */
const work = { pri: 5, ref: 6, far: 60, rev: .15, first: 4 };
define('place', { ...work, v: 4, db: -19, cap: 3, gap: .04, pri: 7 }, r => S(.55).add(hiss(r, .12, 3300, .03), .3).tone(165, 78, .02, 1, .001, .05, .03).add(S(.12).noise(r).bp(620, .6).env(.0006, .018), 2, .03).modes(plate(r, 280, 7, .07, .88), .7, .031).add(click(r, 1300, .02), .8, .03).add(click(r, 2300, .01), .5, .12).add(click(r, 2500, .01), .45, .165).drive(1.4));
define('place_big', { ...work, v: 2, db: -15.5, cap: 2, gap: .06, pri: 7 }, r => S(1).add(servo(r, .2, 210, 120), .4).tone(135, 54, .035, 1.4, .001, .1, .09).add(S(.25).noise(r).bp(460, .5).env(.001, .04), 3.6, .09).modes(plate(r, 190, 8, .13, .9), .8, .092).add(click(r, 1000, .03), .9, .09).add(hiss(r, .5, 3000, .1), .5, .17).add(click(r, 1900, .014), .6, .3).add(click(r, 2100, .014), .55, .37).drive(1.6));
define('place_belt', { ...work, v: 5, db: -24, cap: 3, gap: .035, vary: .05, pri: 6 }, r => S(.2).add(thud(170, 95, .018), 1).add(click(r, pick(r, 1400, 1900), .013), .9).add(click(r, 2700, .008), .4, .045));
define('remove', { ...work, v: 3, db: -20, cap: 3, gap: .05, pri: 6 }, r => S(.55).add(click(r, 1700, .014), .7).add(click(r, 1450, .014), .7, .06).add(servo(r, .24, 170, 420, .15), .5, .08).add(S(.3).noise(r).wah('bp', t => 600 + 3200 * t / .3, 1).shape(t => sin(PI * min(1, t / .3))), .5, .1).add(thud(110, 80, .03), .8, .3));
ui('deny', { v: 1, db: -21, cap: 1, gap: .15 }, () => S(.3).saw(116.5, .5, { square: true }).saw(123.5, .5, { square: true }).lp(1100, .9).shape(t => (t < .085 ? 1 : t < .115 ? 0 : 1) * min(1, t / .004) * min(1, max(0, .28 - t) / .06)).drive(1.2));
ui('recipe', { v: 1, db: -21, cap: 1 }, r => S(.45).add(click(r, 1800, .012), .8).add(click(r, 2200, .012), .7, .05).modes(bell(hz(74), .1), .3, .09).modes(bell(hz(81), .14), .3, .16));
ui('rotate', { v: 2, db: -26, cap: 2 }, r => S(.12).add(click(r, 1900, .01), .8).add(click(r, 2500, .008), .5, .03));
ui('build_on', { db: -23 }, r => S(.5).add(servo(r, .2, 260, 620, .12), .5).add(click(r, 1700, .014), .8, .15).modes(bell(hz(81), .09), .2, .16));
ui('build_off', { db: -25 }, r => S(.4).add(servo(r, .18, 560, 230, .1), .5).add(click(r, 1200, .014), .8, .13));
define('power_down', { v: 1, db: -18, pri: 9, rev: .3, ref: 60, far: 400, cap: 1, gap: 1, duck: .3, first: 5 }, function* (r) { const s = S(2.4, 32000).saw(196, .45, { f1: 28, tau: .5 }); yield; s.saw(98.6, .5, { f1: 21, tau: .55 }); yield; s.wah('lp', t => 130 + 2100 * exp(-t / .32), 1.1); yield; return s.shape(t => min(1, t / .01) * exp(-t / .75)).add(click(r, 480, .06, 32000), 1).add(thud(95, 40, .09, 32000), 1).add(S(.3, 32000).noise(r).bp(1400, .7).env(.001, .04), .5).drive(1.5); });
define('power_up', { v: 1, db: -19.5, pri: 8, rev: .3, ref: 60, far: 400, cap: 1, gap: 1, first: 5 }, function* (r) { const s = S(2).add(click(r, 520, .05), 1).add(thud(100, 55, .06), .9), rise = S(1.8).saw(40, .4, { f1: 146.8, tau: .35 }); yield; rise.saw(80.5, .4, { f1: 294, tau: .35 }); yield; rise.wah('lp', t => 200 + 1900 * min(1, t / .8), 1); yield; return s.add(rise.shape(t => min(1, t / .2) * exp(-max(0, t - .8) / .28)), .9).modes(bell(hz(74), .3), .1, .8).drive(1.2); });
define('deliver', { v: 3, db: -35, pri: 2, ref: 7, far: 42, rev: .1, cap: 2, gap: .11, vary: 0, first: 4 }, r => S(.22).add(thud(210, 140, .012), .6).add(S(.02).noise(r).bp(2600, 1).env(.0003, .002), .5).modes(bell(hz(74), .05), .4, .004)); // engine re-pitches this to D minor pentatonic
define('stamp', { ...work, v: 4, db: -27, pri: 2, cap: 3, gap: .12, far: 34 }, r => S(.36).add(hiss(r, .12, 2900, .03), .3).add(thud(130, 70, .03), 1, .05).modes(plate(r, 380, 5, .04), .4, .052).add(hiss(r, .2, 3800, .05), .22, .1));
define('ent_hurt', { ...work, v: 4, db: -19, pri: 5, cap: 4, gap: .06, far: 80, ref: 7 }, r => S(.5).modes(plate(r, pick(r, 230, 360), 8, .1, .87), .5).add(click(r, 1500, .02), .7).add(thud(150, 80, .025), 1).drive(1.7));
define('repair', { ...work, v: 2, db: -23, cap: 2, gap: .2 }, r => { const s = S(.4); for (let i = 0; i < 3; i++) s.add(click(r, pick(r, 1700, 2300), .012), .8, i * .075); return s.modes(bell(hz(81), .07), .14, .22); });
define('pickup', { v: 3, db: -31, pri: 3, ref: 6, far: 50, rev: .05, cap: 2, gap: .09, vary: .03, first: 5 }, r => S(.18).add(click(r, 2300, .014), .6).modes(plate(r, 1500, 4, .03), .35, .025));
ui('research', { db: -16, cap: 1, first: 5 }, function* (r) { const s = S(2.8); let i = -1; for (const m of [62, 69, 74, 77, 81]) { i++; yield; s.modes(bell(hz(m + 12), .5 + i * .06), .24, i * .1).add(S(1.6).saw(hz(m), .3, { ph: r() }).sweep('lp', 1800, 300, .3, .7).env(.05, .3), .24, i * .1); } return s.tone(73.4, 73.4, 1, .6, .02, .5, .4); });
ui('unlock', { db: -16.5, cap: 1, first: 5 }, r => S(2).add(click(r, 700, .05), 1).add(thud(120, 60, .05), 1).add(click(r, 1500, .02), .8, .13).add(servo(r, .3, 180, 520, .2), .35, .15).add(click(r, 900, .04), .9, .46).tone(98, 73.4, .05, .9, .002, .3, .46).modes(bell(hz(74), .4), .22, .48).modes(bell(hz(81), .45), .22, .56).modes(bell(hz(86), .5), .2, .64));
ui('camp_clear', { db: -13.5, cap: 1, duck: .45, first: 6 }, function* (r) { // the motif, landed: D A Bb A, over an open fifth
  const s = S(3.8, 32000).tone(140, 73.4, .05, .7, .002, .35).add(S(1, 32000).noise(r).bp(300, .5).env(.002, .12), 3); yield;
  for (const [at, len, ns] of [[0, .42, [50, 57, 62]], [.45, .24, [57, 64, 69]], [.72, .3, [58, 65, 70]], [1.05, 2.4, [50, 57, 62, 69]]]) { for (const m of ns) s.add(S(len + .3, 32000).saw(hz(m), .4, { ph: r() }).saw(hz(m) * 1.004, .35, { ph: r() }).wah('lp', t => hz(m) * (1.5 + 7 * min(1, t / .06) * exp(-t / (len * .6))), 1.1).shape(t => min(1, t / .02) * (t < len ? 1 : exp(-(t - len) / .08)) * exp(-t / 1.4)), .34, at); yield; }
  return s.drive(1.4).modes(bell(hz(74), .6), .2, 1.05).modes(bell(hz(81), .7), .2, 1.17).modes(bell(hz(86), .8), .18, 1.29);
});
ui('discover', { db: -24, cap: 1, gap: 8, first: 6 }, function* (r) { const s = S(3.6, 32000); for (const m of [50, 57, 64]) { s.add(S(3.6, 32000).saw(hz(m), .3, { ph: r() }).saw(hz(m) * 1.005, .3, { ph: r() }).lp(900).shape(t => sin(PI * min(1, t / 3.6)) ** 2), .5); yield; } return s.modes(bell(hz(76), .7), .14, .5).modes(bell(hz(81), .8), .12, .78); }); // stepping into new country
ui('objective', { db: -20, cap: 1, first: 4 }, () => S(1.2).modes(bell(hz(81), .22), .3).modes(bell(hz(86), .34), .32, .12).tone(146.8, 146.8, 1, .35, .01, .16));

/* -- interface -- */
ui('ui_click', { v: 2, db: -25, cap: 2, gap: .03 }, r => S(.09).add(click(r, 2100, .008), 1).tone(620, 420, .008, .7, .0006, .012));
ui('ui_hover', { v: 2, db: -36, pri: 4, cap: 2, gap: .035 }, r => S(.035).add(S(.02).noise(r).bp(3800, 1.2).env(.0003, .002), 1).tone(1480, 1320, .005, .5, .0005, .004));
ui('ui_open', { db: -26, cap: 1 }, r => S(.4).add(S(.3).noise(r).wah('bp', t => 400 + 2600 * min(1, t / .18), 1).shape(t => sin(PI * min(1, t / .26)) ** 2), .7).add(click(r, 1500, .013), .7, .1).tone(196, 293.7, .04, .35, .01, .06));
ui('ui_close', { db: -28, cap: 1 }, r => S(.3).add(S(.2).noise(r).wah('bp', t => 2600 - 2000 * min(1, t / .16), 1).shape(t => sin(PI * min(1, t / .2)) ** 2), .7).add(click(r, 1200, .012), .7, .07));
ui('view_tac', { db: -20, cap: 1 }, r => S(.95).add(S(.8).noise(r).wah('bp', t => 260 + 1900 * sin(PI * min(1, t / .7)), .9).shape(t => sin(PI * min(1, t / .7)) ** 2), 1.2).add(servo(r, .45, 130, 390, .3), .3).modes(bell(hz(81), .12), .16, .42).modes(bell(hz(88), .12), .12, .48));
ui('view_fps', { db: -20, cap: 1 }, r => S(.8).add(S(.7).noise(r).wah('bp', t => 2100 - 1800 * min(1, t / .5), .9).shape(t => sin(PI * min(1, t / .6)) ** 2), 1.2).add(click(r, 1500, .016), .5, .44).add(thud(120, 70, .03), .7, .44));
ui('ping', { db: -19, cap: 2, gap: .15 }, () => S(.8).modes(bell(hz(86), .2), .5).modes(bell(hz(93), .22), .4, .09));
define('dive', { v: 1, db: -14, pri: 8, rev: .1, cap: 1, vary: 0, first: 4 }, r => { const s = S(5, 32000).noise(r).wah('bp', t => 220 + 1500 * pow(min(1, t / 4), 2), .7).shape(t => t < 4.08 ? .12 + .88 * pow(t / 4.08, 2) : exp(-(t - 4.08) / .11)).shape(t => min(1, t / .3)); s.add(S(4.3, 32000).saw(41, .5, { f1: 88, tau: 3 }).lp(320).shape(t => pow(min(1, t / 4), 2) * min(1, max(0, 4.25 - t) / .2)), 1); return s.tone(135, 48, .045, 1.5, .002, .17, 4.13).add(S(.4, 32000).noise(r).bp(520, .5).env(.001, .06), 4, 4.13).drive(1.6); }); // deployment drop, timed to director.infil

/* -- radio: a squelch, a signal you learn, a squelch -- */
function* radio(r, sec, notes, { f = 1, tail = .12, wave = 1.1 } = {}) {
  const s = S(sec + .3), open = S(.07).noise(r).bp(1900, .8).env(.002, .018); s.add(open, .9);
  for (const [at, m, len, g = 1] of notes) { s.add(S(len + .06).fm(hz(m) * f, 1, wave, .8, .004, 9, { di: 9 }).fm(hz(m) * f * 2.01, .5, .7, .25, .004, 9, { di: 9 }).shape(t => min(1, max(0, len - t) / .012)), g, .05 + at); yield; }
  s.add(S(.16).noise(r).bp(2300, .8).shape(t => min(1, t / .003) * (t < tail ? 1 : exp(-(t - tail) / .006))), .55, .05 + sec);
  yield; return s.add(S(sec + .3).noise(r), .02).hp(430).lp(3300, .9).drive(2).hp(380);
}
ui('radio_warn', { db: -18, cap: 1, first: 4 }, r => radio(r, 1.15, [[0, 69, .16], [.32, 69, .16], [.64, 74, .42]]));
ui('radio_start', { db: -16.5, cap: 1, first: 4 }, r => radio(r, 1.1, [[0, 74, .11], [.13, 68, .11], [.26, 74, .11], [.39, 68, .11], [.58, 69, .4]], { wave: 1.6 }));
ui('radio_boss', { db: -15.5, cap: 1, first: 5 }, r => radio(r, 1.9, [[0, 62, .3], [.36, 62, .3], [.72, 62, .3], [1.1, 68, .7, 1.1]], { wave: 2.4 }));
ui('radio_clear', { db: -19, cap: 1, first: 4 }, r => radio(r, .85, [[0, 74, .13], [.16, 78, .13], [.32, 81, .4]], { wave: .7 }));
ui('radio_core', { db: -15.5, cap: 1, first: 4 }, r => { const n = []; for (let i = 0; i < 6; i++) n.push([i * .13 + (i > 2 ? .12 : 0), i % 3 === 1 ? 76 : 82, .085]); return radio(r, 1, n, { wave: 1.8 }); });
ui('radio_empty', { db: -21, cap: 1, first: 5 }, r => radio(r, .45, [[0, 76, .08], [.12, 76, .08], [.25, 71, .15]]));
ui('radio_join', { db: -21, cap: 1, first: 6 }, r => radio(r, .5, [[0, 69, .1], [.13, 76, .28]], { wave: .8 }));
ui('radio_leave', { db: -21, cap: 1, first: 6 }, r => radio(r, .5, [[0, 76, .1], [.13, 69, .28]], { wave: .8 }));

/* -- vehicles: heavier than anything a man carries. Engines and tracks are loops; drive them with pitch (idle .8 … flat out 1.9) and vol. -- */
const armour = { pri: 8, ref: 16, far: 320, rev: .45, first: 5, vary: .03 };
define('train_horn', { ...armour, v: 2, db: -13, pri: 8, ref: 30, far: 600, rev: .6, cap: 2, gap: 1.5, duck: 0 }, function* (r, k) { const s = S(2.6), on = t => min(1, t / .06) * (t < 1.7 ? 1 : max(0, 1 - (t - 1.7) / .35)) * (t > .55 && t < .72 ? .12 : 1); for (const [f, a] of [[277, .5], [329.6, .42], [415.3, .4], [493.9, .26]]) { s.add(S(2.2).saw(f * (1 + (r() - .5) * .006), .5).lp(2400).shape(on), a); yield; } return s.drive(1.5); });
define('tank_cannon', { ...armour, v: 2, db: -7.5, pri: 10, ref: 24, far: 600, cap: 2, duck: .8, vary: .025 }, function* (r) { const s = shot(r, { ...GUN.tank_cannon, sr: 32000 }); yield; s.modes([[92, .5, .22], [187, .3, .16], [341, .22, .1], [612, .12, .06]], .28, .004); yield; return wide(s, yield* pitTail(r, 3.4, { f0: 2600, f1: 130, dec: .62, slaps: [[.26, .8, 1500], [.55, .6, 950], [.98, .4, 620], [1.5, .22, 420]], g: .5, low: 1.3 })); });
define('autocannon', { ...armour, v: 4, db: -10.5, cap: 4, gap: .05, duck: .3 }, function* (r) { const s = shot(r, { ...GUN.autocannon, sr: 32000 }); yield; return wide(s, yield* pitTail(r, 1.1, { f0: 2100, f1: 190, dec: .17, slaps: [[.15, .45, 1000], [.31, .28, 650]], g: .22, low: 1 })); });
define('mounted_mg', { ...armour, v: 5, db: -12.5, ref: 13, far: 260, cap: 5, gap: .03, duck: .14, vary: .035 }, r => shot(r, GUN.mounted_mg));
define('flak_shot', { ...armour, v: 4, db: -14, ref: 16, far: 340, cap: 6, gap: .03, duck: .12 }, r => shot(r, { ...GUN.mounted_mg, bodyF: 300, low: 1.1, thump: [170, 58, .02, 1.7, .08] }).tone(190, 70, .02, .8, .001, .05));
define('howitzer', { ...armour, v: 2, db: -6, pri: 10, ref: 34, far: 900, cap: 3, duck: .85, vary: .03 }, function* (r) { const s = shot(r, { ...GUN.tank_cannon, len: 2.4, blast: 2, crack: 1.1, thump: [96, 26, .1, 3, .6], bodyF: 190, bodyD: .28, sr: 32000 }); yield; s.modes([[64, .6, .3], [131, .35, .2], [246, .2, .12]], .3, .004); yield; return wide(s, yield* pitTail(r, 4.4, { f0: 1900, f1: 90, dec: .95, slaps: [[.34, .8, 1100], [.8, .6, 700], [1.5, .42, 460], [2.3, .24, 320]], g: .6, low: 1.6 })); });
define('arty_far', { ...armour, v: 3, db: -17, pri: 7, ref: 60, far: 900, cap: 4, duck: 0, rev: .7 }, r => S(2.6, 32000).tone(74, 30, .1, 1.6, .004, .22).add(S(2.4, 32000).noise(r).lp(190).shape(t => min(1, t / .02) * exp(-t / .5)), 3.2).lp(260).drive(1.3));
define('arty_in', { ...foe, v: 3, db: -13, pri: 9, ref: 26, far: 260, rev: .35, cap: 5, vary: .05 }, function* (r) { const s = S(1.75); let p = 0, q = r() * 6; for (let i = 0; i < s.n; i++) { const t = i / SR, k = t / 1.75, f = 1500 - 1080 * k * k; p += TAU * f / SR; q += TAU * f * 1.02 / SR; s.d[i] = (sin(p) + .5 * sin(q)) * (.05 + .95 * k ** 3) * .55 * min(1, (1.75 - t) / .02); if (i % 20000 === 9999) yield; } yield; return s.add(S(1.75).noise(r).wah('bp', t => 1500 - 620 * t, 1.6).shape(t => (.03 + .97 * (t / 1.75) ** 3) * min(1, (1.75 - t) / .02)), 2.6).drive(1.4); });
define('exp_arty', { ...bang, v: 3, db: -6.5, ref: 26, far: 620, duck: .75, rev: .5 }, r => boom(r, { size: 2.6, sec: 3.4, crack: 1.25, metal: .1, debris: 60, drive: 2.6 }));
define('arty_siren', { ...foe, lazy: true, v: 1, db: -15, pri: 9, ref: 50, far: 700, rev: .6, cap: 1, vary: 0 }, function* (r) { const s = S(4.4); let p = 0, q = 0; for (let i = 0; i < s.n; i++) { const t = i / SR, f = 170 + 330 * (1 - exp(-t / .7)) - (t > 3 ? (t - 3) * 150 : 0); p += f / SR; q += f * 1.26 / SR; const a = p % 1 < .5 ? 1 : -1, b = q % 1 < .5 ? 1 : -1; s.d[i] = (a * .6 + b * .4) * min(1, t / .25) * min(1, (4.4 - t) / .9); if (i % 20000 === 9999) yield; } yield; return s.lp(1500).bp(700, .4).drive(1.4); });
define('flak_burst', { ...armour, v: 4, db: -15, ref: 26, far: 420, cap: 6, gap: .04, duck: .1, rev: .5 }, r => { const s = S(.9, 32000).add(nwave(.0004, 32000), 1).add(S(.3, 32000).noise(r).bp(pick(r, 380, 560), .5).env(.0008, .05), 2.6).tone(150, 52, .03, 1.4, .001, .09); for (let i = 0; i < 7; i++) s.add(S(.03, 32000).noise(r).bp(pick(r, 1800, 4800), 2).env(.0003, .003), pick(r, .1, .4), .05 + r() * .3); return s.drive(1.5).lp(5200); });
define('veh_ricochet', { ...armour, v: 6, db: -17, pri: 7, ref: 8, far: 110, rev: .3, cap: 4, gap: .035, vary: .09, duck: .04 }, (r, k) => { // a round on thick plate: hard spang, a dull ring under it, and sometimes the bullet singing off
  const f = pick(r, 620, 980), s = S(.62).add(nwave(.00022), .8).add(S(.03).noise(r).hp(2600).env(.0001, .0022), 1.2).modes(plate(r, f, 8, .1, .92), .5).modes([[pick(r, 205, 260), .7, .06], [pick(r, 410, 520), .5, .05]], .5).tone(260, 140, .01, .7, .0005, .018).drive(1.4);
  if (k % 2 === 0) { const w = pick(r, 2300, 3400); s.fm(w, 1.003, 1.4, .34, .006, .13, { f1: w * pick(r, .34, .5), tau: .2, at: .012 }).add(S(.4).noise(r).wah('bp', t => w * (.4 + .6 * exp(-t / .16)), 5).env(.008, .09), .5, .012); } return s;
});
define('veh_explode', { ...armour, v: 2, db: -7.5, pri: 10, ref: 20, far: 420, rev: .5, cap: 2, gap: .08, duck: .75 }, function* (r) { // charge, then the fuel, then the vehicle comes back down in pieces
  const p = yield* boom(r, { size: 2.4, sec: 3.2, crack: 1.3, metal: .85, debris: 54, drive: 3 }), q = S(3.2, 32000).add(S(1.3, 32000).noise(r).wah('lp', t => 260 + 1500 * exp(-pow((t - .2) / .16, 2)), .8).shape(t => min(1, t / .12) * exp(-max(0, t - .2) / .28)), 1.5, .1); yield;
  q.modes(plate(r, 118, 8, .42, .87), .34, .03).modes(plate(r, 205, 7, .22, .85), .5, .62).add(thud(120, 48, .05, 32000), 1, .62).modes(plate(r, 310, 6, .13, .85), .36, 1.05).add(thud(150, 70, .03, 32000), .6, 1.05); yield; scatter(q, r, 26, .5, 2.4, 380, 2400, .3, { metal: 1, dec: .05, fall: 1.6 }); for (const s of p) s.add(q, .62); return p;
});
const L16 = 22050, motor = { bus: 'sfx', pri: 6, first: 6, rev: .14, cap: 4 };
// One turn of an engine is a set of cylinders that never fire quite alike; repeating the same set gives the lope of an idling diesel.
function* diesel(r, { sec, fires, cyl, f0, f1, dec, noise, nf, knock, kf, lumpy }) {
  const L = S(sec, L16, true), set = []; for (let i = 0; i < cyl; i++) set.push([S(dec * 7, L16).tone(f0 * vary(r, .06), f1, dec * .3, 1, .002, dec).add(S(dec * 5, L16).noise(r).bp(nf * vary(r, .12), .6).env(.0015, dec * .45), noise).add(S(.02, L16).noise(r).bp(kf * vary(r, .15), 1.6).env(.0002, .0022), knock), 1 - lumpy * r(), (r() - .5) * .1]); yield;
  for (let i = 0; i < fires; i++) { const [p, g, off] = set[i % cyl]; L.add(p, g * vary(r, .05), (i + .5 + off) * sec / fires); if (i % 24 === 23) yield; } return L;
}
loop('eng_truck', { ...motor, db: -20, ref: 8, far: 130 }, function* (r) { const L = yield* diesel(r, { sec: 2, fires: 60, cyl: 6, f0: 150, f1: 62, dec: .02, noise: 1.7, nf: 480, knock: .7, kf: 2100, lumpy: .3 }); L.saw(30, .1).saw(60, .12, { wob: 5, wobF: 1 }).hum(121, .16, .3, 3); yield; return L.add(S(2, L16, true).noise(r).bp(900, .6).shape((t, p) => .8 + .2 * sin(p * TAU * 10)), .28).drive(1.7).hp(40).biquad('low', 90, .7, -5).biquad('peak', 430, .6, 9).lp(5600); });
loop('eng_apc', { ...motor, db: -18, ref: 10, far: 170 }, function* (r) { const L = yield* diesel(r, { sec: 2, fires: 72, cyl: 8, f0: 128, f1: 50, dec: .024, noise: 1.9, nf: 380, knock: .55, kf: 1700, lumpy: .34 }); L.saw(36, .16).saw(72, .16, { wob: 7, wobF: 1.5 }); yield; L.hum(1840, .045, .25, 2.5).hum(2764, .02, .3, 4); yield; return L.add(S(2, L16, true).noise(r).bp(1500, .8), .22).add(S(2, L16, true).noise(r).lp(200), .5).drive(1.9).hp(38).biquad('low', 80, .7, -5).biquad('peak', 360, .6, 9).lp(6000); }); // the thin note on top is the turbo
loop('eng_tank', { ...motor, db: -16, pri: 7, ref: 14, far: 260, rev: .2 }, function* (r) { const L = yield* diesel(r, { sec: 2.4, fires: 96, cyl: 12, f0: 105, f1: 38, dec: .034, noise: 2.1, nf: 260, knock: .35, kf: 1300, lumpy: .42 }); L.saw(40, .26, { wob: 9, wobF: 1.25 }).saw(20, .2); yield; L.hum(610, .05, .4, 5).hum(1225, .035, .4, 7.5).add(S(2.4, L16, true).noise(r).lp(150), .9); yield; return L.add(S(2.4, L16, true).noise(r).bp(700, .5).shape((t, p) => .75 + .25 * cos(p * TAU * 8)), .5).drive(2.2).hp(30).biquad('low', 66, .7, -4).biquad('peak', 290, .6, 9).lp(5000); });
// Rotors: each blade slaps the air the last one left behind, over a turbine and a gearbox that never quite agree.
function* rotors(r, { sec, slaps, blades, f0, f1, dec, wash, whine, body }) {
  const L = S(sec, L16, true), set = Array.from({ length: blades }, () => S(dec * 8, L16).tone(f0 * vary(r, .05), f1, dec * .4, 1, .006, dec).add(S(dec * 5, L16).noise(r).bp(wash * vary(r, .1), .7).env(.005, dec * .8), 1.5 * vary(r, .15))); yield;
  for (let i = 0; i < slaps; i++) { L.add(set[i % blades], vary(r, .06) * (i % blades ? .9 : 1.12), i * sec / slaps); if (i % 16 === 15) yield; } yield; for (const [f, g, w] of whine) L.hum(f, g, .25, w); yield; L.add(S(sec, L16, true).noise(r).bp(body, .5).shape((t, p) => .55 + .45 * cos(p * TAU * slaps)), .7); yield; return L.add(S(sec, L16, true).noise(r).bp(2600, .8), .1).drive(1.8).hp(32);
}
loop('heli_loop', { ...motor, db: -15.5, pri: 8, ref: 13, far: 330, rev: .22 }, r => rotors(r, { sec: 2, slaps: 34, blades: 4, f0: 96, f1: 44, dec: .021, wash: 520, whine: [[1310, .05, 2], [1964, .03, 3], [655, .06, 1]], body: 620 }));
loop('shrike_loop', { ...motor, db: -14, pri: 8, ref: 24, far: 460, rev: .35 }, r => rotors(r, { sec: 2, slaps: 26, blades: 5, f0: 78, f1: 34, dec: .032, wash: 380, whine: [[980, .06, 2], [1475, .04, 5], [488, .05, 1]], body: 420 }));
loop('cram_loop', { ...motor, db: -9, pri: 9, ref: 24, far: 520, rev: .4, cap: 3 }, function* (r) { const L = S(1, L16, true), n = 70, set = Array.from({ length: 5 }, () => S(.05, L16).tone(180 * vary(r, .06), 62, .005, 1, .0004, .009).add(S(.03, L16).noise(r).bp(1250 * vary(r, .15), .5).env(.0003, .006), 2.2)); yield; for (let i = 0; i < n; i++) L.add(set[i % 5], vary(r, .1), i / n); yield; return L.add(S(1, L16, true).noise(r).bp(620, .5), .35).saw(70, .3).drive(2.4).lp(6500); });
loop('heli_fall', { ...motor, db: -13, pri: 9, ref: 22, far: 420, rev: .3 }, function* (r) { const L = yield* rotors(r, { sec: 2, slaps: 14, blades: 5, f0: 90, f1: 40, dec: .04, wash: 460, whine: [[720, .1, 3], [1083, .08, 4]], body: 700 }); return L.saw(143, .2, { wob: 18, wobF: 2 }).add(S(2, L16, true).noise(r).bp(1500, .8).shape((t, p) => .4 + .6 * pow(.5 + .5 * sin(p * TAU * 2), 2)), .5).drive(1.4); });
loop('tracks', { ...motor, db: -20, ref: 10, far: 150, first: 6 }, function* (r) { // shoes slapping round the sprocket, with a dry pin squealing somewhere in the run. Pitch follows ground speed.
  const L = S(2, L16, true), n = 26; for (let i = 0; i < n; i++) { const at = i * 2 / n + r() * .012, g = pick(r, .55, 1) * (i % 2 ? .8 : 1); L.modes(plate(r, pick(r, 300, 430), 6, .035, .85), g * .5, at).add(thud(150, 74, .016, L16), g, at).add(click(r, pick(r, 900, 1700), .016, L16), g * .7, at + pick(r, .012, .03)); if (i % 6 === 5) yield; }
  for (const [at, f, l] of [[.3, 1450, .2], [1.02, 1620, .14], [1.55, 1380, .26]]) L.add(S(l, L16).fm(f, 1.5, 1.2, .5, .04, 9, { f1: f * 1.12, tau: l, di: 9 }).shape(t => sin(PI * min(1, t / l)) ** 2 * (.7 + .3 * sin(t * 260))), .22, at); yield;
  return L.add(S(2, L16, true).noise(r).bp(1300, .5).shape((t, p) => .55 + .45 * cos(p * TAU * n)), .3).add(S(2, L16, true).noise(r).lp(220).shape((t, p) => .6 + .4 * cos(p * TAU * n)), .9).drive(1.6);
});
loop('turret_turn', { ...motor, db: -25, pri: 5, ref: 6, far: 70, rev: .1 }, r => { const L = S(1.2, L16, true).saw(410, .34, { wob: 8, wobF: 5 }).saw(822, .2, { square: true }).hum(1645, .2, .3, 30).hum(2470, .09, .5, 30).saw(102, .22); return L.add(S(1.2, L16, true).noise(r).bp(2600, .9).shape((t, p) => .6 + .4 * cos(p * TAU * 36)), .3).bp(1300, .4).gain(1.8).lp(4800).drive(1.3); });

/* -- machine loops -- */
const L22 = 22050, mech = { ref: 5, far: 55, rev: .08, first: 4 };
loop('belt_loop', { ...mech, db: -30 }, function* (r) { const L = S(2, L22, true).noise(r).lp(240, .8).gain(2.2); yield; L.add(S(2, L22, true).noise(r).bp(1500, .5).shape((t, p) => .6 + .4 * cos(p * TAU * 12)), .3); yield; for (let i = 0; i < 24; i++) L.add(click(r, pick(r, 800, 2200), .014, L22), pick(r, .15, .5) * (i % 3 ? .6 : 1), i / 12 + r() * .012); return L.hum(98, .1, .5, 6); });
loop('drill_loop', { ...mech, db: -24, ref: 6, far: 65 }, function* (r) { const L = S(1.6, L22, true).saw(55, .5, { wob: 12, wobF: 5 }).saw(110.6, .3).lp(700); yield; L.add(S(1.6, L22, true).noise(r).bp(620, .9).shape((t, p) => .5 + .5 * pow(.5 + .5 * cos(p * TAU * 28), 2)), 1.6).add(S(1.6, L22, true).noise(r).bp(2300, 1).shape((t, p) => .4 + .6 * pow(.5 + .5 * cos(p * TAU * 28 + 1), 3)), .7); yield; for (let i = 0; i < 46; i++) L.add(S(.03, L22).noise(r).bp(pick(r, 500, 3000), 1.6).env(.0005, pick(r, .003, .01)), pick(r, .3, 1), r() * 1.6); return L.drive(1.5); });
loop('furnace_loop', { ...mech, db: -26, ref: 5 }, function* (r) { const L = S(3, L22, true).noise(r).lp(330, .7).gain(3).shape((t, p) => .8 + .2 * sin(p * TAU * 7) * sin(p * TAU * 3)); yield; L.add(S(3, L22, true).noise(r).bp(900, .6).shape((t, p) => .7 + .3 * sin(p * TAU * 11 + 1)), .5).saw(100, .1).hum(100, .3).hum(200, .2, .3, 9); yield; for (let i = 0; i < 40; i++) L.add(S(.02, L22).noise(r).bp(pick(r, 2500, 6500), 1.4).env(.0002, pick(r, .0008, .003)), pick(r, .15, .6), r() * 3); return L; });
loop('assembler_loop', { ...mech, db: -26 }, r => { // four-beat work cycle: reach, press, vent, return
  const L = S(2.4, L22, true).hum(120, .06).add(S(2.4, L22, true).noise(r).lp(300), .25), B = .6, sv = (a, b, l) => servo(r, l, a, b, l * .5, L22);
  L.add(sv(240, 480, .34), .5, 0).add(click(r, 900, .025, L22), .8, B).add(thud(130, 66, .035, L22), 1.3, B).modes(plate(r, 340, 6, .06), .35, B).add(hiss(r, .3, 3600, .06, L22), .5, B * 1.35);
  return L.add(sv(480, 230, .3), .45, B * 2).add(click(r, 1700, .012, L22), .5, B * 2.62).add(click(r, 1850, .012, L22), .5, B * 2.87).add(thud(150, 90, .02, L22), .8, B * 3).add(click(r, 1300, .016, L22), .6, B * 3).add(sv(300, 420, .16), .3, B * 3.4);
});
loop('generator_loop', { ...mech, db: -23, ref: 6, far: 70 }, function* (r) { const L = S(1.5, L22, true); for (let i = 0; i < 21; i++) L.add(S(.16, L22).tone(150, 78, .012, .9, .002, .022).add(S(.08, L22).noise(r).bp(420, .6).env(.001, .012), 2.4), i % 3 ? .8 : 1.1, i * 1.5 / 21 + r() * .0015); yield; L.saw(70, .18).hum(140, .16).hum(1130, .035, .3, 14).hum(1698, .02); return L.add(S(1.5, L22, true).noise(r).bp(420, .7), .35).drive(1.4); });
loop('tesla_loop', { ...mech, db: -28, ref: 5, far: 45 }, r => { const L = S(2, L22, true).saw(100, .25).hum(100, .4).hum(300, .2, .4, 7).hum(500, .1).bp(300, .4).gain(1.6); for (let i = 0; i < 56; i++) L.add(S(.014, L22).noise(r).bp(pick(r, 3000, 8000), 1.2).env(.0001, pick(r, .0005, .002)), pick(r, .1, .6), pow(r(), 1.3) * 2); return L; });
loop('lab_loop', { ...mech, db: -31, ref: 4, far: 32 }, r => { const L = S(4, L22, true).hum(146.75, .16, .5, .5).hum(220.25, .1, .6, .25).add(S(4, L22, true).noise(r).bp(700, .7), .2); for (let i = 0; i < 16; i++) L.modes([[hz([74, 77, 81, 84, 86][floor(r() * 5)]), .3, .03]], pick(r, .2, .6), i * .25 + (r() < .3 ? .125 : 0)); for (let i = 0; i < 18; i++) L.add(S(.05, L22).tone(pick(r, 300, 500), 900, .02, .5, .003, .01), .3, r() * 4); return L; });
loop('core_loop', { ...mech, db: -25, ref: 9, far: 70 }, function* (r) { const L = S(4, L22, true).hum(36.75, .3).hum(73.5, .6, .25, .5).hum(110, .45, .3, .25).hum(146.75, .4, .5, .75); yield; L.hum(220.25, .26, .7, .5).hum(293.5, .12, .8, .25); yield; return L.saw(73.25, .3, { wob: 5, wobF: .5 }).wah('lp', (t, p) => 780 + 380 * sin(p * TAU), 1.2).add(S(4, L22, true).noise(r).bp(1800, 1.2).shape((t, p) => .5 + .5 * sin(p * TAU * 2)), .06).add(S(4, L22, true).noise(r).lp(130), .7); });
loop('arm_loop', { ...mech, db: -33, ref: 4, far: 26 }, r => { const L = S(1.4, L22, true); L.add(servo(r, .3, 420, 700, .15, L22), .5).add(click(r, 1900, .01, L22), .7, .36).add(servo(r, .3, 700, 400, .15, L22), .5, .7).add(click(r, 1500, .012, L22), .7, 1.06); return L.add(S(1.4, L22, true).noise(r).lp(400), .08); });
loop('repair_loop', { ...mech, bus: 'sfx', db: -22, pri: 7, first: 5 }, r => { const L = S(1, L22, true).saw(100, .4, { square: true }).noise(r, .7).bp(2600, .6).shape((t, p) => .55 + .45 * abs(sin(p * TAU * 25)) * (.6 + .4 * sin(p * TAU * 3))); for (let i = 0; i < 44; i++) L.add(S(.012, L22).noise(r).bp(pick(r, 3000, 8500), 1.2).env(.0001, .0012), pick(r, .3, 1), r()); return L.drive(1.6); });

/* -- enemy loops -- */
const beast = { bus: 'sfx', pri: 5, first: 5, rev: .15 };
loop('drone_loop', { ...mech, db: -25, ref: 4, far: 40 }, r => { // four small rotors, never quite together
  const L = S(1, L22, true).saw(172, .3, { wob: 6, wobF: 5 }).saw(177, .26, { wob: 7, wobF: 4 }).hum(344, .3, .5, 31).hum(690, .2, .55, 62).hum(1376, .1, .6, 62).bp(620, .4).gain(1.5); return L.add(S(1, L22, true).noise(r).bp(2600, .8), .22).drive(1.2);
});
loop('saw_loop', { ...beast, db: -22, ref: 6, far: 55 }, r => { const L = S(1, L22, true).saw(622, .3, { wob: 10, wobF: 6 }).hum(1244, .3, .5, 31).hum(2131, .22, .6, 31).hum(3407, .14, .5, 62).hum(4980, .08, .6, 31).saw(62, .35).bp(1500, .35).gain(1.6); return L.add(S(1, L22, true).noise(r).bp(4300, .9).shape((t, p) => .45 + .55 * pow(.5 + .5 * cos(p * TAU * 31), 2)), .6).drive(1.5); });
loop('dredge_loop', { ...beast, lazy: true, db: -20, pri: 8, ref: 18, far: 260, rev: .25, first: 6 }, function* (r) {
  const L = S(4, L22, true); for (let i = 0; i < 32; i++) L.add(S(.3, L22).tone(66, 30, .02, 1.2, .003, .05).add(S(.12, L22).noise(r).lp(300).env(.002, .02), .9), i % 4 ? .75 : 1.15, i * .125 + r() * .004); yield;
  L.saw(36.75, .4, { wob: 14, wobF: 1 }).saw(55, .22).lp(600); yield; for (let i = 0; i < 20; i++) L.modes(plate(r, pick(r, 170, 420), 6, .07, .85), pick(r, .08, .28), i * .2 + r() * .03); yield;
  return L.add(S(4, L22, true).noise(r).bp(900, .6).shape((t, p) => .5 + .5 * sin(p * TAU * 4) ** 2), .5).drive(1.9);
});
loop('train_loop', { ...beast, lazy: true, db: -20, pri: 7, ref: 16, far: 260, rev: .3, first: 5 }, function* (r) { // a big slow diesel, and wheels over the joints
  const L = S(3, L22, true); for (let i = 0; i < 36; i++) L.add(S(.22, L22).tone(92, 44, .02, 1.1, .003, .04).add(S(.1, L22).noise(r).lp(420).env(.002, .018), .8), i % 3 ? .7 : 1, i / 12 + r() * .003); yield; L.saw(48, .3, { wob: 6, wobF: 1 }).saw(72.5, .16).lp(700); yield; for (let i = 0; i < 3; i++) for (const d of [0, .13, .46, .59]) L.modes([[310, .5, .03], [730, .4, .02], [1490, .22, .012]], .34, i + d); yield; return L.add(S(3, L22, true).noise(r).bp(1500, .5).shape((t, p) => .6 + .4 * sin(p * TAU * 6)), .28).drive(1.7);
});
loop('rocket_loop', { ...beast, db: -19, pri: 6, ref: 7, far: 90, first: 4 }, r => S(.8, L22, true).noise(r).bp(650, .5).gain(2).add(S(.8, L22, true).noise(r).bp(2700, .7).shape((t, p) => .6 + .4 * sin(p * TAU * 33)), .7).hum(180, .15).drive(1.6));
loop('gunship_loop', { ...beast, lazy: true, db: -20, pri: 7, ref: 45, far: 240, first: 6 }, r => { const L = S(2, L22, true).hum(900, .06, .3, 3).hum(1347, .05).hum(1802, .03).add(S(2, L22, true).noise(r).bp(1300, .5), .3); for (let i = 0; i < 22; i++) L.add(S(.12, L22).tone(84, 44, .02, 1, .004, .025).add(S(.08, L22).noise(r).bp(480, .8).env(.004, .014), 1.2), i % 2 ? .8 : 1, i / 11); return L.drive(1.4); });

/* -- air -- */
const air = { pri: 2, bus: 'bed', rev: 0, first: 3 };
function* gusty(r, sec, parts) { const out = []; for (let c = 0; c < 2; c++) { const L = S(sec, L22, true); for (const [f, q, g, dep, k] of parts) { const a = r() * TAU, b = r() * TAU; L.add(S(sec, L22, true).noise(r).wah('bp', (t, p) => f * (1 + dep * (.6 * sin(p * TAU * k + a) + .4 * sin(p * TAU * (k * 2 + 1) + b))), q).shape((t, p) => .62 + .38 * (.6 * sin(p * TAU * k + a) + .4 * sin(p * TAU * (k * 2 + 1) + b))), g); yield; } out.push(L); } return out; }
loop('wind_loop', { ...air, db: -30 }, r => gusty(r, 9, [[210, .7, 1.4, .3, 2], [520, .8, .6, .35, 3], [90, .7, 1.5, .1, 1]]));
loop('whistle_loop', { ...air, db: -34 }, r => gusty(r, 7, [[1150, 7, 1, .16, 2], [1720, 9, .6, .12, 3], [760, 6, .8, .14, 1]]));
loop('storm_loop', { ...air, db: -24 }, r => gusty(r, 8, [[300, .5, 1.4, .35, 3], [1100, .6, .5, .4, 4], [120, .7, 1.8, .2, 2], [3600, .6, .16, .25, 5]]));
loop('grit_loop', { ...air, lazy: true, db: -28, first: 5 }, function* (r) { const out = []; for (let c = 0; c < 2; c++) { const a = r() * TAU, L = S(6, L22, true).noise(r).bp(4300, .8).shape((t, p) => .4 + .6 * pow(.5 + .5 * sin(p * TAU * 3 + a + .6 * sin(p * TAU * 2)), 2)); yield; for (let i = 0; i < 260; i++) L.add(S(.008, L22).noise(r).bp(pick(r, 3000, 8500), 1.8).env(.0002, pick(r, .0005, .0014)), pick(r, .3, 1.5), r() * 6); out.push(L); yield; } return out; }); // sand on sheet steel
loop('rain_loop', { ...air, lazy: true, db: -23.5, first: 5 }, function* (r) { const out = []; for (let c = 0; c < 2; c++) { const L = S(5, L22, true).noise(r).bp(3100, .35).add(S(5, L22, true).noise(r).bp(620, .7), .35); L.gain(.6); yield; for (let i = 0; i < 420; i++) L.add(S(.014, L22).noise(r).bp(pick(r, 1500, 7500), 2.2).env(.0002, pick(r, .0008, .003)), pick(r, .3, 1.6), r() * 5); yield; for (let i = 0; i < 26; i++) L.tone(pick(r, 700, 1100), pick(r, 1500, 2300), .012, pick(r, .1, .3), .001, .012, r() * 4.8); out.push(L); yield; } return out; });
loop('leaves_loop', { ...air, lazy: true, db: -30, first: 5 }, r => gusty(r, 8, [[620, .5, 1, .3, 2], [1500, .6, .75, .3, 3], [3400, .7, .28, .2, 1]])); // conifers: one long breath, no rattle
loop('grass_loop', { ...air, lazy: true, db: -31, first: 5 }, r => gusty(r, 7, [[2300, .6, 1, .35, 2], [4900, .8, .6, .25, 3], [380, .7, .5, .3, 1]]));
loop('insect_loop', { ...air, lazy: true, db: -35, first: 6 }, function* (r) { // a dozen crickets, each with its own pitch, rate and place, over a thin cicada haze
  const out = [S(5, L22, true), S(5, L22, true)]; for (const o of out) o.noise(r).bp(6900, 6).shape((t, p) => .35 + .3 * sin(p * TAU * 200) + .3 * sin(p * TAU * 2 + 1)).gain(.5); yield;
  for (let c = 0; c < 11; c++) { const f = pick(r, 3900, 5300), n = 6 + floor(r() * 9), pan = r(), g = pow(r(), 1.6) * .5 + .06, ph = r() * 5, pulses = 2 + floor(r() * 3); for (let i = 0; i < n; i++) { if (r() < .12) continue; const at = (ph + i * 5 / n) % 5; for (let k = 0; k < pulses; k++) { const s = S(.02, L22).tone(f, f * .985, .01, 1, .004, 9).shape(t => sin(PI * min(1, t / .019)) ** 2); out[0].add(s, g * sqrt(1 - pan), (at + k * .026) % 5); out[1].add(s, g * sqrt(pan), (at + k * .026) % 5); } } yield; } return out;
});
loop('ash_loop', { ...air, lazy: true, db: -30, first: 6 }, function* (r) { const out = yield* gusty(r, 8, [[58, .8, 2.4, .2, 1], [130, .8, 1.1, .25, 2], [2700, .9, .1, .3, 3]]); for (const o of out) for (let i = 0; i < 26; i++) o.add(S(.12, L22).tone(pick(r, 70, 110), pick(r, 130, 210), .03, 1, .006, .02), pick(r, .04, .2), r() * 8); return out; }); // ground that is not quite solid
const far = { pri: 1, bus: 'bed', ref: 40, far: 400, rev: .8, cap: 2, vary: .1, first: 6 };
define('gust', { ...far, v: 2, db: -25, rev: .2 }, r => gusted(r)); function* gusted(r) { const out = []; for (let c = 0; c < 2; c++) { out.push(S(4.2, L22).noise(r).wah('bp', t => 260 + 760 * sin(PI * t / 4.2) ** 2 * (1 + .2 * sin(t * 5 + c)), .8).shape(t => sin(PI * min(1, t / 4.2)) ** 2)); yield; } return out; }
define('ice', { ...far, lazy: true, v: 4, db: -26 }, r => { const s = S(2.2, L22), f = pick(r, 1700, 3000); s.fm(f, 1.01, .8, .8, .001, .09, { f1: f * .12, tau: .045 }).fm(f * .7, 1.01, .6, .4, .001, .14, { f1: f * .1, tau: .07, at: .05 }).tone(70, 34, .06, 1, .003, .25, .02); for (let i = 0; i < 9; i++) s.add(S(.02, L22).noise(r).bp(pick(r, 900, 3800), 1.5).env(.0003, .003), pick(r, .2, .8), r() * .6); return s.lp(3600); }); // plate ice cracks as a falling chirp
define('groan', { ...far, v: 3, db: -28 }, function* (r) { const len = pick(r, 2.6, 3.6), s = S(len, L22), f = pick(r, 62, 96), a = r() * 6; let p = 0; for (let i = 0; i < s.n; i++) { const t = i / L22, h = f * (1 + .16 * sin(t * 1.9 + a) + .05 * sin(t * 7.3)); p += h / L22; p -= floor(p); s.d[i] = (p < .08 ? 1 : 0) - .08 + (p * 2 - 1) * .2; } yield; const o = S(len, L22); for (const [m, q, g] of [[310, 14, 1], [520, 18, .8], [845, 20, .55], [1370, 22, .3]]) { const c = S(len, L22); c.d.set(s.d); o.add(c.bp(m * vary(r, .1), q), g * 3); yield; } return o.add(s.lp(260), .5).shape(t => sin(PI * min(1, t / len)) ** 1.5 * (.7 + .3 * sin(t * 13 + a))); });
define('thunder', { ...far, lazy: true, v: 2, db: -21, ref: 90, far: 900, rev: .5, pri: 3 }, function* (r) { const out = []; for (let c = 0; c < 2; c++) { const s = S(6, 16000).noise(r).lp(260, .6).lp(380, .6), b = []; for (let i = 0; i < 7; i++) b.push([pow(r(), 1.5) * 3.6, pick(r, .3, 1), pick(r, .25, .7)]); yield; s.shape(t => { let a = 0; for (const [at, g, d] of b) if (t > at) a += g * min(1, (t - at) / .05) * exp(-(t - at) / d); return a * min(1, (6 - t) / 1.2); }); out.push(s); yield; } return out; });
define('rockfall', { ...far, lazy: true, v: 3, db: -28 }, r => { const s = S(2.6, L22); for (let i = 0; i < 44; i++) { const at = pow(r(), .8) * 2.2, f = pick(r, 500, 2600); s.add(S(.03, L22).noise(r).bp(f, 1.8).env(.0004, pick(r, .003, .009)), pick(r, .2, 1) * exp(-at * .7), at).tone(f * .3, f * .2, .01, .4 * exp(-at * .7), .001, .012, at); } return s; });
define('drip', { ...far, lazy: true, v: 4, db: -32, ref: 12, far: 90, rev: .9 }, r => { const s = S(.4, L22), f = pick(r, 900, 1500); return s.tone(f, f * 1.9, .02, 1, .001, .022).tone(f * 1.4, f * 2.3, .02, .5, .001, .016, pick(r, .07, .16)); });
// One living voice each: whistled glides, not samples
const chirp = (s, at, len, a, b, g, wob = 0, wf = 28) => { const { d, sr } = s, i0 = round(at * sr), n = min(round(len * sr), s.n - i0); let p = 0; for (let i = 0; i < n; i++) { const x = i / n, f = a + (b - a) * x + wob * sin(TAU * wf * i / sr); p += TAU * f / sr; d[i0 + i] += (sin(p) + .12 * sin(2 * p)) * g * sin(PI * x) ** 1.4; } return s; };
define('bird', { ...far, lazy: true, v: 7, db: -31, ref: 14, far: 130, rev: .7, vary: .06, cap: 3 }, (r, k) => {
  const s = S(1.7, 32000); let at = 0;
  if (k === 0) for (let i = 0; i < 13; i++, at += .062) chirp(s, at, .05, 4700 - i * 130, 3600 - i * 120, .5 + i * .03); // falling trill
  else if (k === 1) for (let i = 0; i < 3; i++, at += .46) { chirp(s, at, .17, 4300, 4150, 1); chirp(s, at + .2, .2, 3420, 3350, .9); } // two notes, over and over
  else if (k === 2) for (let i = 0; i < 9; i++, at += pick(r, .07, .2)) chirp(s, at, pick(r, .05, .14), pick(r, 2300, 4600), pick(r, 2300, 4600), pick(r, .5, 1), 160, 34); // a warbler making it up
  else if (k === 3) for (let i = 0; i < 15; i++, at += .052 + i * .0006) s.add(S(.02, 32000).noise(r).bp(1500, 1).env(.0002, .002), .8 * (1 - i * .035), at).modes([[870, .5, .012], [1430, .3, .008]], 1 - i * .035, at); // woodpecker
  else if (k === 4) for (let i = 0; i < 22; i++, at += .041) chirp(s, at, .034, 5900, 5100, .7);
  else if (k === 5) for (let i = 0; i < 3; i++, at += .44) s.add(S(.3, 32000).saw(pick(r, 560, 610), .5, { f1: 470, tau: .2 }).noise(r, .35).bp(1350, .9).shape(t => sin(PI * min(1, t / .27)) ** .8 * (.7 + .3 * sin(t * 480))), .9, at); // crow
  else for (let i = 0; i < 5; i++, at += .24) chirp(s, at, .19, 2700 + i * 60, 3050 + i * 60, .9, 40, 11); // slow rising call
  return s;
});
define('lark', { ...far, lazy: true, v: 3, db: -33, ref: 22, far: 160, rev: .3, cap: 1 }, r => { const s = S(3.2, 32000); let at = 0, f = 4200; while (at < 2.95) { const l = pick(r, .03, .09), b = min(6200, max(3000, f + pick(r, -1200, 1200))); chirp(s, at, l, f, b, pick(r, .4, 1), 120, 45); f = r() < .3 ? pick(r, 3200, 5600) : b; at += l + pick(r, .005, .045); } return s.shape(t => sin(PI * min(1, t / 3.2)) ** .6); });
define('hawk', { ...far, lazy: true, v: 2, db: -31, ref: 45, far: 420, rev: 1, vary: .08 }, r => { const s = S(1.5, 32000); chirp(s, 0, .16, 2500, 3250, .7, 90, 60); chirp(s, .14, 1.15, 3250, 2150, 1, 110, 72); return s.add(S(1.3, 32000).noise(r).wah('bp', t => 3200 - 900 * t, 5).shape(t => sin(PI * min(1, t / 1.25))), .5).drive(1.4); });
define('creak', { ...far, lazy: true, v: 4, db: -30, ref: 12, far: 90, rev: .6 }, function* (r) { const len = pick(r, .8, 1.7), s = S(len, L22), f0 = pick(r, 24, 38), b = pick(r, .6, 1.8); let p = 0; for (let i = 0; i < s.n; i++) { const x = i / s.n, f = f0 * (1 + b * sin(PI * x)) * (1 + .1 * sin(x * 31)); p += f / L22; if (p >= 1) { p -= 1; s.d[i] = pick(r, .5, 1); } } yield; const o = S(len, L22), base = pick(r, .85, 1.2); for (const [f, q, g] of [[310, 9, 1], [560, 11, .8], [920, 12, .5], [1650, 12, .25]]) { const c = S(len, L22); c.d.set(s.d); o.add(c.bp(f * base, q), g); yield; } return o.shape((t, x) => sin(PI * x) ** 1.2); }); // a trunk leaning on another
define('vent', { ...far, lazy: true, v: 3, db: -26, ref: 20, far: 180, rev: .5 }, function* (r) { const len = pick(r, 2.4, 3.8), s = S(len, L22).noise(r).wah('bp', t => 900 + 2300 * sin(PI * min(1, t / len)) ** 2, .6); yield; s.shape(t => pow(sin(PI * min(1, pow(t / len, .45))), 1.3) * (.8 + .2 * sin(t * 37))); return s.add(S(len, L22).noise(r).lp(160).shape(t => min(1, t / .1) * exp(-t / .8)), 2.2); });
define('dune_song', { ...far, lazy: true, v: 1, db: -31, ref: 60, far: 500, rev: .4 }, function* (r) { const s = S(7, L22); for (const [f, g] of [[86, .6], [87.3, .5], [172, .3], [259, .16]]) { s.saw(f, g, { wob: 18, wobF: .4, ph: r() }); yield; } return s.lp(420, .8).shape(t => sin(PI * min(1, t / 7)) ** 2 * (.75 + .25 * sin(t * 19))); }); // dunes really do hum when they slip
define('rumble', { ...far, v: 2, db: -26 }, r => S(5, 11025).noise(r).lp(85, .7).lp(120, .7).shape(t => sin(PI * min(1, t / 5)) ** 2 * (.7 + .3 * sin(t * 9))));

/* ------------------------------------------------------------------ finishing ------------------------------------------------------------------ */
// Loudness: loudest 60 ms of the signal after a rough ear weighting (bass counts less, presence counts more).
export function loudness(chs, sr) {
  const win = max(1, floor(.06 * sr)), a1 = 1 - exp(-TAU * 120 / sr), a2 = 1 - exp(-TAU * 1800 / sr), n = chs[0].length; let best = 0, sum = 0, cnt = 0, any = 0, all = 0; const z = new Float64Array(chs.length * 2);
  for (let i = 0; i < n; i++) { for (let c = 0; c < chs.length; c++) { const x = chs[c][i]; z[c * 2] += a1 * (x - z[c * 2]); const h = x - z[c * 2] * .85; z[c * 2 + 1] += a2 * (h - z[c * 2 + 1]); const y = h + .5 * (h - z[c * 2 + 1]); sum += y * y; } if (++cnt === win) { best = max(best, sum / (win * chs.length)); all += sum; any += cnt; sum = 0; cnt = 0; } }
  if (!any) best = sum / (win * chs.length); return sqrt(best) + 1e-9;
}
// DC out, edges to zero, peak to 0.95. Loops keep their seam: only a whole-buffer mean is removed.
export function finish(chs, sr, isLoop) {
  let pk = 1e-9;
  for (const d of chs) {
    const n = d.length; let m = 0; for (let i = 0; i < n; i++) m += d[i]; m /= n;
    if (isLoop) for (let i = 0; i < n; i++) d[i] -= m;
    else { const k = 1 - exp(-TAU * 14 / sr), fi = min(12, n >> 3), fo = min(floor(n * .25), floor(.03 * sr)); let z = 0; for (let i = 0; i < n; i++) { z += k * (d[i] - z); d[i] -= z; } let q = 0; for (let i = 0; i < n; i++) q += d[i]; q /= n; for (let i = 0; i < n; i++) d[i] -= q; for (let i = 0; i < fi; i++) d[i] *= i / fi; for (let i = 0; i < fo; i++) { const x = i / fo; d[n - 1 - i] *= x * x * (3 - 2 * x); } }
    for (let i = 0; i < n; i++) { const a = abs(d[i]); if (a > pk) pk = a; }
  }
  const g = .95 / pk; for (const d of chs) for (let i = 0; i < d.length; i++) d[i] *= g;
  return chs;
}
// Render variation k of a sound. A generator: call next() until done; value = {chs, sr, gain}. gain brings it to def.db.
export function* render(def, k = 0) {
  let out = def.fn(rng(hash(def.name) + k * 7919), k); if (out && typeof out.next === 'function') out = yield* out; yield;
  const list = Array.isArray(out) ? out : [out], chs = finish(list.map(s => s.d), list[0].sr, def.loop); yield;
  return { chs, sr: list[0].sr, gain: min(1.5, pow(10, def.db / 20) / loudness(chs, list[0].sr)) };
}

// Impulse responses. Each place answers differently: a pit wraps you in stone, a canyon throws it back late and hard,
// trees break it into a soft short blur, and open ground hardly answers at all.
export const SPACES = {
  pit: { sec: 2.9, pre: .025, low: 1.5, mid: 1.1, high: .32, tail: [4.6, 6.4, 12], hits: 16, from: .045, span: .62, fall: .34, bright: 5200, wash: 1 },
  canyon: { sec: 3.6, pre: .05, low: 1.2, mid: 1.2, high: .3, tail: [4.4, 5.4, 11], hits: 22, from: .09, span: 1.25, fall: .6, bright: 4600, wash: .75 },
  forest: { sec: 1.25, pre: .008, low: .5, mid: 1.3, high: .3, tail: [6, 5, 9], hits: 64, from: .012, span: .38, fall: .12, bright: 3000, wash: 1.1 },
  open: { sec: 1.6, pre: .02, low: .9, mid: .5, high: .1, tail: [5, 7, 12], hits: 5, from: .28, span: .7, fall: .5, bright: 1500, wash: .35 },
  hall: { sec: 1.9, pre: .015, low: 1.1, mid: 1.2, high: .4, tail: [4.4, 5, 8], hits: 20, from: .02, span: .3, fall: .16, bright: 5000, wash: 1 },
};
export function* space(sr, kind = 'pit', scale = 1) {
  const r = rng(hash(kind) ^ 4242), o = SPACES[kind], sec = o.sec * scale, out = [];
  for (let c = 0; c < 2; c++) {
    const L = S(sec, sr), M = S(sec, sr), H = S(sec, sr); L.noise(r).lp(320, .7); yield; M.noise(r).bp(900, .5); yield; H.noise(r).hp(1900); yield;
    L.env(.09, sec / o.tail[0]); M.env(.05, sec / o.tail[1]); H.env(.03, sec / o.tail[2]); yield; const w = o.wash, s = S(sec, sr); s.add(L, o.low * w, o.pre).add(M, o.mid * w, o.pre).add(H, o.high * w, o.pre); yield;
    for (let i = 0; i < o.hits; i++) { const at = o.from + pow(r(), 1.3) * o.span, a = .95 * exp(-at / o.fall) * pick(r, .5, 1) * (r() < .5 ? -1 : 1); s.add(S(.05, sr).noise(r).lp(o.bright * exp(-at * 2.2) + 500, .7).env(.0006, .005), a * 3.4, at); } yield;
    out.push(s.shape(t => min(1, max(0, sec - t) / (.12 * sec)))); yield;
  }
  let e = 0; for (const s of out) for (let i = 0; i < s.n; i++) e += s.d[i] * s.d[i]; const g = 1 / sqrt(e / 2); // unit energy: how wet a place is belongs to the mixer
  for (const s of out) s.gain(g); return { chs: out.map(s => s.d), sr };
}
