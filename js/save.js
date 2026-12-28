// Saved runs. A long run is too big and too precious for one slot, so they live in the browser's database: the newest save, a few
// older ones a while apart, and the last save of every run you have left behind. The newest is also kept in memory, so has(), info()
// and read() answer at once, and a copy goes into localStorage when the page closes, because the database may not finish in time.
//
//   init()             read what is there (await once at boot)        write()   save now          clear()   forget this run
//   list()             [{k, t, run, wave, orders, time, seed, diff, size}] newest first           get(k)    promise of the data
//   keep()             put the newest aside before another run starts                             remove(k)
//   file(k)            download it                                    open(text)  a downloaded save → data, or null
const KEY = 'overburden.save.v2', DB = 'overburden', EVERY = 120, APART = 12 * 60e3, OLDER = 5, RUNS = 8;
export function createSave(G) {
  let db = null, L = [], last = null, run = '', idle = 0, busy = false;
  const ask = q => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }), store = mode => db.transaction('runs', mode).objectStore('runs');
  const meta = (d, text, k) => ({ k, t: Date.now(), run: d.run ?? '', wave: d.state?.wave ?? 0, score: d.state?.score ?? 0, kills: d.state?.kills ?? 0, time: d.state?.time ?? 0, diff: d.state?.diff ?? 'regular', orders: d.orders?.n ?? 0, won: d.finale?.won ?? 0, seed: d.seed, size: text.length });
  const put = (m, text) => { L = L.filter(q => q.k !== m.k); L.push(m); L.sort((a, b) => b.t - a.t); if (db) try { store('readwrite').put({ ...m, data: text }); } catch (e) { console.warn('[save]', e); } }, drop = k => { L = L.filter(q => q.k !== k); if (db) try { store('readwrite').delete(k); } catch { /* it stays */ } };
  const S = {
    async init() {
      try { db = await Promise.race([new Promise((ok, no) => { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore('runs', { keyPath: 'k' }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); q.onblocked = () => no(new Error('blocked')); }), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 3000))]); const all = await ask(store('readonly').getAll()); L = all.map(({ data, ...m }) => m).sort((a, b) => b.t - a.t); const n = all.find(q => q.k === 'now'); if (n) last = n.data; } catch { db = null; /* private window: this visit only */ }
      try { const s = localStorage.getItem(KEY); if (s) { const d = JSON.parse(s), now = L.find(q => q.k === 'now'); if (!now || (d.at ?? 0) > now.t) { last = s; const m = meta(d, s, 'now'); if (d.at) m.t = d.at; put(m, s); } } } catch { /* nothing usable */ }
      try { navigator.storage?.persist?.(); } catch { /* best effort */ }
    },
    // Where the player of this save has built anything, for whoever needs a place that is still empty
    busy: d => d ? [...(d.factory?.ents ?? []).map(e => [e.gx ?? e.x, e.gz ?? e.z]), ...(d.rails?.n ?? []).map(n => [n[1], n[3]]), ...(d.world?.cuts ?? []).map(c => [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2]), ...(d.towns?.free ?? []).map(t => [t.x, t.z])].filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1])) : [],
    has: () => !!last, info() { const m = L.find(q => q.k === 'now'); return last && m ? m : null; }, read() { try { return JSON.parse(last); } catch { return null; } },
    pack: () => ({ v: 1, at: Date.now(), run: run ||= Math.random().toString(36).slice(2, 10), seed: G.seed, world: G.world.serialize?.(), state: { wave: G.state.wave, kills: G.state.kills, score: G.state.score, rank: G.state.rank, myKills: G.state.myKills, weakKills: G.state.weakKills, time: G.state.time, pressure: G.state.pressure, camps: G.state.camps, diff: G.state.diff }, factory: G.factory.serialize(), packs: G.packs.serialize(), waves: G.waves.serialize?.(), orders: G.orders.serialize(), freight: G.freight.serialize(), arty: G.arty.serialize(), drones: G.drones.serialize(), night: G.night.serialize(), rails: G.rails.serialize(), research: G.research.serialize(), streaks: G.streaks.serialize(), arms: G.arms.serialize(), weapons: { owned: G.weapons.owned, mag: G.weapons.mag, reserve: G.weapons.reserve, cur: G.weapons.cur }, objectives: G.objectives?.serialize?.(), camps: G.enemies.campState?.(), story: G.story?.serialize?.(), towns: G.towns?.serialize?.(), finale: G.finale?.serialize?.(), palace: G.palace?.serialize?.(), lost: G.rebuild?.serialize?.(), plans: G.plans?.serialize?.(), vehicles: G.vehicles?.serialize?.(), command: G.command?.serialize?.() }),
    write() {
      if (!G.auth || (G.state.mode !== 'play' && G.state.mode !== 'paused') || !(G.factory.core?.hp > 0)) return false; let d, text; try { d = S.pack(); text = JSON.stringify(d); } catch (e) { console.error('[save]', e); return false; }
      const was = L.find(q => q.k === 'now'), older = L.filter(q => q.k.startsWith('old') && q.run === d.run); if (was && last && was.run === d.run && was.t < Date.now() - 1000 && (!older.length || was.t - older[0].t > APART)) { put({ ...was, k: `old-${was.t}` }, last); older.unshift(was); for (const q of older.slice(OLDER)) drop(q.k); }
      last = text; put(meta(d, text, 'now'), text); idle = 0; if (!db) S.spare(); return true;
    },
    spare() { try { localStorage.setItem(KEY, last); } catch { try { localStorage.removeItem(KEY); } catch { /* no storage at all */ } } },
    keep() { const m = L.find(q => q.k === 'now'); if (m && last && m.run) { put({ ...m, k: `run-${m.run}` }, last); for (const q of L.filter(q => q.k.startsWith('old') && q.run === m.run)) drop(q.k); for (const q of L.filter(q => q.k.startsWith('run-')).slice(RUNS)) drop(q.k); } },
    begin(data) { if (!data) { S.keep(); run = Math.random().toString(36).slice(2, 10); } else { const m = L.find(q => q.k === 'now'); if (m && m.run !== (data.run ?? '')) S.keep(); run = data.run || Math.random().toString(36).slice(2, 10); } idle = 0; },
    clear() { const id = L.find(q => q.k === 'now')?.run; for (const q of [...L]) if (q.k === 'now' || q.run === id) drop(q.k); last = null; try { localStorage.removeItem(KEY); } catch { /* nothing to clear */ } },
    list: () => L.filter(q => q.k !== 'now' || last), async get(k) { try { if (k === 'now') return S.read(); return JSON.parse((await ask(store('readonly').get(k))).data); } catch { return null; } }, remove(k) { if (k === 'now') { last = null; try { localStorage.removeItem(KEY); } catch { /* fine */ } } drop(k); },
    async file(k) { const d = await S.get(k); if (!d) return false; const m = L.find(q => q.k === k), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d)], { type: 'application/json' })); a.download = `overburden-assault-${(m?.wave ?? 0) + 1}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return true; },
    open(text) { try { const d = JSON.parse(text); return d?.factory && d?.state && d?.weapons && d?.seed !== undefined ? d : null; } catch { return null; } },
  };
  G.bus.on('wave:clear', () => S.write());
  // Every couple of minutes while it is quiet. Half an assault is no place to come back to.
  setInterval(() => { if (G.state?.mode !== 'play' || G.state.phase !== 'build' || !G.auth || busy) return; if ((idle += 10) >= EVERY) { busy = true; const go = () => { busy = false; if (G.state.mode === 'play' && G.state.phase === 'build') S.write(); }; self.requestIdleCallback ? requestIdleCallback(go, { timeout: 4000 }) : go(); } }, 10000);
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.input.touch && G.state.phase === 'build' && (G.state.mode === 'play' || G.state.mode === 'paused')) { S.write(); if (last) S.spare(); } }); // a phone may never say goodbye
  addEventListener('pagehide', () => { if (G.state.phase === 'build') S.write(); if (last && L.some(q => q.k === 'now')) S.spare(); });
  return S;
}
