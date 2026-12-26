// How each biome looks. Colours are linear RGB. The shape of the land is in worldgen.js; the shader reads this as one table.
//
// uGrA/uGrB gravel or soil dark/light · uEarth patches · uCvA/uCvB cover (snow, sand, grass, moss, ash) shade/light · uCvD cover dirtied by traffic
// uDust fine cover between stones · uRkA/uRkB rock dark/light · uRkS stain or pale strata · uPdA/uPdB pools (ice, clay, water, lava) base/marks
// uSeA/uSeB seeps down the walls · uSpin what the wind carries over the ground
// uKind = strata, slab cleavage, wetness, snow (sparkle)      uCvP = cover bias, clumpiness, roughness low/high
// uPool = threshold, bubbles, crack strength, roughness       uRkP = cover on flat rock, cornices, rime, banked at the foot
// uExt = drifted sand (fills everything, ripples), lava in pools, grass patchiness, ploughed berms beside roads
import { BIOMES } from './worldgen.js';
const KEYS = ['uGrA', 'uGrB', 'uEarth', 'uCvA', 'uCvB', 'uCvD', 'uDust', 'uRkA', 'uRkB', 'uRkS', 'uPdA', 'uPdB', 'uSeA', 'uSeB', 'uSpin', 'uKind', 'uCvP', 'uPool', 'uRkP', 'uExt'];
export const LOOKS = {
  frost: {
    uGrA: [.016, .020, .026], uGrB: [.112, .124, .140], uEarth: [.090, .074, .060], uCvA: [.68, .76, .86], uCvB: [.88, .905, .93], uCvD: [.36, .345, .33], uDust: [.50, .56, .62], uRkA: [.020, .024, .030], uRkB: [.098, .099, .102], uRkS: [.17, .092, .052],
    uPdA: [.014, .034, .042], uPdB: [.21, .31, .35], uSeA: [.16, .27, .32], uSeB: [.55, .68, .73], uSpin: [.80, .86, .92], uKind: [0, 0, 0, 1], uCvP: [0, 0, .62, .8], uPool: [.60, 1, .6, .07], uRkP: [1, 1, 1, 1], uExt: [0, 0, 0, 1],
  },
  canyon: {
    uGrA: [.085, .032, .016], uGrB: [.380, .180, .092], uEarth: [.26, .10, .045], uCvA: [.405, .205, .104], uCvB: [.610, .345, .185], uCvD: [.34, .20, .11], uDust: [.44, .27, .15], uRkA: [.115, .034, .016], uRkB: [.430, .150, .062], uRkS: [.600, .355, .200],
    uPdA: [.50, .39, .27], uPdB: [.13, .075, .045], uSeA: [.045, .022, .015], uSeB: [.16, .075, .04], uSpin: [.62, .40, .23], uKind: [1, 0, 0, 0], uCvP: [.02, 0, .82, .95], uPool: [.625, .2, 1.5, .72], uRkP: [.55, .10, .15, .9], uExt: [.12, 0, 0, .5],
  },
  forest: {
    uGrA: [.026, .018, .011], uGrB: [.170, .124, .080], uEarth: [.105, .058, .028], uCvA: [.026, .040, .014], uCvB: [.086, .112, .040], uCvD: [.092, .074, .045], uDust: [.062, .068, .030], uRkA: [.042, .046, .043], uRkB: [.185, .188, .172], uRkS: [.092, .122, .045],
    uPdA: [.040, .032, .022], uPdB: [.095, .080, .055], uSeA: [.018, .020, .016], uSeB: [.060, .066, .050], uSpin: [.22, .19, .12], uKind: [0, 0, .12, 0], uCvP: [.08, 1, .86, .97], uPool: [.72, .2, .1, .35], uRkP: [1, .65, .55, 1], uExt: [0, 0, 1, .3],
  },
  dunes: {
    uGrA: [.250, .180, .110], uGrB: [.560, .435, .290], uEarth: [.400, .285, .170], uCvA: [.500, .382, .248], uCvB: [.655, .522, .350], uCvD: [.420, .325, .210], uDust: [.540, .420, .275], uRkA: [.180, .130, .082], uRkB: [.490, .378, .250], uRkS: [.640, .530, .385],
    uPdA: [.520, .430, .310], uPdB: [.260, .190, .120], uSeA: [.120, .080, .045], uSeB: [.300, .210, .120], uSpin: [.700, .560, .385], uKind: [.8, 0, 0, 0], uCvP: [.2, 0, .80, .95], uPool: [.72, .2, 1.2, .78], uRkP: [.7, .2, .2, 1], uExt: [1, 0, 0, .2],
  },
  steppe: {
    uGrA: [.050, .036, .020], uGrB: [.235, .176, .108], uEarth: [.165, .112, .060], uCvA: [.130, .102, .040], uCvB: [.325, .255, .102], uCvD: [.195, .148, .084], uDust: [.200, .155, .080], uRkA: [.058, .056, .050], uRkB: [.250, .240, .215], uRkS: [.215, .185, .088],
    uPdA: [.060, .045, .028], uPdB: [.150, .115, .070], uSeA: [.030, .026, .020], uSeB: [.090, .080, .060], uSpin: [.360, .290, .150], uKind: [0, 0, 0, 0], uCvP: [.20, 1, .88, .97], uPool: [.74, .2, .4, .5], uRkP: [.85, .4, .3, 1], uExt: [0, 0, 1, .3],
  },
  slate: {
    uGrA: [.016, .020, .022], uGrB: [.108, .122, .128], uEarth: [.060, .045, .030], uCvA: [.026, .038, .016], uCvB: [.078, .098, .042], uCvD: [.050, .046, .034], uDust: [.040, .055, .028], uRkA: [.018, .025, .029], uRkB: [.092, .112, .120], uRkS: [.125, .125, .062],
    uPdA: [.010, .015, .016], uPdB: [.030, .040, .040], uSeA: [.010, .014, .016], uSeB: [.040, .052, .055], uSpin: [.34, .38, .38], uKind: [0, 1, 1, 0], uCvP: [-.10, 1, .86, .97], uPool: [.605, .2, .1, .03], uRkP: [.85, .55, .45, .8], uExt: [0, 0, .7, .4],
  },
  ash: {
    uGrA: [.0075, .0075, .0085], uGrB: [.058, .054, .054], uEarth: [.055, .029, .020], uCvA: [.030, .029, .030], uCvB: [.074, .071, .072], uCvD: [.026, .025, .025], uDust: [.050, .048, .048], uRkA: [.0095, .0095, .0105], uRkB: [.056, .052, .051], uRkS: [.120, .044, .020],
    uPdA: [.010, .008, .008], uPdB: [.030, .012, .008], uSeA: [.100, .075, .020], uSeB: [.270, .205, .050], uSpin: [.150, .142, .140], uKind: [0, 0, 0, 0], uCvP: [-.06, 0, .85, .97], uPool: [.86, 0, .6, .6], uRkP: [.5, .15, .2, .7], uExt: [0, 1, 0, .3],
  },
};
export const LOOK_SIZE = KEYS.length, PALETTE = new Float32Array(BIOMES.length * LOOK_SIZE * 4);
BIOMES.forEach((id, b) => KEYS.forEach((k, i) => PALETTE.set(LOOKS[id][k], (b * LOOK_SIZE + i) * 4)));

