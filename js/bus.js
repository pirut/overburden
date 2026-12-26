// Tiny synchronous event bus. A listener that throws never breaks the others.
export function createBus() {
  const map = new Map();
  return {
    on(name, fn) { (map.get(name) ?? map.set(name, []).get(name)).push(fn); return () => { const l = map.get(name), i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); }; },
    emit(name, data = {}) { const l = map.get(name); if (l) for (let i = 0; i < l.length; i++) try { l[i](data); } catch (e) { console.error(`[bus] ${name}`, e); } },
  };
}
