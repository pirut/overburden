// GLSL for the post pipeline. Kept apart from post.js so the frame order there stays readable.
export const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

const DEPTH = /* glsl */`
uniform highp sampler2D tDepth; uniform vec2 uNF; uniform vec2 uInvP;
float linZ(float d) { return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }
float zAt(vec2 uv) { return linZ(textureLod(tDepth, uv, 0.).x); }
vec3 viewAt(vec2 uv, float z) { return vec3((uv * 2. - 1.) * uInvP * z, -z); }`;

// Half-resolution ground-truth ambient occlusion. Normals come from depth, so the scene is drawn once.
// r = visibility, g = linear depth for the blur and the upsample.
export const GTAO = /* glsl */`
precision highp float; varying vec2 vUv; uniform vec2 uTexel, uHalf; uniform float uRadius, uPower;
${DEPTH}
#define SLICES 2
#define STEPS 4
const float PI = 3.14159265;
float on(vec2 u) { return step(0., min(min(u.x, u.y), min(1. - u.x, 1. - u.y))); } // samples past the screen edge know nothing
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
// Every depth read goes through texel centres. Half-res pixel centres fall exactly on the border between two full-res
// texels, where nearest filtering may round either way; centre and neighbour can then be the same texel and the normal collapses.
float zi(ivec2 p) { return linZ(texelFetch(tDepth, clamp(p, ivec2(0), textureSize(tDepth, 0) - 1), 0).x); }
vec3 posAt(ivec2 p, float z) { return viewAt((vec2(p) + .5) * uTexel, z); }
vec3 march(vec2 uv) { ivec2 p = ivec2(floor(uv / uTexel)); return posAt(p, zi(p)); }
void main() {
  ivec2 c = min(ivec2(gl_FragCoord.xy) * 2, textureSize(tDepth, 0) - 1); float d = texelFetch(tDepth, c, 0).x, z = linZ(d);
  if (d >= .9999999 || z > 130.) { gl_FragColor = vec4(1., min(z, 400.), 0., 1.); return; }
  ivec2 dx = ivec2(1, 0), dy = ivec2(0, 1); vec2 cuv = (vec2(c) + .5) * uTexel; vec3 P = posAt(c, z);
  float l = zi(c - dx), r = zi(c + dx), b = zi(c - dy), t = zi(c + dy); if (c.x == 0) l = 1e6; if (c.y == 0) b = 1e6;
  vec3 ex = abs(l - z) < abs(r - z) ? P - posAt(c - dx, l) : posAt(c + dx, r) - P;
  vec3 ey = abs(b - z) < abs(t - z) ? P - posAt(c - dy, b) : posAt(c + dy, t) - P;
  vec3 N = normalize(cross(ex, ey)), V = normalize(-P);
  P += N * z * .0012;
  float px = uRadius / (z * uInvP.y) * .5 * uHalf.y; // radius in half-res pixels
  float rad = uRadius; if (px > 70.) { rad *= 70. / px; px = 70.; }
  if (px < 1.3) { gl_FragColor = vec4(1., z, 0., 1.); return; }
  float n1 = ign(gl_FragCoord.xy), n2 = fract(n1 * 7.13 + .37), vis = 0.;
  for (int i = 0; i < SLICES; i++) {
    float phi = (float(i) + n1) * PI / float(SLICES); vec3 D = vec3(cos(phi), sin(phi), 0.);
    vec3 od = D - dot(D, V) * V, ax = normalize(cross(od, V)), pn = N - ax * dot(N, ax);
    float pl = max(length(pn), 1e-4), cn = clamp(dot(pn, V) / pl, 0., 1.), n = sign(dot(od, pn)) * acos(cn);
    float lo0 = cos(n + PI * .5), lo1 = cos(n - PI * .5), h0 = lo0, h1 = lo1;
    for (int j = 0; j < STEPS; j++) {
      float s = (float(j) + n2) / float(STEPS); s = s * s * px + 1.; vec2 o = D.xy * s / uHalf;
      vec2 ua = cuv + o, ub = cuv - o;
      vec3 da = march(ua) - P, db = march(ub) - P; float la = length(da), lb = length(db);
      h0 = max(h0, mix(lo0, dot(da / la, V), on(ua) * clamp(1.6 - 1.6 * la * la / (rad * rad), 0., 1.)));
      h1 = max(h1, mix(lo1, dot(db / lb, V), on(ub) * clamp(1.6 - 1.6 * lb * lb / (rad * rad), 0., 1.)));
    }
    float a0 = -acos(clamp(h1, -1., 1.)), a1 = acos(clamp(h0, -1., 1.)), sn = sin(n);
    vis += pl * ((cn + 2. * a0 * sn - cos(2. * a0 - n)) + (cn + 2. * a1 * sn - cos(2. * a1 - n))) * .25;
  }
  float ao = pow(clamp(vis / float(SLICES), .03, 1.), uPower);
  gl_FragColor = vec4(mix(ao, 1., smoothstep(70., 130., z)), z, 0., 1.);
}`;

