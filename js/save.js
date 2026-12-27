// One autosave slot in this browser, written at the start of every build phase.
const KEY = 'overburden.save.v2';
export function createSave(G) {
  const S = {
    has() { try { return !!localStorage.getItem(KEY); } catch { return false; } },
    info() { try { const d = JSON.parse(localStorage.getItem(KEY)); return d && { won: d.finale?.won ?? 0, wave: d.state.wave, score: d.state.score, kills: d.state.kills }; } catch { return null; } },
    pack: () => ({ v: 1, seed: G.seed, world: G.world.serialize?.(), state: { wave: G.state.wave, kills: G.state.kills, score: G.state.score, rank: G.state.rank, myKills: G.state.myKills, weakKills: G.state.weakKills, time: G.state.time, pressure: G.state.pressure, camps: G.state.camps, diff: G.state.diff }, factory: G.factory.serialize(), waves: G.waves.serialize?.(), research: G.research.serialize(), streaks: G.streaks.serialize(), weapons: { owned: G.weapons.owned, mag: G.weapons.mag, reserve: G.weapons.reserve, cur: G.weapons.cur }, objectives: G.objectives?.serialize?.(), camps: G.enemies.campState?.(), story: G.story?.serialize?.(), finale: G.finale?.serialize?.(), lost: G.rebuild?.serialize?.(), plans: G.plans?.serialize?.(), vehicles: G.vehicles?.serialize?.(), command: G.command?.serialize?.() }),
    write() { if (!G.auth || (G.state.mode !== 'play' && G.state.mode !== 'paused') || !(G.factory.core?.hp > 0)) return; try { localStorage.setItem(KEY, JSON.stringify(S.pack())); } catch { /* private mode or full: play on */ } },
    read() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
    clear() { try { localStorage.removeItem(KEY); } catch { /* nothing to clear */ } },
  };
  G.bus.on('wave:clear', () => S.write());
  addEventListener('pagehide', () => { if (G.state.phase === 'build') S.write(); });
  return S;
}
