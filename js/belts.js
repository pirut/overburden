// Belts, splitters and tunnels. One lane; items keep a third of a cell between them, so a cell holds three.
//
// An item is {id, t, pt, f, o}. t runs 0..1 along the cell (0..len through a tunnel pair, stored on the entrance).
//   pt = t at the previous tick, for interpolation (may be negative: still in the cell it came from)
//   f  = side it entered by: 0 back, 1 left, 2 right      o = splitter branch once chosen: 0 ahead, 1 left, 2 right, -1 undecided
//   b, bf, bo = the cell it came from and its f and o there, so drawing can finish that path while pt < 0
// Items move by handing the same object from cell to cell, so nothing is copied, created or lost on the way.
import { accepts, give } from './machines.js';

export const GAP = 1 / 3, BELT_Y = .42, END = 1 - 1e-4, DEEP = .62;
const TIGHT = 1e-9, SIDES = ['back', 'left', 'right'], TURN = [0, 3, 1];
export const tailT = b => b.items.length ? b.items[b.items.length - 1].t : 9;

export function createBelts(S) {
  const { G, grid } = S, DIRS = G.cfg.DIRS, REACH = G.cfg.BUILDINGS.tunnel.reach, pool = [];
  const order = []; // every moving cell, downstream first, so queues close up without gaps
  const make = (id, t, f) => { const s = pool.pop() ?? { id: '', t: 0, pt: 0, f: 0, o: -1, b: null, bf: 0, bo: -1 }; s.id = id; s.t = s.pt = t; s.f = f; s.o = -1; s.b = null; return s; };
  const free = s => { if (pool.length < 4000) pool.push(s); };
  const drop = (a, i) => { const n = a.length - 1; for (; i < n; i++) a[i] = a[i + 1]; a.length = n; };

  // Which side of D something travelling in direction r comes in by; -1 if D won't take it from there.
  function entry(D, r) { if (!D.isBelt || (D.type === 'tunnel' && D.end === 'out')) return -1; const rel = (r - D.rot + 4) & 3; return rel === 2 ? -1 : rel === 3 ? 2 : rel; }

  // ---- merging: everything that wants into one cell takes turns -------------------------------------------
  function ready(o, D) {
    if (o.type === 'splitter') { for (let i = 0; i < o.items.length; i++) { const s = o.items[i]; if (s.o >= 0 && o.outs[s.o] === D && s.t + o.v >= 1) return true; } return false; }
    if (o.isBelt) return o.items.length > 0 && o.items[0].t + o.v >= o.len;
    return o.pend;
  }
  function mayEnter(D, fi) {
    if (D.claim >= S.tick - 1 && !D.armLast) return false; // a loader arm is waiting for a gap here
    const n = D.feeders.length; if (n < 2) return true;
    const mine = (fi - D.li - 1 + n + n) % n;
    for (let i = 0; i < n; i++) if (i !== fi && (i - D.li - 1 + n + n) % n < mine && ready(D.feeders[i], D)) return false;
    return true;
  }
  function enter(D, s, f, fi, from) { s.b = from; s.bf = s.f; s.bo = s.o; s.f = f; s.o = -1; D.items.push(s); D.li = fi; D.armLast = false; }
  // A machine pushing one item onto the start of a cell.
  function push(D, id, f, fi) { const room = tailT(D) - GAP; if (room < -TIGHT || !mayEnter(D, fi)) return false; enter(D, make(id, Math.max(0, Math.min(room, D.v)), f), f, fi, null); return true; }

  // ---- stepping -----------------------------------------------------------------------------------------
  function stepRun(b) {
    const it = b.items; if (!it.length) return;
    const len = b.len, v = b.v, D = b.next; let s = it[0], o = s.t, t = o + v, i = 1, prev;
    s.pt = o;
    if (!D) { if (t > b.stop) t = Math.max(o, b.stop); s.t = prev = t; }
    else if (D.isBelt) {
      const cap = len + tailT(D) - GAP; if (t > cap) t = Math.max(o, cap);
      if (t >= len && cap >= len - TIGHT && mayEnter(D, b.fi)) { drop(it, 0); s.t = t - len; s.pt = o - len; enter(D, s, b.nf, b.fi, b); prev = t; i = 0; }
      else { if (t >= len) t = Math.max(o, len - 1e-4); s.t = prev = t; }
    } else if (t >= len + END - 1) {
      if (accepts(S, D, s.id)) { give(S, D, s.id); drop(it, 0); free(s); prev = 9e9; i = 0; } else s.t = prev = Math.max(o, len + END - 1);
    } else s.t = prev = t;
    for (; i < it.length; i++) { s = it[i]; o = s.t; t = o + v; if (t > prev - GAP) t = Math.max(o, prev - GAP); s.pt = o; s.t = prev = t; }
  }
  // First half: one queue. At the centre each item picks the next branch that can move it on.
  function choose(b, id) { // a rule on a splitter: what it names goes out on one side, and nothing else does
    const rule = b.pick && b.outs[b.side] ? b.pick.includes(id) : null;
    for (let n = 1; n <= 3; n++) {
      const k = (b.rr + n) % 3, D = b.outs[k]; if (rule !== null && rule !== (k === b.side)) continue; if (!D || b.stuck >> k & 1 || (!D.isBelt && !accepts(S, D, id))) continue;
      let room = true; for (let i = 0; i < b.items.length; i++) if (b.items[i].o === k && b.items[i].t < .5 + GAP - 1e-6) { room = false; break; }
      if (room) return k;
    }
    return -1;
  }
  function stepSplitter(b) {
    const it = b.items, v = b.v; let stuck = 0;
    for (let i = 0; i < it.length; i++) {
      const s = it[i], o = s.t; let t = o + v; s.pt = o;
      if (s.o < 0) {
        for (let j = i - 1; j >= 0; j--) if (it[j].o < 0) { if (t > it[j].t - GAP) t = Math.max(o, it[j].t - GAP); break; }
        if (t >= .5) { const k = choose(b, s.id); if (k < 0) t = Math.max(o, .5 - 1e-4); else { s.o = k; b.rr = k; } }
        if (s.o < 0) { s.t = t; continue; }
      }
      const k = s.o, D = b.outs[k];
      for (let j = i - 1; j >= 0; j--) if (it[j].o === k) { if (t > it[j].t - GAP) t = Math.max(o, it[j].t - GAP); break; }
      if (!D) { s.o = -1; s.t = Math.min(o, .5 - 1e-4); s.pt = s.t; continue; }
      if (D.isBelt) {
        const cap = 1 + tailT(D) - GAP; if (t > cap) t = Math.max(o, cap);
        if (t >= 1 && cap >= 1 - TIGHT && mayEnter(D, b.outI[k])) { drop(it, i--); s.t = t - 1; s.pt = o - 1; enter(D, s, b.outF[k], b.outI[k], b); continue; }
        if (t >= 1) t = Math.max(o, END);
      } else if (t >= END) { if (accepts(S, D, s.id)) { give(S, D, s.id); drop(it, i--); free(s); continue; } t = Math.max(o, END); }
      if (t - o < v * .5 && t > .8) stuck |= 1 << k;
      s.t = t;
    }
    b.stuck = stuck;
  }

  // ---- loader arms -------------------------------------------------------------------------------------
  // A tunnel exit has no items of its own: they live on the entrance, past len - 1.
  const host = b => b.type === 'tunnel' && b.end === 'out' ? b.mate : b;
  const span = b => b.type === 'tunnel' && b.end === 'out' && b.mate ? b.mate.len - 1 : 0; // where this cell starts on its host's scale
  function pickUp(b, dst, pick) { // nearest to the middle that dst has a use for
    const h = host(b); if (!h) return null; const a = span(b), tun = b.type === 'tunnel', lo = a + (tun && b.end === 'out' ? .55 : .1), hi = a + (tun && b.end === 'in' ? .45 : .97); let best = -1, bd = 9;
    for (let i = 0; i < h.items.length; i++) { const s = h.items[i]; if (s.t < lo || s.t > hi) continue; const q = Math.abs(s.t - a - .5); if (q < bd && (!pick || pick.includes(s.id)) && accepts(S, dst, s.id)) { bd = q; best = i; } }
    if (best < 0) return null; const s = h.items[best], id = s.id; drop(h.items, best); free(s); return id;
  }
  function putDown(b, id) { // into any gap around the middle
    const h = host(b); if (!h) return false; const it = h.items, n = it.length, a = span(b), tun = b.type === 'tunnel', split = b.type === 'splitter';
    const lo = a + (tun && b.end === 'out' ? .6 : 0), hi = a + (tun && b.end === 'in' ? .4 : split ? .45 : .8), want = a + (tun ? (b.end === 'out' ? .75 : .25) : split ? .3 : .5); let best = -1, bd = 9;
    for (let c = -1; c < n * 2; c++) {
      const t = c < 0 ? want : it[c >> 1].t + (c & 1 ? GAP : -GAP); if (t < lo || t > hi || Math.abs(t - want) >= bd) continue;
      let ok = true; for (let i = 0; i < n; i++) if (!(split && it[i].o >= 0) && Math.abs(it[i].t - t) < GAP - 1e-6) { ok = false; break; }
      if (ok) { best = t; bd = Math.abs(t - want); }
    }
    if (best < 0) { if (h === b) b.claim = S.tick; return false; }
    const s = make(id, best, b.type === 'belt' ? SIDES.indexOf(b.from) : 0); let i = n; it.push(s);
    for (; i > 0 && it[i - 1].t < best && !(split && it[i - 1].o >= 0); i--) it[i] = it[i - 1]; it[i] = s; h.armLast = true; return true;
  }

  // ---- topology: who feeds whom -------------------------------------------------------------------------
  function tunnelMate(e) { // first tunnel ahead of an entrance that faces the same way
    const [dx, dz] = DIRS[e.rot]; for (let n = 1; n <= REACH; n++) { const q = grid.at(e.gx + dx * n, e.gz + dz * n); if (q && q !== e && q.type === 'tunnel' && q.rot === e.rot) return q.end === 'out' ? q : null; } return null;
  }
  // What a tunnel placed here would become: the exit of an unfinished entrance behind it, or a new entrance.
  function tunnelEnd(gx, gz, rot, self) {
    const [dx, dz] = DIRS[rot]; for (let n = 1; n <= REACH; n++) { const q = grid.at(gx - dx * n, gz - dz * n); if (q && q !== self && q.type === 'tunnel' && q.rot === rot) return q.end === 'in' ? { end: 'out', pair: q } : { end: 'in', pair: null }; }
    return { end: 'in', pair: null };
  }
  function relink(list) {
    order.length = 0;
    for (const b of list) { b.feeders.length = 0; b.next = null; b.fi = b.nf = 0; b.len = 1; b.stop = .85; b.outs[0] = b.outs[1] = b.outs[2] = null; if (b.type === 'tunnel') b.mate = b.pair = null; }
    for (const b of list) if (b.type === 'tunnel' && b.end === 'in') { const m = tunnelMate(b); if (m) { b.mate = m; m.mate = b; b.pair = m.id; m.pair = b.id; b.len = Math.abs(m.gx - b.gx) + Math.abs(m.gz - b.gz) + 1; b.stop = b.len - .15; } else b.stop = .42; }
    for (const b of list) {
      if (b.type === 'splitter') { for (let k = 0; k < 3; k++) { const r = (b.rot + TURN[k]) & 3, D = target(b, r, b.gx, b.gz); if (!D) continue; b.outs[k] = D; if (D.isBelt) { b.outF[k] = entry(D, r); b.outI[k] = D.feeders.push(b) - 1; } } }
      else if (b.type === 'belt' || b.mate && b.end === 'in') { const q = b.mate ?? b, D = target(b, b.rot, q.gx, q.gz); b.next = D; if (D?.isBelt) { b.nf = entry(D, b.rot); b.fi = D.feeders.push(b) - 1; } }
    }
    for (const b of list) {
      if (b.type === 'belt') { let m = 0; for (const o of b.feeders) m |= 1 << (o.type === 'splitter' ? o.outF[o.outs.indexOf(b)] : o.nf); b.from = m === 2 ? 'left' : m === 4 ? 'right' : 'back'; }
      // Whatever was underground when a tunnel lost its other end goes home rather than vanishing.
      if (b.type === 'tunnel') for (let i = b.items.length - 1; i >= 0; i--) if (b.end === 'out' || b.items[i].t > (b.mate ? b.len : .6)) { S.home(b.items[i].id, 1); free(b.items[i]); drop(b.items, i); }
      if (b.type === 'splitter') for (const s of b.items) if (s.o >= 0 && !b.outs[s.o]) { s.o = -1; s.t = s.pt = Math.min(s.t, .4999); }
    }
    // Depth-first from each cell to its outputs: a cell is listed after everything it empties into.
    for (const b of list) b.mark = 0; const stack = [];
    for (const root of list) {
      if (root.mark) continue; stack.push(root); root.mark = 1;
      while (stack.length) {
        const b = stack[stack.length - 1]; let D = null;
        if (b.type === 'splitter') { for (let k = 0; k < 3; k++) if (b.outs[k]?.isBelt && !b.outs[k].mark) { D = b.outs[k]; break; } } else if (b.next?.isBelt && !b.next.mark) D = b.next;
        if (D) { D.mark = 1; stack.push(D); } else { order.push(b); stack.pop(); }
      }
    }
  }
  // The thing one step in direction r from a cell, if it can ever take items arriving that way.
  function target(self, r, gx, gz) { const D = grid.at(gx + DIRS[r][0], gz + DIRS[r][1]); if (!D || D === self) return null; if (D.isBelt) return entry(D, r) < 0 ? null : D; return D.sink ? D : null; }

  // ---- where to draw an item ------------------------------------------------------------------------------
  // Fills out with the world position and returns rotation.y for a model authored facing +X.
  function itemPos(b, s, out) { const t = s.pt + (s.t - s.pt) * S.alpha; return t < 0 && s.b ? along(s.b, t + s.b.len, s.bf, s.bo, out) : along(b, t, s.f, s.o, out); }
  function along(b, t, f, o, out) {
    const q = DIRS[b.rot]; let u = 0, w = 0, turn = 0, y = BELT_Y; // u ahead, w to the right
    if (b.type === 'belt') {
      if (!f) u = t - .5;
      else { const k = f === 1 ? 1 : -1; if (t < 0) { w = -k * (.5 - t); turn = k * Math.PI / 2; } else { const a = t * Math.PI / 2; u = .5 - .5 * Math.cos(a); w = k * (.5 * Math.sin(a) - .5); turn = k * (Math.PI / 2 - a); } }
    } else if (t < .5) { if (!f) u = t - .5; else { const k = f === 1 ? 1 : -1; w = k * (t - .5); turn = k * Math.PI / 2; } }
    else if (b.type === 'splitter' && o > 0) { const k = o === 1 ? -1 : 1; w = k * (t - .5); turn = k * Math.PI / 2; }
    else u = t - .5;
    if (b.type === 'tunnel' && b.mate) { const L = b.len, a = ramp((t - .3) / .7), c = ramp((L - .3 - t) / .7); y = BELT_Y - DEEP * Math.min(a, c); }
    out.set(b.cx + q[0] * u - q[1] * w, y, b.cz + q[1] * u + q[0] * w);
    return -(b.rot * Math.PI / 2 + turn);
  }
  const ramp = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

  return {
    order, entry, make, free, drop, push, pickUp, putDown, relink, tunnelEnd, itemPos, target,
    step() { for (let i = 0; i < order.length; i++) { const b = order[i]; if (b.items.length) b.type === 'splitter' ? stepSplitter(b) : stepRun(b); else b.stuck = 0; } },
  };
}