// Denoise. The depth test follows the local slope, otherwise floors seen at a glancing angle would never be smoothed.
export const AOBLUR = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tAO; uniform vec2 uHalfTexel;
vec2 at(ivec2 p) { return texelFetch(tAO, clamp(p, ivec2(0), textureSize(tAO, 0) - 1), 0).rg; }
float slope(float a, float c, float b) { return abs(c - a) < abs(b - c) ? c - a : b - c; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy); vec2 c = at(p); vec2 g = vec2(slope(at(p - ivec2(1, 0)).g, c.g, at(p + ivec2(1, 0)).g), slope(at(p - ivec2(0, 1)).g, c.g, at(p + ivec2(0, 1)).g)); g = clamp(g, -c.g * .2, c.g * .2);
  float s = 0., w = 0., tol = c.g * .012 + .03;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 o = vec2(x, y), q = at(p + ivec2(x, y)); float k = exp(-dot(o, o) * .16) * max(0., 1. - abs(q.g - c.g - dot(g, o)) / (tol + .35 * length(g * o))); s += q.r * k; w += k;
  }
  gl_FragColor = vec4(w > 1e-4 ? s / w : c.r, c.g, 0., 1.);
}`;

// Copies the scene into the buffer that effects and the gun draw over, with occlusion applied on the way.
export const RESOLVE = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tColor;
#ifdef AO
uniform sampler2D tAO; uniform vec2 uHalf, uHalfTexel; uniform float uAO;
${DEPTH}
#endif
void main() {
  vec3 c = textureLod(tColor, vUv, 0.).rgb;
  if (any(isnan(c)) || any(isinf(c))) c = vec3(0.); c = clamp(c, 0., 200.); // one bad pixel would bloom over the whole screen
  #ifdef AO
    ivec2 fp = ivec2(gl_FragCoord.xy), hs = textureSize(tAO, 0) - 1; float z = linZ(texelFetch(tDepth, fp, 0).x); ivec2 b = fp / 2; vec2 f = vec2(fp - b * 2) * .5; float s = 0., w = 0.;
    for (int i = 0; i < 4; i++) {
      ivec2 o = ivec2(i & 1, i >> 1); vec2 q = texelFetch(tAO, min(b + o, hs), 0).rg, m = mix(1. - f, f, vec2(o));
      float k = (m.x * m.y + .001) / (.03 + abs(q.g - z) / (z * .02 + .02)); s += q.r * k; w += k;
    }
    float ao = s / max(w, 1e-5), l = dot(c, vec3(.2126, .7152, .0722));
    ao = mix(1., ao, uAO * (1. - .75 * smoothstep(1.1, 4., l)));          // light sources keep their glow
    vec3 tint = mix(vec3(.62, .82, 1.) , vec3(1.), ao);                    // occluded corners lean cold, not grey
    c *= ao * mix(tint, vec3(1.), .35);
  #endif
  gl_FragColor = vec4(c, 0.); // alpha stays 0 until the gun draws over it, so the grade knows which pixels are gun
}`;

