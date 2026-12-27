// The books. What was made and used in the last hour, how much of everything the machines would eat at full speed, and what is
// holding the rest up. Everybody keeps his own, host or not.
//   G.ledger.series(item, minutes, points)   {made: [], used: []} in items a minute, oldest first     .power(minutes, points)  {made, used} in kW
//   G.ledger.rows()     [{item, made, used, need, why, bad}] in the order of the item list            .minutes  how far back it goes
//   G.ledger.culprit()  {item, n, say, at} the one thing most machines are waiting for, or null
//   G.ledger.where(item)  the building to look at for that item, or null
const HIST = 720, EVERY = 5, WATCH = 2, KEEP = .86; // points kept, seconds apart; how often the machines are looked at; how slowly an opinion of them changes
export function createLedger(G) {
  const { ITEMS, RECIPES, BUILDINGS } = G.cfg, F = () => G.factory, low = k => ITEMS[k].name.toLowerCase(), out0 = {}; for (const [id, r] of Object.entries(RECIPES)) out0[id] = Object.keys(r.out)[0];
  let made = {}, used = {}, kwM = new Float32Array(HIST), kwU = new Float32Array(HIST), at = 0, n = 0, t = 0, w = 0, seen = new Map();
  const line = (o, k) => o[k] ??= new Float32Array(HIST), speedOf = e => (G.mods.craftSpeed ?? 1) * (e.type === 'hall' ? G.mods.hallSpeed ?? 1 : e.type === 'refinery' ? G.mods.refineSpeed ?? 1 : 1);
  function sample() { const R = F().rates ?? {}; for (const k in R) { if (!made[k] && !R[k].made && !R[k].used) continue; line(made, k)[at] = R[k].made; line(used, k)[at] = R[k].used; } for (const k in made) if (!R[k]) made[k][at] = used[k][at] = 0; const P = F().power ?? {}; kwM[at] = P.supply ?? 0; kwU[at] = P.demand ?? 0; at = (at + 1) % HIST; n = Math.min(HIST, n + 1); }
  // Every machine that turns one thing into another, by what it makes: how many there are and how they have been doing lately.
  function watch() {
    const now = new Map(); for (const e of F().entities.values()) {
      const dig = e.type === 'drill' || e.type === 'pump', r = dig ? null : e.recipe && RECIPES[e.recipe]; if (!dig && !(e.def.makes || e.type === 'furnace')) continue; const k = dig ? e.ore : r && out0[e.recipe]; if (!k) continue; let q = now.get(k); if (!q) now.set(k, q = { n: 0, run: 0, dark: 0, dim: 0, full: 0, wait: {}, cap: 0, in: {}, first: null, stuck: null }); q.n++; q.first ??= e;
      const v = dig ? 0 : speedOf(e) * 60 / r.time; if (r) { q.cap += r.out[k] * v; for (const i in r.in) q.in[i] = (q.in[i] ?? 0) + r.in[i] * v; } else q.cap += (e.type === 'pump' ? BUILDINGS.pump.rate * (G.mods.pumpRate ?? 1) : BUILDINGS.drill.rate) * 60 * (G.mods.drillRate ?? 1);
      if (e.def.power > 0 && !(e.sat > .02)) q.dark++; else if (dig ? e.outN >= 2 : !e.cur && e.outN >= 5) q.full++; else if (r && !e.cur) { for (const i in r.in) if ((e.inv[i] ?? 0) < r.in[i]) { q.wait[i] = (q.wait[i] ?? 0) + 1; if (!q.stuck) q.stuck = e; } } else { q.run++; if (e.def.power > 0 && e.sat < .9) q.dim++; }
    }
    for (const [k, q] of now) { const o = seen.get(k); if (!o || o.n !== q.n) continue; for (const f of ['run', 'dark', 'dim', 'full']) q[f] = o[f] * KEEP + q[f] * (1 - KEEP); for (const i of new Set([...Object.keys(o.wait), ...Object.keys(q.wait)])) { const v = (o.wait[i] ?? 0) * KEEP + (q.wait[i] ?? 0) * (1 - KEEP); if (v > .05) q.wait[i] = v; else delete q.wait[i]; } } seen = now;
  }
  const worst = q => { let k = null, m = 0; for (const i in q.wait) if (q.wait[i] > m) { m = q.wait[i]; k = i; } return [k, m]; }, rate = (k, f) => F().rates?.[k]?.[f] ?? 0, many = (v, s) => `${v} ${s}${v === 1 ? '' : 's'}`;
  const needs = () => { const N = {}; for (const q of seen.values()) for (const i in q.in) N[i] = (N[i] ?? 0) + q.in[i]; return N; };
  function why(k, need) {
    const q = seen.get(k), raw = !Object.values(RECIPES).some(r => r.out[k]); if (!q) return raw ? 'No drill stands on any' : 'Nothing makes it yet'; const [i, m] = worst(q), at0 = v => Math.round(v), all = q.n;
    if (q.dark > all * .3) return all === 1 ? 'What makes it has no power' : `${at0(q.dark)} of the ${all} that make it have no power`;
    if (i && m > all * .25) return all === 1 ? `What makes it is waiting for ${low(i)}` : `${Math.max(1, at0(m))} of the ${all} that make it are waiting for ${low(i)}`;
    if (q.dim > all * .4) return 'Power is short, so everything runs slowly'; if (q.full > all * .4) return raw ? 'The drills are full: it is not getting away from them' : 'The machines that make it are full: it is not getting away from them';
    const one = q.cap / all, more = Math.ceil((need - Math.min(q.cap, rate(k, 'made') || q.cap)) / Math.max(one, .01)); return need > q.cap ? `Everything that makes it runs flat out. ${more} more would cover it` : '';
  }
  const L = {
    get minutes() { return n * EVERY / 60; }, rows() { const N = needs(), out = []; for (const k in ITEMS) { const m = rate(k, 'made'), u = rate(k, 'used'), d = N[k] ?? 0; if (m < .5 && u < .5 && !d) continue; const bad = d > .5 && m < d * .93 && !(m > u * 1.02 && m >= d * .8); out.push({ item: k, made: m, used: u, need: d, bad, why: bad ? why(k, d) : '' }); } return out; },
    // Follow the queue upstream: machines wait for A, whatever makes A waits for B, and B is what is really missing.
    culprit() {
      const W = {}; for (const q of seen.values()) for (const i in q.wait) W[i] = (W[i] ?? 0) + q.wait[i]; let k = Object.keys(W).sort((a, b) => W[b] - W[a])[0]; if (!k || W[k] < .6) return null; const been = new Set(); let hit = W[k];
      for (;;) { been.add(k); const q = seen.get(k); if (!q) break; const [i, m] = worst(q); if (!i || m < q.n * .45 || been.has(i)) break; k = i; hit = Math.max(hit, W[k] ?? 0); }
      const d = needs()[k] ?? 0, m = rate(k, 'made'), stuck = Math.max(1, Math.round(hit)), r = why(k, d); return { item: k, n: stuck, say: `${ITEMS[k].name} ${/s$/.test(ITEMS[k].name) ? 'are' : 'is'} holding things up`, more: `${many(stuck, 'machine')} ${stuck === 1 ? 'waits' : 'wait'} for it. Flat out they would use ${Math.round(d)} a minute, and you make ${Math.round(m)}.${r ? ` ${r}.` : ''}`, at: L.where(k) };
    },
    where(k) { const q = seen.get(k); if (q) return q.stuck ?? q.first; for (const o of seen.values()) if (o.wait[k] && o.stuck) return o.stuck; for (const e of F().entities.values()) if (e.recipe && RECIPES[e.recipe]?.in[k]) return e; return null; },
    series(k, min, pts) { return { made: cut(made[k], min, pts), used: cut(used[k], min, pts) }; }, power: (min, pts) => ({ made: cut(kwM, min, pts), used: cut(kwU, min, pts) }), tracked: () => Object.keys(made), refresh() { if (!seen.size) watch(); if (!n) sample(); },
    reset() { made = {}; used = {}; kwM.fill(0); kwU.fill(0); at = n = t = w = 0; seen = new Map(); },
    update(dt) { if (!(dt > 0) || G.state.mode !== 'play') return; if ((t += dt) >= EVERY) { t -= EVERY; sample(); } if ((w -= dt) <= 0) { w = WATCH; watch(); } },
  };
  // The newest `min` minutes as `pts` averages. What lies before the start of the run stays empty (null).
  function cut(a, min, pts) { const want = Math.min(HIST, Math.round(min * 60 / EVERY)), out = []; for (let i = 0; i < pts; i++) { const a0 = Math.floor(i * want / pts), a1 = Math.max(a0 + 1, Math.floor((i + 1) * want / pts)); let s = 0, c = 0; for (let j = a0; j < a1; j++) { const back = want - j; if (back > n || !a) continue; s += a[(at - back + HIST * 2) % HIST]; c++; } out.push(c ? s / c : null); } return out; }
  return L;
}
