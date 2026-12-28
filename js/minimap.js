// Both maps. The small one sits in the HUD: in first person it covers 90 m each way and turns with you; overhead it is
// larger, north-up and zoomable. The big one (M) covers as much of the endless world as you want: pan, zoom, waypoint.
// They share one painter. Everything read from G.world is optional here: a missing piece just isn't drawn.
import { el, svg, glyph, glyphPath, show, text, cls, clamp, metres, compassWord, N, O, S } from './ui-kit.js';
const TAU = Math.PI * 2, CAT = { logistics: '#9aa0a4', production: '#e4dfd2', power: '#f0b400', defence: '#ff7a2e' }, DARK = 'rgba(10,12,14,.85)', RED = '#ff3b2f', BONE = '#e4dfd2', FPS_SPAN = 180;

// ---------------------------------------------------------------- safe views of the world
export function createSurvey(G) {
  const cleared = new Set(), buf = [], call = (name, ...a) => { const f = G.world?.[name]; if (typeof f !== 'function') return undefined; try { return f.apply(G.world, a); } catch { return undefined; } }, list = v => Array.isArray(v) ? v : [];
  G.bus.on('camp:clear', ({ id }) => cleared.add(id)); G.bus.on('camp:supplied', ({ id }) => cleared.delete(id)); G.bus.on('world:ready', () => cleared.clear());
  // Whether a camp is cleared: its own flag, the event, or what the enemies module says after a load or a join.
  const isClear = (q, st) => { if (q.cleared === true || cleared.has(q.id)) return true; if (!st) return false; if (st instanceof Set) return st.has(q.id); if (Array.isArray(st)) return st.some(s => s === q.id || (O(s) && (s.id ?? s[0]) === q.id && !!(s.cleared ?? s.done ?? s[1]))); const s = O(st.cleared) ?? st; if (Array.isArray(s)) return s.includes(q.id); const v = s[q.id]; return v === true || v === 'cleared' || !!(O(v) && (v.cleared ?? v.done)); };
  const near = (fn, all, x, z, r) => { buf.length = 0; const got = call(fn, x, z, r, buf); return Array.isArray(got) ? got : buf.length ? buf : list(all).filter(q => O(q) && Math.hypot(q.x - x, q.z - z) < r); };
  const V = {
    home: () => O(G.world?.corePos) ?? { x: .5, y: 0, z: .5 }, gates: () => list(G.world?.gates).filter(g => O(g) && isFinite(g.x)), known: (x, z) => call('explored', x, z) !== false,
    biome: (x, z) => S(O(call('biomeAt', x, z))?.name), here: () => S(O(G.world?.biome)?.name),
    camps(x, z, r) { const st = (() => { try { return O(G.enemies.campState?.()); } catch { return null; } })(); return near('campsNear', G.world?.camps, x, z, r).map(q => ({ id: q.id, x: q.x, z: q.z, r: N(q.r, 20), level: N(q.level, 1), town: q.town, name: q.name, cleared: isClear(q, st) })); },
    ore: (x, z, r) => near('patchesNear', G.world?.patches, x, z, r).map(q => ({ item: q.item, x: q.x, z: q.z, r: N(q.r, 5) })),
    basins: () => list(G.world?.basins).filter(q => O(q) && isFinite(q.x) && N(q.r ?? q.rMax) > 0),
    waypoint: null,
    // "1.2 km north-east of home"
    whereabouts(x, z) { const h = V.home(), d = Math.hypot(x - h.x, z - h.z); return d < 40 ? 'At home' : `${metres(d)} ${compassWord(x - h.x, z - h.z)} of home`; },
  };
  G.bus.on('world:ready', () => { V.waypoint = null; });
  return V;
}

// Terrain for a window, copied out of world.mapCanvas with some margin so panning and walking rarely ask again.
function createGround(G, V, fogN) {
  const cv = document.createElement('canvas'), c = cv.getContext('2d'), fog = document.createElement('canvas'), f = fog.getContext('2d'); fog.width = fog.height = fogN; const im = f.createImageData(fogN, fogN), L = { cx: 0, cz: 0, span: 0, ver: null, t: 0, ok: false };
  G.bus.on('world:ready', () => { L.ok = false; }); for (let i = 0; i < fogN * fogN; i++) { im.data[i * 4] = 16; im.data[i * 4 + 1] = 18; im.data[i * 4 + 2] = 20; }
  return {
    // need = metres that must be covered, px = pixels they will fill
    draw(to, cx, cz, need, px, t) {
      const w = G.world, off = Math.max(Math.abs(cx - L.cx), Math.abs(cz - L.cz)), stale = !L.ok || off > (L.span - need) / 2 || L.span > need * 2.6 || (t > L.t && (w?.mapVersion !== L.ver || t > L.t + 1.5));
      if (stale && typeof w?.mapCanvas === 'function') {
        const grow = need > 320 ? 1.2 : 1.45, span = need * grow, size = clamp(Math.round(px * grow), 64, 2400); let src = null; try { src = w.mapCanvas(cx, cz, span, size); } catch { /* drawn plain */ }
        L.t = t + .25; L.ver = w.mapVersion;
        if (O(src) && src.width > 1) {
          if (cv.width !== src.width || cv.height !== src.height) { cv.width = src.width; cv.height = src.height; } else c.clearRect(0, 0, cv.width, cv.height); c.drawImage(src, 0, 0); Object.assign(L, { cx, cz, span, ok: true });
          if (typeof w.explored === 'function' && w.mapFogged !== true) { for (let j = 0; j < fogN; j++) for (let i = 0; i < fogN; i++) im.data[(j * fogN + i) * 4 + 3] = V.known(cx + ((i + .5) / fogN - .5) * span, cz + ((j + .5) / fogN - .5) * span) ? 0 : 206; f.putImageData(im, 0, 0); c.drawImage(fog, 0, 0, cv.width, cv.height); }
        }
      }
      if (L.ok) to.drawImage(cv, L.cx - L.span / 2, L.cz - L.span / 2, L.span, L.span); return L.ok;
    },
  };
}

