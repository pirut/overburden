// What hangs on the billboards and notice boards. tiles.js puts them up, props.js models them, adart.js paints the in-story ads.
//
// data/ads.json is the only thing to edit for the money side:
//   support    { name, url }   where players can chip in. The button on the title screen appears once url is set
//   contact    an https link or an e-mail address for people who want to buy a sign. "Buy ad space" appears once it is set
//   sponsors   [{ name, image, tall, link, from, until, share, where, fit, back }]
//     image  2:1 picture for the big boards, tall  2:3 picture for notice boards, both files under data/ads/ (one is enough)
//     from, until  "2027-01-31", both optional and inclusive      share  0..1 of the signs it may take (default .1)
//     where  "all" (default), "home" (the big ones round the base), "roads", "towns" (the walls of houses) or "posters"     fit  "contain" or "cover"     back  colour behind it
// Paid signs always say "Ad" and who paid. Without a sponsor every sign shows something Tarvanian.
//   G.billboards.info   the file above, once it has loaded (ads:info on the bus)      sponsors()   the ones running today
import * as THREE from 'three';
import { WIDE, TALL, LONG, plate, paint, sponsor, fonts } from './adart.js';
import { mix } from './worldgen.js';

const RADIO = ['r_fizk', 'r_mutual', 'r_geese', 'r_klem', 'r_korv', 'r_air'], MOST = .6; // paid signs never take over the country
export function createBillboards(G) {
  const root = new THREE.Group(), here = p => new URL('../' + p, import.meta.url).href, phone = !!G.input.touch; root.name = 'signs'; G.scene.add(root); const info = { support: { name: '', url: '' }, contact: '', sponsors: [] };
  const https = u => { try { const v = new URL(u); return v.protocol === 'https:' ? v.href : ''; } catch { return ''; } };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const running = () => { const t = today(); return info.sponsors.filter(s => !s.dead && (!s.from || t >= s.from) && (!s.until || t <= s.until)); };
  fetch(here('data/ads.json')).then(r => r.ok ? r.json() : {}).then(d => {
    info.support = { name: String(d.support?.name ?? '').slice(0, 30), url: https(d.support?.url) }; const c = String(d.contact ?? '').trim(); info.contact = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(c) ? `mailto:${c}?subject=${encodeURIComponent('Ad space in Overburden')}` : https(c);
    info.sponsors = (Array.isArray(d.sponsors) ? d.sponsors : []).filter(s => s && typeof s.name === 'string' && (s.image || s.tall)).slice(0, 40).map((s, i) => ({ ...s, i, link: https(s.link), share: Math.min(1, Math.max(0, Number.isFinite(+s.share) ? +s.share : .1)) })); G.billboards.dirty(); G.bus.emit('ads:info', info);
  }).catch(e => console.warn('[signs] data/ads.json:', e?.message ?? e));

  // ---- which picture goes where: from the seed and the spot alone, so everybody in a match sees the same signs
  const pick = (L, u) => { let t = u * L.reduce((a, q) => a + q.w, 0); for (const q of L) if ((t -= q.w) <= 0) return q; return L[0]; };
  function choose(p, side) {
    if (p.k === 'plate') { const ad = plate(p.name, side); return { key: ad.id, ad, tall: false }; } const tall = p.k === 'poster', long = p.k === 'fascia', home = p.k === 'billboard' && p.s > 1.2, h = mix(mix(G.seed ^ 0x5167, Math.round(p.x * 2)), Math.round(p.z * 2)), a = mix(h, 11 + side), b = mix(h, 31), u = a / 4294967296;
    const S = long ? [] : running().filter(s => (tall ? s.tall : s.image) && (!s.where || s.where === 'all' || s.where === (tall ? 'posters' : home ? 'home' : p.k === 'mural' ? 'towns' : 'roads'))), sum = S.reduce((q, s) => q + s.share, 0), k = sum > MOST ? MOST / sum : 1; let t = u; for (const s of S) if ((t -= s.share * k) < 0) return { key: `s${s.i}${tall ? 't' : ''}`, s, tall };
    const L = tall ? TALL : long ? LONG : WIDE, front = pick(L, (b >>> 4) / 268435456), ad = side ? pick(L.filter(q => q !== front), (mix(b, 7) >>> 4) / 268435456) : front; return { key: ad.id, ad, tall };
  }
  // ---- pictures, painted when first needed and forgotten when far away
  const pics = new Map(), MAX = phone ? 12 : 22, size = () => ({ low: 640, medium: 1024, high: 1400, ultra: 1800 })[G.settings.quality] * (phone ? .75 : 1) | 0; let worker = null, busy = false, seq = 0; const waiting = new Map();
  try { if (typeof OffscreenCanvas === 'function') { const w = new Worker(new URL('./adworker.js', import.meta.url), { type: 'module' }), lost = () => { worker = null; busy = false; for (const f of waiting.values()) f(null); waiting.clear(); }; w.onerror = lost; w.onmessageerror = lost; w.onmessage = ({ data: d }) => { if (d.up) { worker = w; return; } waiting.get(d.n)?.(d.bmp ?? null); waiting.delete(d.n); }; } } catch { /* painted here instead */ }
  const env = () => { const r = G.story?.regime ?? { n: 1, name: 'President for Life Orlo Vant', stability: 100 }; return { n: (r.n - 1) % 5 + 1, name: String(r.name).split(',')[0], grip: r.stability }; };
  const label = c => { if (c.key !== 'still') return c.key; const e = env(); return `still${e.n}${e.grip < 20 ? 'c' : e.grip < 50 ? 'b' : 'a'}`; };
  const glow = { value: 0 }, material = tall => { const m = new THREE.MeshStandardMaterial({ color: 0x777777, roughness: .68, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }); m.userData.lit = tall ? 0 : 1;
    m.onBeforeCompile = sh => { sh.uniforms.uGlow = glow; sh.uniforms.uLit = { value: m.userData.lit }; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow, uLit;').replace('#include <emissivemap_fragment>', `#ifdef USE_MAP
      { float x = vMapUv.x, y = vMapUv.y, l = 0.; for (int i = 0; i < 3; i++) { float d = (x - (.1625 + float(i) * .3375)) / (.10 + y * .13 * 0. + (1. - y) * .13); l += exp(-d * d); } totalEmissiveRadiance += diffuseColor.rgb * uGlow * uLit * (.22 + l * mix(.45, 1.25, y * y)); }
      #endif`); }; m.customProgramCacheKey = () => 'sign2'; return m; };
  async function make(c, key) {
    const pic = pics.get(key); let img = null; busy = true; const px = Math.round(size() * (c.tall ? .5 : c.ad && LONG.includes(c.ad) ? .7 : c.key[4] === ':' || c.key[5] === ':' ? .5 : 1)), seed = mix(key.length * 977, key.charCodeAt(0) * 131 + key.charCodeAt(key.length - 1));
    try {
      if (c.s) { const I = new Image(); I.decoding = 'async'; I.src = here(`data/ads/${String(c.tall ? c.s.tall : c.s.image).replace(/^.*\//, '')}`); await I.decode(); img = sponsor(I, c.s, px, c.tall); }
      else { if (worker) img = await new Promise(r => { const n = ++seq; waiting.set(n, r); worker.postMessage({ n, id: c.ad.id, px, env: env(), seed }); }); if (!img) { await fonts(); img = paint(c.ad, px, env(), seed); } }
    } catch (e) { if (c.s) { console.warn('[signs]', c.s.name, e?.message ?? e); c.s.dead = true; dirty = true; } }
    busy = false; if (!img || pics.get(key) !== pic) { img?.close?.(); return; } const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = Math.min(8, G.renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; t.onUpdate = () => { img.close?.(); t.onUpdate = null; }; pic.t = t; pic.m.map = t; pic.m.color.set(0xffffff); pic.m.needsUpdate = true;
  }
  const drop = (k, p) => { pics.delete(k); p.t?.dispose(); p.m.dispose(); };

  // ---- faces
  const quad = (w, h, y, x) => { const g = new THREE.PlaneGeometry(w, h); g.rotateY(Math.PI / 2); g.translate(x, y, 0); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i)); return g; }, SHAPE = { billboard: [quad(7.92, 3.96, 5.4, .16), 340, 2], poster: [quad(1.3, 1.95, 1.75, .052), 70, 2], mural: [quad(7.4, 3.7, 0, .02), 330, 1], fascia: [quad(4.72, .682, 0, .004), 140, 1], plate: [quad(2.6, 1.3, 0, .034), 120, 2] }, wide = SHAPE.billboard[0];
  const pool = [], M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(); let at = -1, t = 0, dirty = true, faces = [], seen = false, said = 0, next = 700, need = [];
  const mesh = i => pool[i] ??= (() => { const m = new THREE.Mesh(wide); m.matrixAutoUpdate = false; m.receiveShadow = true; m.visible = false; root.add(m); return m; })();
  function refresh() {
    const c = G.camera.position; if (at !== G.world.signsAt || dirty) { at = G.world.signsAt; dirty = false; faces = []; for (const p of G.world.signs ?? []) for (let i = 0; i < SHAPE[p.k][2]; i++) faces.push({ p, i, c: choose(p, i) }); }
    const L = []; for (const f of faces) { const p = f.p, dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz), far = SHAPE[p.k][1] * p.s; if (d > far) continue; const on = (dx * Math.cos(p.rot) - dz * Math.sin(p.rot)) * (f.i ? -1 : 1) > -.5; if (on) L.push([d / far, f]); } L.sort((a, b) => a[0] - b[0]); L.length = Math.min(L.length, 32); need = [];
    const now = G.time.now; L.forEach(([, f], i) => { const m = mesh(i), key = label(f.c), p = f.p; let pic = pics.get(key); if (!pic) { pics.set(key, pic = { m: material(p.k !== 'billboard' && p.k !== 'mural'), t: null, used: 0 }); need.push([f.c, key]); } else if (!pic.t && !busy) need.push([f.c, key]); pic.used = now; m.geometry = SHAPE[p.k][0]; m.material = pic.m; m.matrix.compose(v.set(p.x, p.y, p.z), q.setFromEuler(e.set(0, p.rot + (f.i ? Math.PI : 0), 0)), s.setScalar(p.s)); m.matrixWorldNeedsUpdate = true; m.visible = true; });
    for (let i = L.length; i < pool.length; i++) pool[i].visible = false; if (pics.size > MAX) for (const [k, p] of [...pics].sort((a, b) => a[1].used - b[1].used)) { if (pics.size <= MAX || p.used === now) break; if (p.t) drop(k, p); }
    const P = G.player?.pos, b = L[0]?.[1]?.p; if (!seen && b?.k === 'billboard' && P && G.state.mode === 'play' && G.state.phase === 'build' && Math.hypot(P.x - b.x, P.z - b.z) < 40) { seen = true; G.story?.say?.('sign', .5); }
  }
  G.bus.on('world:ready', () => { dirty = true; seen = false; }); G.bus.on('mode', ({ mode }) => { if (mode === 'infil') { said = G.state.time > 700 ? RADIO.length : 0; next = G.state.time + 700; } });
  // Losing the graphics context loses the painted bitmaps as well: start over
  G.renderer.domElement.addEventListener('webglcontextrestored', () => { for (const [k, p] of [...pics]) drop(k, p); dirty = true; });
  return {
    info, sponsors: running, dirty() { dirty = true; }, root, get waiting() { return busy || need.length > 0; }, get faces() { return faces; },
    update(dt) {
      glow.value = (G.world.sky?.params?.lamps ?? 0) * .62; if ((t -= dt) <= 0) { t = .4; refresh(); } if (need.length && !busy) make(...need.shift());
      if (said < RADIO.length && G.state.mode === 'play' && G.state.phase === 'build' && G.state.time > next && (G.state.timer ?? 0) > 45) { G.story?.say?.(RADIO[said++]); next = G.state.time + 840; } // a word from the sponsors, now and then
    },
  };
}