export const BLOOM_PRE = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tColor; uniform vec2 uTexel; uniform float uThresh, uKnee, uExposure;
vec3 g(vec2 o) { vec3 c = textureLod(tColor, vUv + o * uTexel, 0.).rgb * uExposure; float l = max(c.r, max(c.g, c.b)); return c / (1. + l * .25); }
void main() {
  vec3 c = (g(vec2(-1., -1.)) + g(vec2(1., -1.)) + g(vec2(-1., 1.)) + g(vec2(1., 1.))) * .25; // partial Karis average, stops fireflies
  float m = max(c.r, max(c.g, c.b)); c /= max(1. - m * .25, .02); m = max(c.r, max(c.g, c.b));
  float s = clamp(m - uThresh + uKnee, 0., 2. * uKnee); s = s * s / (4. * uKnee + 1e-4);
  c *= max(s, m - uThresh) / max(m, 1e-4);
  gl_FragColor = vec4(min(c, vec3(9.)), 1.); // the sun is hundreds of times too bright for a tidy glow
}`;

export const BLOOM_DOWN = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tColor; uniform vec2 uTexel;
vec3 s(float x, float y) { return textureLod(tColor, vUv + vec2(x, y) * uTexel, 0.).rgb; }
void main() {
  vec3 c = (s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.)) * .125 + s(0., 0.) * .125;
  c += (s(-2., 0.) + s(2., 0.) + s(0., 2.) + s(0., -2.)) * .0625 + (s(-2., -2.) + s(2., -2.) + s(-2., 2.) + s(2., 2.)) * .03125;
  gl_FragColor = vec4(c, 1.);
}`;

export const BLOOM_UP = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tColor, tBase; uniform vec2 uTexel; uniform float uMix;
vec3 s(float x, float y) { return textureLod(tColor, vUv + vec2(x, y) * uTexel, 0.).rgb; }
void main() {
  vec3 c = s(0., 0.) * .25 + (s(-1., 0.) + s(1., 0.) + s(0., 1.) + s(0., -1.)) * .125 + (s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.)) * .0625;
  gl_FragColor = vec4(mix(textureLod(tBase, vUv, 0.).rgb, c, uMix), 1.);
}`;

export const GRADE = /* glsl */`
precision highp float; varying vec2 vUv;
uniform sampler2D tColor, tBloomA, tBloomB; uniform highp sampler2D tDepth;
uniform vec2 uTexel, uOut; uniform float uAspect, uTime, uExposure, uBloomA, uBloomB;
uniform float uAds, uScope, uTac, uMenu, uSlow, uLow, uDead, uDamage, uHeal, uKill, uFlash, uEmp, uScan, uSharp, uGrain, uCA, uBeat, uNV, uNVGain;
uniform vec2 uSway, uNF; uniform mat4 uInvVP; uniform vec3 uCam, uScanC; uniform float uScanR;
uniform vec4 uShock[4]; uniform vec2 uShockW[4];
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }

const mat3 IN = mat3(0.9254461, 0.0714059, 0.0581871, 0.0494630, 0.8758458, 0.0399357, 0.0250908, 0.0527483, 0.9018772);
const mat3 OUT = mat3(1.0868820, -0.0846136, -0.0663764, -0.0601629, 1.1494901, -0.0470186, -0.0267190, -0.0648765, 1.1133950);
const mat3 TO2020 = mat3(.6274, .0691, .0164, .3293, .9195, .0880, .0433, .0113, .8956);
const mat3 TO709 = mat3(1.6605, -.1246, -.0182, -.5876, 1.1329, -.1006, -.0728, -.0083, 1.1187);
// AgX curve with half its usual channel mixing (full strength turns fire to cream) and a print-like look on top.
// Fire goes orange → amber → pale, snow rolls off gently, black stays black.
vec3 agx(vec3 c) {
  c = IN * (TO2020 * max(c, 0.)); c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0., 1.);
  vec3 a = c * c, b = a * a; c = 15.5 * b * a - 40.14 * b * c + 31.96 * b - 6.868 * a * c + .4298 * a + .1191 * c - .00232;
  c = pow(max(c, 0.), vec3(1.36)) * 1.075; float l = luma(c); c = l + (c - l) * 1.08;
  c = OUT * c; c = TO709 * pow(max(c, 0.), vec3(2.2)); return clamp(c, 0., 1.);
}
vec3 oetf(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 1e-6), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
float line(float d, float w) { return 1. - smoothstep(w - .6 / uOut.y, w + .6 / uOut.y, abs(d)); }