// ---------------------------------------------------------------- the painter
// v: { w, h px, cx, cz centre in metres, k px per metre, rot, u size of one interface pixel, t clock, big, tac }
function createPainter(G, V) {
  const rects = {}; let dirty = true, rectT = 0, seenUntil = -1; for (const e of ['place', 'remove', 'ent:die', 'mode', 'world:ready']) G.bus.on(e, () => { dirty = true; });
  G.bus.on('streak:use', ({ id }) => { if (id === 'sweep') seenUntil = N(G.time.now) + 20; }); G.bus.on('mode', () => { seenUntil = -1; });
  function collect() { for (const k in rects) rects[k].length = 0; for (const e of G.factory.entities?.values?.() ?? []) { const k = e.type === 'core' ? 'core' : e.def?.cat ?? 'production'; (rects[k] ??= []).push(e.gx, e.gz, e.w, e.d, e.def?.cat === 'defence' ? 1 : 0); } }
  return (c, ground, v, coming, pings, alarm) => {
    const { w, h, cx, cz, k, rot, u, t, big, tac } = v, p = G.player, cs = Math.cos(rot), sn = Math.sin(rot), home = V.home(), reach = Math.hypot(w, h) / 2 / k;
    if (dirty && t > rectT) { dirty = false; rectT = t + .25; collect(); }
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#15191c'; c.fillRect(0, 0, w, h); c.save(); c.translate(w / 2, h / 2); c.rotate(rot); c.scale(k, k); c.translate(-cx, -cz);
    const has = ground.draw(c, cx, cz, Math.max(w, h) / k * (tac || big ? 1 : 1.42), Math.max(w, h) * (tac || big ? 1 : 1.42), t); // a turning map needs its corners too 
    if (has) { c.fillStyle = 'rgba(12,14,16,.16)'; c.fillRect(cx - reach, cz - reach, reach * 2, reach * 2); }
    if (big) { // a quiet grid so distance can be judged
      const step = [50, 100, 250, 500, 1000, 2500].find(s => s * k > 90 * u) ?? 5000; c.lineWidth = 1 / k; c.strokeStyle = 'rgba(228,223,210,.09)'; c.beginPath(); const x0 = cx - w / 2 / k, x1 = cx + w / 2 / k, z0 = cz - h / 2 / k, z1 = cz + h / 2 / k; for (let x = Math.ceil(x0 / step) * step; x < x1; x += step) { c.moveTo(x, z0); c.lineTo(x, z1); } for (let z = Math.ceil(z0 / step) * step; z < z1; z += step) { c.moveTo(x0, z); c.lineTo(x1, z); } c.stroke(); v.step = step;
      c.setLineDash([7 / k * u, 6 / k * u]); c.lineWidth = 1.5 * u / k; c.strokeStyle = 'rgba(228,223,210,.38)'; for (const b of V.basins()) { const r = N(b.r ?? b.rMax); if (Math.hypot(b.x - cx, b.z - cz) < reach + r && V.known(b.x, b.z)) { c.beginPath(); c.arc(b.x, b.z, r, 0, TAU); c.stroke(); } } c.setLineDash([]); // flat ground you have found
    }
    if (big || tac) { // where a radio works, and which towers hear each other
      for (const e of G.radio?.dark ?? []) { c.lineWidth = 1.4 * u / k; c.setLineDash([4 / k * u, 7 / k * u]); c.strokeStyle = 'rgba(228,223,210,.4)'; c.beginPath(); c.arc(e.cx, e.cz, G.cfg.RADIO.tower, 0, TAU); c.stroke(); c.setLineDash([]); }
      const L = G.radio?.nodes ?? []; if (L.length > 1 || (G.net?.online && big)) { c.lineWidth = 1.6 * u / k; for (const n of L) { const lit = n.net === 0; c.fillStyle = lit ? 'rgba(143,207,79,.10)' : 'rgba(240,180,0,.09)'; c.strokeStyle = lit ? 'rgba(143,207,79,.55)' : 'rgba(240,180,0,.55)'; c.beginPath(); c.arc(n.x, n.z, n.r, 0, TAU); c.fill(); c.stroke(); } c.setLineDash([5 / k * u, 5 / k * u]); for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (Math.hypot(L[i].x - L[j].x, L[i].z - L[j].z) <= Math.min(L[i].far, L[j].far)) { c.strokeStyle = L[i].net === 0 ? 'rgba(143,207,79,.5)' : 'rgba(240,180,0,.5)'; c.beginPath(); c.moveTo(L[i].x, L[i].z); c.lineTo(L[j].x, L[j].z); c.stroke(); } c.setLineDash([]); }
    }
    if (big || tac) { // how far the factory can be heard
      const r = v.aim ? 0 : N(G.command?.hear); if (r > 0) { c.lineWidth = 1.8 * u / k; c.setLineDash([3 / k * u, 5 / k * u]); c.strokeStyle = 'rgba(255,160,60,.75)'; c.fillStyle = 'rgba(255,140,40,.05)'; c.beginPath(); c.arc(home.x, home.z, r, 0, TAU); c.fill(); c.stroke(); c.setLineDash([]); }
    }
    const R_ = G.rails?.segs; if (R_?.size) for (const [lw, col] of [[3.4, 'rgba(10,12,14,.8)'], [1.7, '#e4dfd2']]) { c.lineWidth = lw * u / k; c.strokeStyle = col; c.lineJoin = 'round'; c.beginPath(); for (const s of R_.values()) { const q = s.p, m = q[q.length >> 1]; if (Math.abs(m[0] - cx) > reach + 70 || Math.abs(m[2] - cz) > reach + 70) continue; c.moveTo(q[0][0], q[0][2]); const st = k < .6 ? 4 : 1; for (let i = st; i < q.length; i += st) c.lineTo(q[i][0], q[i][2]); c.lineTo(q[q.length - 1][0], q[q.length - 1][2]); } c.stroke(); }
    const inset = Math.min(.12, .5 / k); // buildings, one colour at a time
    for (const cat in rects) { const l = rects[cat]; c.fillStyle = CAT[cat] ?? BONE; for (let i = 0; i < l.length; i += 5) if (Math.abs(l[i] - cx) < reach && Math.abs(l[i + 1] - cz) < reach) c.fillRect(l[i] + inset, l[i + 1] + inset, l[i + 2] - inset * 2, l[i + 3] - inset * 2); if (cat === 'defence' && k > .7) { c.fillStyle = '#101214'; for (let i = 0; i < l.length; i += 5) if (l[i + 4]) c.fillRect(l[i] + l[i + 2] * .34, l[i + 1] + l[i + 3] * .34, l[i + 2] * .32, l[i + 3] * .32); } }
    c.restore();
    let X = 0, Y = 0; const at = (x, z) => { const a = (x - cx) * k, d = (z - cz) * k; X = w / 2 + a * cs - d * sn; Y = h / 2 + a * sn + d * cs; return X > 0 && Y > 0 && X < w && Y < h; }, rimmed = m => { const rx = w / 2 - m, ry = h / 2 - m, dx = X - w / 2, dy = Y - h / 2, q = Math.max(Math.abs(dx) / rx, Math.abs(dy) / ry); if (q > 1) { X = w / 2 + dx / q; Y = h / 2 + dy / q; } return q > 1; };
    const mark = (name, r, fill) => { c.save(); c.translate(X - r, Y - r); c.scale(r / 12, r / 12); c.lineWidth = 3 * u * 12 / r * .8; c.strokeStyle = DARK; c.lineJoin = 'round'; const q = glyphPath(name); c.stroke(q); c.fillStyle = fill; c.fill(q, 'evenodd'); c.restore(); };
    const tri = (r, fill) => { c.beginPath(); c.moveTo(0, -r); c.lineTo(r * .8, r * .8); c.lineTo(0, r * .35); c.lineTo(-r * .8, r * .8); c.closePath(); c.fillStyle = fill; c.fill(); c.stroke(); }, facing = (a, r, fill) => { c.save(); c.translate(X, Y); c.rotate(a); tri(r, fill); c.restore(); };
    const label = (s, dy, col = BONE) => { c.font = `650 ${13 * u}px Archivo,Arial,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3.5 * u; c.strokeStyle = 'rgba(10,12,14,.9)'; c.lineJoin = 'round'; c.strokeText(s, X, Y + dy); c.fillStyle = col; c.fillText(s, X, Y + dy); };
    c.lineWidth = 1.2 * u; c.strokeStyle = DARK;
    // ore you have found
    if (big || tac) for (const q of V.ore(cx, cz, reach)) if (V.known(q.x, q.z) && at(q.x, q.z)) { const s = G.cfg.ITEMS[q.item]; if (s) mark(q.item, (big ? 9 : 6.5) * u, s.hud); }
    // home
    at(home.x, home.z); rimmed((big ? 13 : 7) * u); if (big) { mark('core', 12 * u, '#fff'); if (k < 2) label('Home', 20 * u); } else { const r = Math.max(4 * u, 2.5 * k); c.fillStyle = BONE; c.fillRect(X - r, Y - r, r * 2, r * 2); c.strokeRect(X - r, Y - r, r * 2, r * 2); c.fillStyle = '#e8590c'; c.fillRect(X - r * .45, Y - r * .45, r * .9, r * .9); }
    if (tac) { const f = G.director.focus; at(f.x, f.z); c.strokeStyle = 'rgba(228,223,210,.9)'; const vw = Math.max(9 * u, 20 * k); c.strokeRect(X - vw, Y - vw * .6, vw * 2, vw * 1.2); c.strokeStyle = DARK; }
    // camps: a tent with a dot per level, struck through once cleared
    for (const q of V.camps(cx, cz, reach)) {
      if (!V.known(q.x, q.z) || !at(q.x, q.z)) continue; const r = (big ? q.town ? 13 : 11 : 6.5) * u; if (q.town) { mark('town', r, q.cleared ? '#8fcf4f' : RED); if (big) label(q.cleared && G.towns?.waiting(q.id) > 0 ? `${q.name}, ${G.towns.waiting(q.id)} waiting` : q.name, -20 * u, q.cleared ? '#c9ecaa' : 'rgba(255,170,160,.98)'); if (q.cleared) continue; } else mark('camp', r, q.cleared ? '#9aa0a4' : RED);
      if (q.cleared) { c.lineCap = 'round'; for (const [lw, col] of [[4.5 * u, DARK], [2.4 * u, BONE]]) { c.lineWidth = lw; c.strokeStyle = col; c.beginPath(); c.moveTo(X - r, Y + r * .9); c.lineTo(X + r, Y - r * .9); c.stroke(); } c.lineCap = 'butt'; } else { if ((big || tac) && G.command?.hears(q)) { c.strokeStyle = '#ffa03c'; c.lineWidth = 1.6 * u; c.beginPath(); c.arc(X, Y, r * 1.75, 0, TAU); c.stroke(); } if (big && k > .55) label(G.cfg.COMMAND.camps[q.level] ?? 'Camp', 26 * u, 'rgba(255,150,140,.95)'); const n = Math.min(5, q.level), d = (big ? 5 : 3.4) * u; c.fillStyle = RED; for (let i = 0; i < n; i++) c.fillRect(X + (i - (n - 1) / 2) * d - d * .3, Y + r * 1.12, d * .62, d * .62); } c.lineWidth = 1.2 * u; c.strokeStyle = DARK;
    }
    // how far the guns that point up reach, once that matters to you
    if ((big || tac) && G.research.done.has('heli')) for (const q of V.camps(cx, cz, reach + 130)) if (!q.cleared && V.known(q.x, q.z) && G.enemies.squads?.flakAt(q)) { at(q.x, q.z); c.lineWidth = 1.5 * u; c.setLineDash([3 * u, 5 * u]); c.strokeStyle = 'rgba(255,90,70,.75)'; c.beginPath(); c.arc(X, Y, G.cfg.VEHICLES.guns.aagun.range * k, 0, TAU); c.stroke(); c.setLineDash([]); c.strokeStyle = DARK; c.lineWidth = 1.2 * u; }
    // artillery: where their guns are, as well as anybody knows, what is in the air, and what has been ordered
    for (const q of G.arty?.theirs ?? []) { at(q.x, q.z); if (!q.found && q.r > 0) { c.fillStyle = 'rgba(255,59,47,.10)'; c.strokeStyle = 'rgba(255,90,70,.85)'; c.lineWidth = 1.6 * u; c.setLineDash([6 * u, 5 * u]); c.beginPath(); c.arc(X, Y, q.r * k, 0, TAU); c.fill(); c.stroke(); c.setLineDash([]); if (big) label('A gun, somewhere here', 0, 'rgba(255,170,160,.98)'); } else { if (rimmed(9 * u) && !big && !tac) continue; mark('fieldgun', (big ? 13 : 8) * u, '#ff7a2e'); if (big) label('Their gun', 20 * u, 'rgba(255,200,170,.98)'); } c.strokeStyle = DARK; c.lineWidth = 1.2 * u; }
    if (big || tac) for (const q of G.arty?.marks ?? []) { at(q.x, q.z); c.strokeStyle = '#ff7a2e'; c.lineWidth = 2 * u; c.beginPath(); c.arc(X, Y, 8 * u, 0, TAU); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(X + a * 5 * u, Y + b * 5 * u); c.lineTo(X + a * 12 * u, Y + b * 12 * u); } c.stroke(); c.strokeStyle = DARK; c.lineWidth = 1.2 * u; }
    for (const q of G.arty?.flying ?? []) { if (!q.mine && !G.arty.radar) continue; at(q.p.x, q.p.z); if (X < 0 || Y < 0 || X > w || Y > h) continue; c.fillStyle = q.mine ? '#fff' : RED; c.beginPath(); c.arc(X, Y, 2.6 * u, 0, TAU); c.fill(); c.stroke(); if (!q.mine) { at(q.x, q.z); c.strokeStyle = RED; c.lineWidth = 2 * u; c.beginPath(); c.arc(X, Y, Math.max(4 * u, 6 * k), 0, TAU); c.stroke(); c.strokeStyle = DARK; c.lineWidth = 1.2 * u; } }
    if (G.palace?.where && (big || G.palace.active)) { const q = G.palace.where, hot = G.palace.active; at(q.x, q.z); mark('town', 15 * u, hot ? RED : '#d8b04a'); if (big) label(`${q.name}, the capital`, -22 * u, hot ? 'rgba(255,170,160,.98)' : 'rgba(240,214,150,.95)'); }
    if (v.aim) { // pointing the guns: how far each reaches, and how widely the shells would fall
      const drawn = []; for (const e of G.factory.byType('howitzer') ?? []) { at(e.cx, e.cz); mark('heshell', 9 * u, e.ammo > 0 ? '#ffb347' : '#9aa0a4'); if (drawn.some(q => Math.hypot(q.cx - e.cx, q.cz - e.cz) < 45)) continue; drawn.push(e); c.lineWidth = 1.8 * u; c.setLineDash([9 * u, 6 * u]); c.strokeStyle = e.ammo > 0 ? 'rgba(255,160,60,.9)' : 'rgba(228,223,210,.45)'; c.beginPath(); c.arc(X, Y, G.arty.range * k, 0, TAU); c.stroke(); c.setLineDash([3 * u, 4 * u]); c.beginPath(); c.arc(X, Y, e.def.minRange * k, 0, TAU); c.stroke(); c.setLineDash([]); }
      const q = v.aim.at; if (q) { const f = v.aim.can, col = f.why ? '#9aa0a4' : '#ff7a2e', r = Math.max(9 * u, (f.spread + G.cfg.ARTY.splash) * k); at(q.x, q.z); c.fillStyle = f.why ? 'rgba(154,160,164,.18)' : 'rgba(255,122,46,.24)'; c.strokeStyle = col; c.lineWidth = 2.4 * u; c.beginPath(); c.arc(X, Y, r, 0, TAU); c.fill(); c.stroke(); c.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(X + a * r * .55, Y + b * r * .55); c.lineTo(X + a * (r + 9 * u), Y + b * (r + 9 * u)); } c.stroke(); } c.strokeStyle = DARK; c.lineWidth = 1.2 * u;
    }
    // what they know about, and what of theirs is on the road
    for (const q of G.command?.known ?? []) { at(q.x, q.z); if (rimmed(9 * u) && !big && !tac) continue; mark('eye', (big ? 9 : 7) * u, '#ff7a2e'); }
    for (const q of G.command?.movers ?? []) { if (!at(q.x, q.z)) continue; if (q.kind === 'convoy') mark('truck', (big ? 9 : 6.5) * u, '#ffb347'); else { c.save(); c.translate(X, Y); c.rotate(rot + q.a + Math.PI / 2); tri((big ? 6.5 : 5) * u, q.kind === 'raid' ? RED : '#ff9a8a'); c.restore(); } }
    for (const t of G.rails?.trains ?? []) if (t.shown) { const q = t.list[t.list.length >> 1]; if (at(q.x, q.z)) mark('rail', (big ? 10 : 6.5) * u, '#8fcf4f'); } for (const t of G.freight?.trucks ?? []) if (t.st !== 'dead' && (big || tac) && at(t.x, t.z)) mark('truck', 7 * u, '#8fcf4f');
    for (const v of G.vehicles?.mine ?? []) if (v !== p.ride && at(v.x, v.z)) { rimmed(8 * u); mark(v.kind, (big ? 11 : 7) * u, '#fff'); }
    // roads into home: outlines, and solid and pulsing where the next assault comes from
    const gate = (g, r, fill) => { c.save(); c.translate(X, Y); c.rotate(rot + Math.atan2(g.z - home.z, g.x - home.x) - Math.PI / 2); c.beginPath(); c.moveTo(0, -r); c.lineTo(r, r * .7); c.lineTo(-r, r * .7); c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); c.strokeStyle = DARK; } else c.strokeStyle = BONE; c.stroke(); c.restore(); };
    if (tac || big) for (const g of V.gates()) if (!coming.includes(g) && at(g.x, g.z)) { gate(g, 5 * u); if (big && k > .7) label(S(g.name), 14 * u, 'rgba(228,223,210,.75)'); }
    const pulse = .5 + .5 * Math.sin(t * 5); for (const g of coming) { at(g.x, g.z); const out = rimmed(9 * u); gate(g, (6 + pulse * 1.8) * u * (big ? 1.25 : 1), G.state.phase === 'assault' ? RED : '#ff7a2e'); if (big && !out) label(S(g.name), 17 * u); }
    // hostiles: near you, near home, firing, or marked by a sweep
    const all = N(G.enemies.revealing) > 0 || N(G.time.now) < seenUntil, mine = p.pos;
    for (const e of G.enemies.list ?? []) {
      if (e.dead || !e.pos) continue; const dx = e.pos.x - mine.x, dz = e.pos.z - mine.z, qx = e.pos.x - home.x, qz = e.pos.z - home.z; if (!all && dx * dx + dz * dz > (tac ? 0 : 1225) && qx * qx + qz * qz > (tac ? 8100 : 2025) && t - N(e._shot, -9) > 1.5) continue;
      if (!at(e.pos.x, e.pos.z)) continue; c.fillStyle = RED; c.beginPath(); c.arc(X, Y, (e.def?.boss ? 7 : e.elite || N(e.def?.budget) > 7 ? 4.4 : 3.2) * u, 0, TAU); c.fill(); c.stroke();
    }
    const o = O(O(G.objectives.current)?.marker); if (o) { at(o.x, o.z); rimmed(8 * u); mark('mark', (big ? 10 : 7) * u, '#f0b400'); }
    const wp = V.waypoint; if (wp) { at(wp.x, wp.z); rimmed(9 * u); mark('flag', (big ? 12 : 8) * u, '#fff'); if (big) label(metres(Math.hypot(wp.x - mine.x, wp.z - mine.z)), 20 * u); }
    for (const q of pings) { at(q.pos.x, q.pos.z); rimmed(8 * u); c.strokeStyle = q.color; c.lineWidth = 2 * u; c.beginPath(); c.arc(X, Y, (4 + (t * 14 % 9)) * u, 0, TAU); c.stroke(); }
    if (alarm) { at(home.x, home.z); rimmed(8 * u); c.strokeStyle = RED; c.lineWidth = 2.4 * u; c.beginPath(); c.arc(X, Y, (8 + (t * 26 % 14)) * u, 0, TAU); c.stroke(); } c.lineWidth = 1.2 * u; c.strokeStyle = DARK;
    for (const q of G.players.list) { if (q.local || !q.alive) continue; at(q.pos.x, q.pos.z); rimmed(7 * u); facing(rot - q.yaw, (big ? 9 : 6) * u, q.color); if (big) label(q.name, 18 * u, q.color); c.lineWidth = 1.2 * u; c.strokeStyle = DARK; }
    at(mine.x, mine.z); if (tac || big) rimmed(9 * u); facing(rot - N(p.yaw), (big ? 10 : 7) * u, '#fff');
  };
}

// ---------------------------------------------------------------- the small map
export function createMinimap(G, U, V, paint) {
  const cv = el('canvas'), c = cv.getContext('2d'), tools = el('div', 'mz'), box = el('div', 'map', cv, el('i', 'c1'), el('i', 'c2'), tools), ground = createGround(G, V, 36);
  let size = 0, dpr = 1, span = FPS_SPAN, want = 260, pan = null, drag = null, lx = 0, lz = 0;
  const measure = () => { size = cv.clientWidth; dpr = Math.min(2, devicePixelRatio || 1); cv.width = cv.height = Math.max(2, Math.round(size * dpr)); };
  addEventListener('resize', () => { size = 0; }); G.bus.on('view', () => { size = 0; pan = null; }); G.bus.on('world:ready', () => { pan = null; });
  const zoom = k => { want = clamp(want * k, 90, 1200); };
  for (const [label, name, fn] of [['−', 'Zoom out', () => zoom(1.5)], ['+', 'Zoom in', () => zoom(1 / 1.5)], ['Map', 'Open the full map', () => U.open('map')]]) { const b = el('button', '', label); b.type = 'button'; b.tabIndex = -1; b.title = name; b.setAttribute('aria-label', name); b.addEventListener('click', fn); tools.append(b); }
  cv.addEventListener('wheel', e => { if (!U.tactical) return; e.preventDefault(); zoom(e.deltaY > 0 ? 1.25 : 1 / 1.25); }, { passive: false });
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture?.(e.pointerId); drag = { x: e.clientX, y: e.clientY, far: false }; });
  cv.addEventListener('pointermove', e => { if (!drag || !U.tactical) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.far && Math.hypot(dx, dy) < 5) return; drag.far = true; drag.x = e.clientX; drag.y = e.clientY; pan ??= { x: lx, z: lz }; pan.x -= dx / size * span; pan.z -= dy / size * span; });
  // A click moves the overhead camera there when the director can do that; otherwise it opens the full map.
  cv.addEventListener('pointerup', e => { if (drag && !drag.far) { const r = cv.getBoundingClientRect(); if (U.tactical && typeof G.director.panTo === 'function') { pan = null; G.director.panTo(lx + ((e.clientX - r.left) / r.width - .5) * span, lz + ((e.clientY - r.top) / r.height - .5) * span); } else U.open('map'); } drag = null; });
  return {
    el: box,
    draw(t, coming, pings, alarm) {
      if (!size) { measure(); show(tools, U.tactical); } if (!size) return; const tac = U.tactical, p = G.player.pos, px = size * dpr; span += ((tac ? want : FPS_SPAN) - span) * .3; const a = tac ? pan ?? G.director.focus : p; lx = a.x; lz = a.z;
      paint(c, ground, { w: px, h: px, cx: lx, cz: lz, k: px / span, rot: tac ? 0 : N(G.player.yaw), u: dpr * (tac ? 1.15 : 1) * Math.max(.8, size / 190), t, tac }, coming, pings, alarm);
    },
  };
}

// ---------------------------------------------------------------- the full map (M)
export function createBigMap(G, U, V, paint, feedOf) {
  const cv = el('canvas'), c = cv.getContext('2d'), ground = createGround(G, V, 72), where = el('b'), what = el('span'), scaleT = el('span'), scaleB = el('i'), wpT = el('span'), clear = el('button', 'btn small', 'Clear waypoint'), aimB = el('button', 'btn small aimb', svg(glyph('heshell')), el('span', '', 'Artillery')), close = el('button', 'x', svg(glyph('cross')), el('span', '', 'Close')), stage = el('div', 'stage', cv);
  const btn = (label, name, fn) => { const b = el('button', '', label); b.type = 'button'; b.title = name; b.setAttribute('aria-label', name); b.addEventListener('click', fn); return b; }, key = (g, s, col) => el('span', '', svg(`<span class="it" style="color:${col}">${glyph(g)}</span>`), s);
  const el_ = el('section', 'full bigmap', el('header', '', el('h2', '', 'Map'), el('div', 'spot', where, what), wpT, clear, aimB, close), stage);
  stage.append(el('div', 'legend', key('core', 'Home', '#fff'), key('camp', 'Camp, one dot per level', RED), key('town', 'Town. Green once it is free', '#8fcf4f'), key('iron_ore', 'Ore', '#8fa6ba'), key('mark', 'Objective', '#f0b400'), key('flag', 'Waypoint', '#fff'), key('gate', 'Next assault', '#ff7a2e'), key('truck', 'Supply convoy', '#ffb347'), key('eye', 'Reported to them', '#ff7a2e'), key('ear', 'Can hear your factory', '#ffa03c'), key('radio', 'Radio cover', '#8fcf4f'), key('fieldgun', 'Their artillery', '#ff7a2e')), el('div', 'mz big', btn('−', 'Zoom out', () => zoom(1.5)), btn('+', 'Zoom in', () => zoom(1 / 1.5)), btn('Me', 'Centre on me', () => go(G.player.pos)), btn('Home', 'Centre on home', () => go(V.home()))), el('div', 'scale', scaleB, scaleT), el('p', 'maphelp', G.input.touch ? 'Tap to set a waypoint. Drag to move, pinch to zoom.' : 'Click to set a waypoint, right click to clear it. Drag to move, wheel to zoom.'));
  // The guns: pick a spot, read what it would do, then fire.
  const fT = el('b'), fS = el('p'), fire = el('button', 'btn main', 'Fire'), fKey = el('span', 'fk'), fbox = el('div', 'firebox', el('div', '', fT, fS), fire), help = stage.querySelector('.maphelp'), HELP = help.textContent; stage.append(fbox); fire.type = 'button'; let aim = null;
  const setAim = on => { aim = on && G.arty?.any ? { at: null, can: null, t: 0 } : null; if (aim) { span = Math.max(span, Math.min(6000, G.arty.range * 2 * Math.max(1, (stage.clientWidth || 1) / (stage.clientHeight || 1)) * 1.08)); const L = G.factory.byType('howitzer'); to = { x: L.reduce((a, e) => a + e.cx, 0) / L.length, z: L.reduce((a, e) => a + e.cz, 0) / L.length }; } cls(aimB, 'on', !!aim); cls(el_, 'aiming', !!aim); text(help, aim ? G.input.touch ? 'Tap the spot you want hit.' : 'Click the spot you want hit. Enter fires, right click puts the guns away.' : HELP); };
  const shoot = () => { if (aim?.at && !G.arty.can(aim.at.x, aim.at.z).why) { G.arty.fire(aim.at.x, aim.at.z); G.bus.emit('ui:click', {}); aim.t = 0; } };
  aimB.addEventListener('click', () => { setAim(!aim); el_.focus({ preventScroll: true }); }); fire.addEventListener('click', () => { shoot(); el_.focus({ preventScroll: true }); });
  function brief() { const q = aim?.at ? aim.can : null; show(fbox, aim); if (!aim) return; const n = G.factory.byType('howitzer') ?? [], s = n.reduce((a, e) => a + e.ammo, 0); text(fT, !q ? `${n.length} ${n.length > 1 ? 'howitzers' : 'howitzer'}, ${s} ${s === 1 ? 'shell' : 'shells'}` : q.why || `${q.m} ${q.m > 1 ? 'shells' : 'shell'} from ${q.n} ${q.n > 1 ? 'howitzers' : 'howitzer'}`); text(fS, !q ? 'Pick a spot inside the dashed circle' : q.why ? 'Pick another spot' : `First one lands ${Math.round(q.eta)} s after it leaves. ${q.seen ? 'Somebody can see it, so they land close together' : 'Nobody can see it, so they land wide'}`); cls(fbox, 'no', q?.why); show(fire, q && !q.why); text(fire, G.arty.jobs.size && q && !q.why ? 'Fire again' : 'Fire'); }
  for (const b of [close, clear, aimB]) b.type = 'button'; close.addEventListener('click', U.close); clear.addEventListener('click', () => { V.waypoint = null; });
  // The file they keep on you, next to the map it is about.
  const dName = el('b'), dSteps = el('div', 'steps', ...G.cfg.COMMAND.levels.slice(1).map(() => el('i', '', el('u')))), dNext = el('p', 'dim'), dRows = el('ul'), LEARNT = { breach: 'You build walls. Send more men with charges.', siege: 'The autoguns do the work. Send mortars and snipers.', gunline: 'The asset does the work in person. Send machine guns.' };
  const dossier = el('aside', 'dossier', el('h3', '', svg(glyph('paper')), 'Your file'), dName, dSteps, dNext, dRows); stage.append(dossier); let dossT = 0;
  function fill() {
    const M = G.command, L = G.cfg.COMMAND.levels, l = M.level, nx = L[l + 1], n = M.known.length, c = M.feeding, w = M.lessons; text(dName, M.name); [...dSteps.children].forEach((q, i) => { q.firstChild.style.width = `${i < l ? 100 : i === l ? Math.round(M.thick * 100) : 0}%`; });
    text(dNext, nx ? `Next: ${nx.name.toLowerCase()}. It never gets thinner.` : 'They have run out of folders.');
    const rows = [['ear', c ? `${c} ${c > 1 ? 'camps' : 'camp'} can hear the factory. Each sends men to every assault, and the bigger it is the more it sends.` : 'No camp can hear the factory. Only the capital sends men.'], ['eye', n ? `${n} of your outposts ${n > 1 ? 'have' : 'has'} been reported${l ? ', so somebody will come for them' : ''}.` : 'Nobody has reported an outpost of yours.'], ['truck', 'Camps grow when a convoy reaches them. Stop the truck and they do not.'], ...Object.keys(LEARNT).filter(k => w.includes(k)).map(k => ['mark', `Lesson learned: ${LEARNT[k]}`])];
    const sig = rows.join('|'); if (dRows._s === sig) return; dRows._s = sig; dRows.replaceChildren(...rows.map(([g, s]) => el('li', '', svg(glyph(g)), el('span', '', s))));
  }
  let w = 0, h = 0, dpr = 1, cx = 0, cz = 0, span = 900, wantSpan = 900, to = null, clock = 0, mx = -1, my = -1, pinch = 0; const fingers = new Map(), held = new Set();
  const measure = () => { w = stage.clientWidth; h = stage.clientHeight; dpr = Math.min(1.75, devicePixelRatio || 1); cv.width = Math.max(2, Math.round(w * dpr)); cv.height = Math.max(2, Math.round(h * dpr)); }, at = (x, y) => ({ x: cx + (x - w / 2) / w * span, z: cz + (y - h / 2) / w * span }), local = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const go = p => { to = { x: p.x, z: p.z }; }, zoom = (k, x, y) => { if (!w) measure(); if (!w || !(k > 0)) return; x ??= w / 2; y ??= h / 2; const a = at(x, y), s = clamp(span * k, 160, 6000), q = s / span; cx = a.x + (cx - a.x) * q; cz = a.z + (cz - a.z) * q; span = s; to = null; };
  addEventListener('resize', () => { w = 0; });
  cv.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.2 : 1 / 1.2, ...local(e)); }, { passive: false });
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture?.(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, far: false, b: e.button }); pinch = 0; });
  cv.addEventListener('pointermove', e => {
    [mx, my] = local(e); const f = fingers.get(e.pointerId); if (!f) return; const dx = e.clientX - f.x, dy = e.clientY - f.y; if (!f.far && Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 10 : 4)) return; f.far = true; f.x = e.clientX; f.y = e.clientY;
    if (fingers.size > 1) { const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y); a.far = b.far = true; if (pinch) zoom(pinch / Math.max(20, d)); pinch = d; } else { cx -= dx / w * span; cz -= dy / w * span; to = null; }
  });
  cv.addEventListener('pointerleave', () => { mx = -1; });
  cv.addEventListener('pointerup', e => { const f = fingers.get(e.pointerId); fingers.delete(e.pointerId); pinch = 0; if (!f || f.far) return; const p = at(...local(e)); if (aim && f.b !== 1) { if (f.b === 2) setAim(false); else { aim.at = p; aim.t = 0; } G.bus.emit('ui:click', {}); return; } if (f.b === 2) V.waypoint = null; else if (f.b === 1) { if (G.net.online) G.net.ping(G.player.pos.clone().set(p.x, ground0(p), p.z)); } else setPoint(p); G.bus.emit('ui:click', {}); });
  cv.addEventListener('pointercancel', e => fingers.delete(e.pointerId));
  const ground0 = p => { try { return N(G.world.heightAt?.(p.x, p.z)); } catch { return 0; } }, setPoint = p => { const q = V.waypoint; V.waypoint = q && Math.hypot(q.x - p.x, q.z - p.z) / span * w < 14 ? null : { x: p.x, y: ground0(p), z: p.z }; };
  addEventListener('keyup', e => held.delete(e.code));
  const DIR = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
  return {
    el: el_,
    open(arg) { w = 0; to = null; cx = G.player.pos.x; cz = G.player.pos.z; const far = Math.hypot(cx - V.home().x, cz - V.home().z); span = clamp(far * 2.6, 700, 2600); mx = -1; held.clear(); fingers.clear(); setAim(arg === 'arty'); el_.tabIndex = -1; el_.focus({ preventScroll: true }); }, // arrows pan, so no button is preselected
    close() { held.clear(); fingers.clear(); setAim(false); },
    // for a controller: the middle of the map is the pointer
    pan(x, y) { if (!x && !y) return; cx += x * span * .8; cz += y * span * .8; to = null; mx = w / 2; my = h / 2; }, zoom: k => zoom(k), point() { if (aim) { if (aim.at && Math.hypot(aim.at.x - cx, aim.at.z - cz) < span * .012) shoot(); else { aim.at = { x: cx, z: cz }; aim.t = 0; } } else setPoint({ x: cx, z: cz }); G.bus.emit('ui:click', {}); }, guns() { setAim(!aim); G.bus.emit('ui:click', {}); }, home() { go(V.home()); },
    key(e) { if (DIR[e.code]) { held.add(e.code); return true; } if (e.code === 'Equal' || e.code === 'NumpadAdd') { zoom(1 / 1.3); return true; } if (e.code === 'Minus' || e.code === 'NumpadSubtract') { zoom(1.3); return true; } if (e.code === 'KeyH') { go(V.home()); return true; } if (e.code === 'KeyG' && G.arty?.any) { setAim(!aim); return true; } if (e.code === 'Enter' && aim) { shoot(); return true; } return false; },
    update(real) {
      clock += real; if ((dossT -= real) <= 0) { dossT = .4; fill(); } if (!w) measure(); if (!w) return; for (const k of held) { cx += DIR[k][0] * span * real * .7; cz += DIR[k][1] * span * real * .7; to = null; }
      if (to) { const q = 1 - Math.exp(-real * 10); cx += (to.x - cx) * q; cz += (to.z - cz) * q; if (Math.hypot(to.x - cx, to.z - cz) < span * .001) to = null; }
      const v = { w: cv.width, h: cv.height, cx, cz, k: cv.width / span, rot: 0, u: dpr * (h < 460 ? .95 : 1.12), t: clock, big: true, aim }, f = feedOf(); show(aimB, G.arty?.any); if (aim) { if ((aim.t -= real) <= 0) { aim.t = .25; if (aim.at) aim.can = G.arty.can(aim.at.x, aim.at.z); brief(); } if (!aim.can) aim.can = { why: ' ', spread: 10 }; } else show(fbox, false); paint(c, ground, v, f.coming, f.pings, f.alarm);
      const m = mx >= 0 ? at(mx, my) : G.player.pos, seen = V.known(m.x, m.z); text(where, seen ? V.biome(m.x, m.z) || (mx < 0 ? V.here() : '') || 'Open ground' : 'Unexplored'); text(what, V.whereabouts(m.x, m.z));
      const step = v.step, px = step / span * w; scaleB.style.width = `${px.toFixed(0)}px`; text(scaleT, metres(step)); show(clear, V.waypoint); show(wpT, V.waypoint); if (V.waypoint) text(wpT, `Waypoint ${metres(Math.hypot(V.waypoint.x - G.player.pos.x, V.waypoint.z - G.player.pos.z))} away`);
    },
  };
}
export { createPainter };