// ---------------------------------------------------------------- moods
// Sky and light per mood. moon 1 swaps the key light to the moon. cloud = [cover, softness, brightness]. snow = how much falls
// (flakes, dust or rain), drift = how much the wind carries over the ground, frost = snow settling on machines.
const FROST = {
  dawn: { key: [1, .755, .535], keyI: 8.4, moon: 0, hemiUp: [.21, .36, .43], hemiDn: [.20, .17, .15], hemiI: 1.15, env: 1.0,
    zenith: [.040, .115, .185], mid: [.17, .30, .37], horizon: [.40, .45, .46], warm: [1.55, .66, .25], disc: 1, cloudLit: [1.35, .74, .42], cloudDark: [.15, .20, .25], cloud: [.50, .22, 1], stars: .10, aurora: 0,
    fog: [.215, .285, .325], fogSun: [1.25, .56, .23], fogD: .0052, fogK: .030, fogMax: .93, snow: .26, wind: 2.6, drift: .42, cover: 0, shafts: 1, haze: .75, lamps: .25, frost: .55 },
  overcast: { key: [.95, .86, .76], keyI: 2.6, moon: 0, hemiUp: [.42, .52, .58], hemiDn: [.20, .20, .20], hemiI: 1.5, env: 1.15,
    zenith: [.115, .165, .20], mid: [.22, .29, .33], horizon: [.40, .45, .47], warm: [.45, .32, .20], disc: .05, cloudLit: [.62, .60, .56], cloudDark: [.10, .14, .17], cloud: [.70, .36, 1], stars: 0, aurora: 0,
    fog: [.30, .355, .385], fogSun: [.30, .20, .11], fogD: .0075, fogK: .022, fogMax: .95, snow: .5, wind: 5, drift: .5, cover: .03, shafts: 0, haze: 1, lamps: .5, frost: .65 },
  storm: { key: [.86, .86, .82], keyI: 2.1, moon: 0, hemiUp: [.27, .375, .43], hemiDn: [.14, .155, .165], hemiI: 1.35, env: 1.0,
    zenith: [.040, .068, .086], mid: [.085, .125, .148], horizon: [.20, .25, .27], warm: [.34, .22, .12], disc: 0, cloudLit: [.36, .385, .38], cloudDark: [.022, .036, .047], cloud: [.74, .34, 1], stars: 0, aurora: 0,
    fog: [.150, .200, .225], fogSun: [.16, .11, .06], fogD: .0125, fogK: .020, fogMax: .96, snow: 1, wind: 13, drift: 1, cover: .07, shafts: 0, haze: 1.35, lamps: .9, frost: .8 },
  night: { key: [.50, .70, 1], keyI: 2.7, moon: 1, hemiUp: [.105, .215, .275], hemiDn: [.06, .085, .10], hemiI: 1.75, env: 1.0,
    zenith: [.0055, .017, .034], mid: [.016, .044, .066], horizon: [.045, .088, .108], warm: [.05, .07, .09], disc: 1, cloudLit: [.12, .165, .20], cloudDark: [.012, .022, .032], cloud: [.36, .22, .7], stars: 1, aurora: 1,
    fog: [.034, .066, .084], fogSun: [.055, .085, .11], fogD: .0068, fogK: .028, fogMax: .92, snow: .35, wind: 3.5, drift: .5, cover: .04, shafts: 0, haze: .7, lamps: 1.15, frost: .65 },
};
const over = (base, o) => { const r = {}; for (const k in base) r[k] = { ...base[k], ...o[k] }; return r; };
const CANYON = over(FROST, {
  dawn: { key: [1, .735, .475], keyI: 8.8, hemiUp: [.30, .335, .35], hemiDn: [.36, .20, .115], hemiI: 1.05, zenith: [.055, .150, .250], mid: [.27, .33, .345], horizon: [.66, .50, .345], warm: [1.65, .72, .25], cloudLit: [1.40, .82, .48], cloudDark: [.26, .21, .20], cloud: [.36, .20, .95], fog: [.42, .305, .205], fogSun: [1.25, .60, .24], fogD: .0045, snow: .34, wind: 3.4, drift: .34, haze: .9, frost: 0 },
  overcast: { key: [1, .80, .56], keyI: 3.4, hemiUp: [.50, .43, .345], hemiDn: [.30, .18, .11], hemiI: 1.3, zenith: [.235, .235, .22], mid: [.40, .345, .27], horizon: [.55, .435, .305], warm: [.75, .40, .16], cloudLit: [.74, .60, .43], cloudDark: [.22, .175, .135], cloud: [.58, .36, .9], fog: [.44, .335, .228], fogSun: [.42, .23, .09], fogD: .0078, snow: .55, frost: 0 },
  storm: { key: [1, .68, .40], keyI: 2.7, hemiUp: [.42, .30, .20], hemiDn: [.26, .155, .09], hemiI: 1.25, zenith: [.150, .098, .062], mid: [.27, .175, .105], horizon: [.37, .235, .135], warm: [.75, .32, .10], disc: .10, cloudLit: [.44, .29, .175], cloudDark: [.105, .066, .042], cloud: [.70, .40, .9], fog: [.295, .185, .105], fogSun: [.42, .19, .06], fogD: .0135, fogK: .014, drift: 1.35, haze: 1.7, frost: 0 },
  night: { key: [.56, .72, 1], hemiUp: [.135, .20, .265], hemiDn: [.095, .080, .075], zenith: [.0065, .015, .034], mid: [.024, .042, .066], horizon: [.070, .086, .100], cloud: [.22, .22, .6], fog: [.050, .060, .072], aurora: .18, frost: 0 },
});
const SLATE = over(FROST, {
  dawn: { key: [1, .82, .62], keyI: 7.6, hemiUp: [.27, .365, .365], hemiDn: [.105, .135, .10], hemiI: 1.6, zenith: [.070, .125, .150], mid: [.20, .275, .285], horizon: [.42, .465, .425], warm: [1.15, .68, .32], cloudLit: [1.0, .82, .62], cloudDark: [.10, .138, .150], cloud: [.62, .26, 1], fog: [.220, .280, .275], fogSun: [.88, .53, .26], fogD: .0066, snow: .30, wind: 3, drift: .10, haze: 1.15, lamps: .35, shafts: .9, frost: 0 },
  overcast: { key: [.92, .92, .84], keyI: 2.4, hemiUp: [.37, .46, .45], hemiDn: [.13, .16, .12], hemiI: 1.45, zenith: [.105, .150, .165], mid: [.21, .27, .27], horizon: [.36, .42, .39], warm: [.34, .28, .18], cloudLit: [.52, .56, .52], cloudDark: [.085, .118, .125], cloud: [.74, .34, 1], fog: [.255, .315, .305], fogSun: [.20, .16, .09], fogD: .0088, snow: .6, drift: .12, haze: 1.2, frost: 0 },
  storm: { key: [.80, .88, .86], keyI: 1.9, hemiUp: [.25, .34, .345], hemiDn: [.09, .12, .09], hemiI: 1.45, zenith: [.030, .054, .062], mid: [.070, .108, .115], horizon: [.165, .212, .205], warm: [.22, .20, .12], cloudLit: [.30, .35, .335], cloudDark: [.018, .032, .036], fog: [.128, .172, .170], fogSun: [.10, .09, .05], fogD: .0125, wind: 10, drift: .16, haze: 1.5, frost: 0 },
  night: { hemiUp: [.095, .195, .215], hemiDn: [.045, .075, .065], zenith: [.005, .017, .028], mid: [.014, .042, .052], horizon: [.040, .084, .088], cloud: [.46, .24, .7], fog: [.030, .062, .066], aurora: .35, drift: .12, snow: .4, frost: 0 },
});
const FOREST = over(FROST, {
  dawn: { key: [1, .765, .50], keyI: 7.6, hemiUp: [.26, .355, .345], hemiDn: [.115, .125, .070], hemiI: 1.15, zenith: [.050, .130, .200], mid: [.20, .31, .345], horizon: [.50, .50, .415], warm: [1.45, .72, .27], cloudLit: [1.30, .82, .50], cloudDark: [.155, .195, .215], cloud: [.46, .22, .95], fog: [.235, .285, .250], fogSun: [1.20, .66, .27], fogD: .0068, fogK: .034, snow: .22, wind: 1.8, drift: 0, haze: 1.1, frost: 0 },
  overcast: { key: [.95, .92, .82], keyI: 2.7, hemiUp: [.40, .48, .46], hemiDn: [.13, .15, .09], hemiI: 1.4, zenith: [.120, .170, .185], mid: [.235, .295, .30], horizon: [.40, .45, .42], fog: [.265, .315, .290], fogSun: [.25, .20, .11], fogD: .0082, snow: .35, drift: 0, frost: 0 },
  storm: { key: [.82, .88, .84], keyI: 2.1, hemiUp: [.265, .345, .335], hemiDn: [.10, .125, .075], hemiI: 1.45, zenith: [.034, .058, .064], mid: [.080, .118, .120], horizon: [.180, .225, .205], cloudLit: [.33, .365, .335], cloudDark: [.020, .034, .037], fog: [.140, .180, .165], fogSun: [.12, .10, .05], fogD: .0115, snow: 1, wind: 8, drift: 0, haze: 1.4, frost: 0 },
  night: { hemiUp: [.100, .200, .235], hemiDn: [.045, .070, .055], horizon: [.042, .086, .098], fog: [.032, .064, .072], aurora: .45, drift: 0, snow: .25, frost: 0 },
});
const DUNES = over(FROST, {
  dawn: { key: [1, .775, .53], keyI: 8.2, hemiUp: [.34, .385, .40], hemiDn: [.36, .27, .175], hemiI: 1.05, zenith: [.070, .180, .285], mid: [.32, .405, .43], horizon: [.74, .64, .48], warm: [1.55, .78, .32], cloudLit: [1.35, .92, .62], cloudDark: [.34, .32, .32], cloud: [.26, .20, .8], fog: [.520, .435, .325], fogSun: [1.15, .66, .31], fogD: .0040, fogK: .026, snow: .20, wind: 3.6, drift: .55, haze: .7, frost: 0 },
  overcast: { key: [1, .86, .66], keyI: 3.8, hemiUp: [.54, .50, .43], hemiDn: [.32, .24, .155], hemiI: 1.25, zenith: [.285, .300, .295], mid: [.47, .43, .36], horizon: [.62, .53, .41], warm: [.70, .44, .20], cloudLit: [.80, .70, .55], cloudDark: [.28, .245, .20], cloud: [.50, .36, .9], fog: [.530, .440, .325], fogSun: [.40, .25, .11], fogD: .0068, snow: .45, drift: .8, frost: 0 },
  storm: { key: [1, .74, .47], keyI: 3.0, hemiUp: [.47, .37, .26], hemiDn: [.29, .20, .12], hemiI: 1.25, zenith: [.190, .140, .092], mid: [.33, .24, .155], horizon: [.44, .32, .205], warm: [.70, .36, .13], disc: .10, cloudLit: [.52, .38, .245], cloudDark: [.14, .10, .066], cloud: [.70, .40, .9], fog: [.390, .280, .175], fogSun: [.42, .22, .08], fogD: .0130, fogK: .014, drift: 1.5, haze: 1.7, frost: 0 },
  night: { key: [.56, .72, 1], hemiUp: [.150, .215, .275], hemiDn: [.110, .100, .085], zenith: [.0065, .016, .036], mid: [.026, .046, .070], horizon: [.078, .096, .110], cloud: [.18, .22, .5], fog: [.060, .070, .080], aurora: .12, drift: .5, frost: 0 },
});
const STEPPE = over(FROST, {
  dawn: { key: [1, .750, .475], keyI: 8.2, hemiUp: [.27, .350, .375], hemiDn: [.215, .170, .090], hemiI: 1.1, zenith: [.050, .145, .240], mid: [.25, .35, .385], horizon: [.64, .555, .400], warm: [1.65, .80, .28], cloudLit: [1.45, .88, .50], cloudDark: [.225, .225, .240], cloud: [.44, .20, 1], fog: [.370, .340, .260], fogSun: [1.30, .68, .26], fogD: .0042, fogK: .030, snow: .22, wind: 4.2, drift: .06, haze: .8, frost: 0 },
  overcast: { key: [1, .92, .76], keyI: 3.0, hemiUp: [.44, .48, .465], hemiDn: [.19, .165, .105], hemiI: 1.35, zenith: [.150, .195, .215], mid: [.285, .325, .325], horizon: [.47, .465, .405], fog: [.340, .345, .295], fogSun: [.32, .22, .10], fogD: .0066, snow: .3, drift: .06, frost: 0 },
  storm: { key: [.86, .86, .78], keyI: 2.3, hemiUp: [.285, .345, .335], hemiDn: [.13, .125, .080], hemiI: 1.4, zenith: [.040, .060, .068], mid: [.095, .125, .125], horizon: [.225, .240, .205], warm: [.40, .28, .12], cloudLit: [.38, .38, .33], cloudDark: [.024, .034, .037], fog: [.170, .190, .165], fogSun: [.18, .13, .06], fogD: .0098, snow: 1, wind: 11, drift: .08, haze: 1.2, frost: 0 },
  night: { hemiUp: [.115, .205, .255], hemiDn: [.070, .078, .062], horizon: [.052, .088, .100], fog: [.038, .064, .074], aurora: .35, drift: .05, snow: .2, frost: 0 },
});
const ASHF = over(FROST, {
  dawn: { key: [1, .700, .470], keyI: 7.4, hemiUp: [.220, .255, .290], hemiDn: [.150, .080, .055], hemiI: 1.2, zenith: [.070, .088, .110], mid: [.205, .195, .195], horizon: [.46, .320, .235], warm: [1.75, .60, .17], cloudLit: [1.25, .60, .32], cloudDark: [.090, .085, .090], cloud: [.66, .28, 1], fog: [.185, .160, .150], fogSun: [1.25, .46, .15], fogD: .0066, snow: .38, wind: 2.4, drift: .25, haze: 1.35, frost: 0 },
  overcast: { key: [.95, .78, .62], keyI: 2.7, hemiUp: [.33, .315, .305], hemiDn: [.17, .115, .085], hemiI: 1.4, zenith: [.120, .118, .120], mid: [.215, .200, .190], horizon: [.36, .295, .245], warm: [.60, .27, .10], cloudLit: [.50, .42, .355], cloudDark: [.062, .058, .058], cloud: [.74, .36, 1], fog: [.225, .195, .175], fogSun: [.40, .17, .06], fogD: .0082, snow: .6, drift: .3, haze: 1.4, frost: 0 },
  storm: { key: [1, .55, .32], keyI: 2.3, hemiUp: [.245, .215, .200], hemiDn: [.19, .095, .055], hemiI: 1.45, zenith: [.045, .038, .038], mid: [.110, .080, .070], horizon: [.255, .150, .098], warm: [.90, .28, .07], disc: .05, cloudLit: [.34, .215, .160], cloudDark: [.026, .022, .023], cloud: [.72, .36, 1], fog: [.165, .115, .092], fogSun: [.45, .15, .04], fogD: .0120, snow: 1, wind: 9, drift: .7, haze: 1.7, frost: 0 },
  night: { hemiUp: [.120, .160, .200], hemiDn: [.115, .060, .042], horizon: [.095, .070, .065], fog: [.060, .052, .055], fogSun: [.07, .075, .09], aurora: 0, drift: .25, snow: .5, frost: 0 },
});
export const MOODS = { frost: FROST, canyon: CANYON, forest: FOREST, dunes: DUNES, steppe: STEPPE, slate: SLATE, ash: ASHF };
// What falls. p = size, stretch with speed, fall speed, width. a = opacity.
const RAIN = { p: [.34, 5.2, 11.5, .55], a: .42, tint: [.92, 1, 1], rain: 1 }, SNOW = { p: [1, .30, 1.15, 1], a: 1, tint: [1, 1, 1] }, MOTES = { p: [.45, .2, .10, 1], a: .55, tint: [1.2, 1.05, .70] }, SAND = { p: [.62, .34, .16, 1], a: .85, tint: [1.25, .82, .50] };
export const FALL = { frost: SNOW, canyon: SAND, forest: MOTES, dunes: { ...SAND, tint: [1.2, .95, .66] }, steppe: { ...MOTES, tint: [1.25, 1.02, .62] }, slate: RAIN, ash: { p: [1.15, .12, .55, 1], a: .8, tint: [.42, .40, .40] } };
export const fallFor = (id, mood) => mood === 'storm' && (id === 'forest' || id === 'steppe') ? RAIN : FALL[id];