void main() {
  vec2 uv = vUv, c0 = (vUv - .5) * vec2(uAspect, 1.); float r2 = dot(vUv - .5, vUv - .5) * 2.; // 0 centre, 1 corner
  float ca = uCA * (r2 * r2) * (1. + uSlow * 4. + uDamage * 12. + uKill * 4. + uDead * 6.), adsEdge = 0.;

  // Air pressed outward by blasts
  for (int i = 0; i < 4; i++) if (uShock[i].w > 0.) {
    vec2 d = (vUv - uShock[i].xy) * vec2(uAspect, 1.); float q = length(d), w = uShockW[i].x, k = (q - uShock[i].z) / w;
    uv -= normalize(d + 1e-5) / vec2(uAspect, 1.) * exp(-k * k) * uShock[i].w * -k * 1.6;
  }
  float mask = 1., lens = 0.;
  if (uScope > .001) {
    lens = length(c0); float R = .44; vec2 e = c0 * (1. + .10 * pow(lens / R, 6.) * uScope);
    uv = mix(uv, e / vec2(uAspect, 1.) + .5, step(lens, R + .02));
    float shade = smoothstep(R, R - .06, length(c0 + uSway)) * smoothstep(R, R - .012, lens); mask = mix(1., shade, uScope);
    ca = mix(ca, .0022 * pow(lens / R, 5.), uScope);
  }
  if (uEmp > .001) {
    float t = floor(uTime * 24.), row = floor(vUv.y * mix(14., 60., h12(vec2(t, 3.)))), n = h12(vec2(row, t));
    uv.x += (n - .5) * .09 * uEmp * step(1. - .45 * uEmp, h12(vec2(row * 1.7, t + 9.))); ca += .006 * uEmp * n;
  }
  vec2 dir = (vUv - .5) * ca; vec3 col;
  if (ca > .00012) col = vec3(textureLod(tColor, uv + dir, 0.).r, textureLod(tColor, uv, 0.).g, textureLod(tColor, uv - dir, 0.).b);
  else col = textureLod(tColor, uv, 0.).rgb;

  float gun = textureLod(tColor, uv, 0.).a;

  // Contrast-adaptive sharpen in a compressed range so highlights never ring
  if (uSharp > .001) {
    vec3 n = textureLod(tColor, uv + vec2(0., uTexel.y), 0.).rgb, s = textureLod(tColor, uv - vec2(0., uTexel.y), 0.).rgb, e = textureLod(tColor, uv + vec2(uTexel.x, 0.), 0.).rgb, w = textureLod(tColor, uv - vec2(uTexel.x, 0.), 0.).rgb;
    float lc = luma(col), a = lc / (1. + lc), ln = luma(n), ls = luma(s), le = luma(e), lw = luma(w);
    float av = (ln / (1. + ln) + ls / (1. + ls) + le / (1. + le) + lw / (1. + lw)) * .25;
    col *= clamp(1. + clamp((a - av) * uSharp / max(a, .02), -.22, .22), .5, 1.5);
  }
  // Edge blur while aiming (and a softer one while dead)
  adsEdge = smoothstep(.16, .95, r2) * max(uAds * (1. - uScope), uDead * .9);
  if (adsEdge > .01) {
    float a = h12(gl_FragCoord.xy) * 6.2832; vec3 b = col; vec2 k = vec2(1. / uAspect, 1.) * adsEdge * .0075;
    for (int i = 0; i < 10; i++) { float t = float(i) * 2.39996 + a, q = sqrt((float(i) + .5) / 10.); b += min(textureLod(tColor, uv + vec2(cos(t), sin(t)) * q * k, 0.).rgb, vec3(6.)); }
    col = mix(col, b / 11., smoothstep(.0, .25, adsEdge));
  }
  col *= uExposure;
  vec3 ba = textureLod(tBloomA, uv, 0.).rgb, bb = textureLod(tBloomB, uv, 0.).rgb;
  col += ba * uBloomA + bb * uBloomB;

  // Recon sweep: a ring that rides over the terrain, with contour lines in its wake
  if (uScan > .001) {
    float d = textureLod(tDepth, uv, 0.).x, world = 1. - gun; vec4 wp = uInvVP * vec4(uv * 2. - 1., d * 2. - 1., 1.); wp.xyz /= wp.w;
    float q = distance(wp.xz, uScanC.xz), k = q - uScanR, wake = smoothstep(-26., 0., k) * step(k, 0.) * step(d, .999999);
    float edge = exp(-k * k * 1.6) + exp(-abs(k + 1.6) * 5.) * .35, aa = max(fwidth(wp.y) * 1.4, .012);
    float iso = 1. - smoothstep(0., aa, abs(fract(wp.y * 1. + .5) - .5)); vec2 gr = abs(fract(wp.xz * .5) - .5) * 2.; float fg = max(fwidth(wp.x), fwidth(wp.z)) * 1.2 + .004;
    float grid = (1. - smoothstep(0., fg, min(gr.x, gr.y))) * smoothstep(.35, .02, fg);
    col = mix(col, vec3(luma(col)) * vec3(.62, .84, 1.), wake * .55 * uScan * world);
    col += vec3(.75, .92, 1.) * (edge * 1.5 * step(d, .999999) + wake * wake * (grid * .30 + iso * .4)) * uScan * world;
  }

  // Goggles: what little light there is, multiplied, on a green screen, seen through two tubes
  vec3 nvc = vec3(0.);
  if (uNV > .001) {
    float v = luma(col) * uNVGain; v += dot(max(ba, vec3(0.)), vec3(.4)) * uNVGain * .5; v = v / (1. + v * .82); float n = h12(floor(gl_FragCoord.xy * .6) + fract(uTime * vec2(9.7, 23.1)) * 251.); v = max(0., v + (n - .5) * (.13 - .08 * v)); v = pow(v, 1.12);
    vec2 q = vec2(abs(c0.x) - .30 * step(.5, uAspect), c0.y); float t = c0.x > -.30 && c0.x < .30 ? abs(c0.y) : length(q), tube = smoothstep(.60, .47, t); tube *= 1. - .25 * smoothstep(.2, .5, t);
    nvc = mix(vec3(.004, .020, .010), mix(vec3(.05, .34, .13), vec3(.70, 1., .72), smoothstep(.35, 1.05, v)), clamp(v * 1.15, 0., 1.)) * tube; nvc *= nvc * .55 + .45;
  }
  // Light falloff belongs before the curve, the way a lens does it
  float vig = 1. - (.34 + .16 * uAds + .14 * uSlow - .20 * uTac + .06 * uMenu) * smoothstep(.12, 1.15, r2); col *= vig * vig;

  col = agx(col);
  float l = luma(col);
  // Split tone in linear display light: teal floor, amber shoulder. Weights fade out at black so black stays black.
  vec3 sh = vec3(.90, 1.005, 1.06), hi = vec3(1.012, 1.0, .985); float ws = 1. - smoothstep(.0, .22, l), wh = smoothstep(.18, .85, l);
  col *= mix(vec3(1.), sh, ws * .75) * mix(vec3(1.), hi, wh * .8);
  float amber = clamp((col.r - col.b) * 1.6, 0., 1.) * smoothstep(.22, .75, l); col = mix(col, vec3(l) * vec3(1.03, 1., .95), amber * .30 * (1. - smoothstep(.10, .45, col.r - col.g))); // haze round a low sun goes pale, fire keeps its colour
  col = mix(col, mix(vec3(luma(col)), col, .93) * vec3(.95, 1.01, 1.04), uTac);

  // Player state
  float beat = uLow * (.55 + .45 * uBeat);
  col = mix(col, vec3(luma(col)) * vec3(1.02, .98, .97), clamp(uLow * .72 + uDead * .85, 0., 1.));
  col = mix(col, vec3(luma(col)) * vec3(.86, .98, 1.10), uSlow * .42); col = mix(col, col * col * (3. - 2. * col), uSlow * .35);
  float rim = smoothstep(.10, 1.0, r2 + (h12(floor(gl_FragCoord.xy * .5)) - .5) * .02), hurt = clamp(uDamage * rim * 1.25 + beat * smoothstep(.35, 1.15, r2) * .8, 0., 1.);
  col = mix(col, vec3(l * .34 + .022, l * .016, l * .014) * (1. - .62 * hurt), hurt);
  col += vec3(.16, .30, .22) * uHeal * smoothstep(.35, 1.2, r2) * .35;
  col *= 1. + uKill * .10; col = mix(col, vec3(.92, .87, .80), clamp(uFlash, 0., 1.) * .42 * (1. - .45 * r2));
  if (uEmp > .001) { float n = h12(vec2(floor(gl_FragCoord.y * .5), floor(uTime * 60.))); col = mix(col, vec3(luma(col)) * vec3(.7, 1., 1.15), uEmp * .6); col *= 1. - uEmp * .22 * n; col += vec3(.02, .05, .06) * uEmp * step(.985, h12(gl_FragCoord.xy + uTime * 60.)); }
  col *= 1. - uDead * .35 * smoothstep(.1, 1., r2);

  col = mix(col, nvc, uNV);
  if (uScope > .001) {
    float px = 1. / uOut.y, R = .44, ax = abs(c0.x), ay = abs(c0.y); col *= mask;
    float hair = max(line(c0.y, .55 * px) * step(.012, ax), line(c0.x, .55 * px) * step(.012, ay));
    float posts = max(line(c0.y, 2.2 * px) * smoothstep(.20, .203, ax), line(c0.x, 2.2 * px) * smoothstep(.20, .203, ay));
    vec2 m = vec2(ax, ay) / .036, f = abs(fract(m + .5) - .5) * .036; float tick = 0.;
    if (m.x > .5 && m.x < 5.4) tick = max(tick, line(f.x, .6 * px) * step(ay, mod(floor(m.x + .5), 2.) < .5 ? .009 : .005));
    if (m.y > .5 && m.y < 5.4) tick = max(tick, line(f.y, .6 * px) * step(ax, mod(floor(m.y + .5), 2.) < .5 ? .009 : .005));
    float ink = max(max(hair, posts), tick) * step(lens, R - .006) * uScope; col = mix(col, vec3(.004), ink * .94);
    float dot0 = 1. - smoothstep(1.4 * px, 2.6 * px, lens); col = mix(col, vec3(1., .19, .06), dot0 * uScope);
    float rimL = smoothstep(.010, 0., abs(lens - R - .012)) * (.35 + .65 * smoothstep(-.2, .5, c0.y - c0.x * .4)); // machined tube edge
    float outer = smoothstep(R - .002, R + .004, lens) * uScope; col = mix(col, vec3(.0022, .0026, .003) + vec3(.030, .027, .022) * rimL + vec3(.006) * smoothstep(.9, .44, lens), outer);
  }

  col = oetf(clamp(col, 0., 1.));
  float g = h12(gl_FragCoord.xy + fract(uTime * vec2(13.7, 9.1)) * 311.) + h12(gl_FragCoord.xy * 1.31 + fract(uTime * vec2(5.3, 17.9)) * 171.) - 1.;
  float lg = luma(col); col += g * (uGrain * (.35 + .65 * sqrt(clamp(lg * (1.25 - lg) * 2., 0., 1.))) + 1. / 255.);
  gl_FragColor = vec4(col, 1.);
}`;
