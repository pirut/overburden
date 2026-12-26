// How machines reach each other. Two interchangeable transports with the same shape:
//   peer  WebRTC data channels, introduced by the public PeerJS broker, with relay fallback for strict routers
//   bc    BroadcastChannel between tabs of one browser, used by the automated tests (?net=bc)
// Messages are strings. Long ones are split, because data channels dislike anything over ~16 KB.
const PREFIX = 'overburden-v1-', PIECE = 12000;
const PEER_JS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
// Tests may point at a broker on this machine (?broker=9000). Nothing else is accepted.
const local = +new URLSearchParams(location.search).get('broker'), OPTIONS = local ? { debug: 0, host: '127.0.0.1', port: local, path: '/', config: { iceServers: [] } } : { debug: 0 };
let loading;
const loadPeer = () => loading ??= new Promise((ok, no) => { if (window.Peer) return ok(); const s = document.createElement('script'); s.src = PEER_JS; s.onload = ok; s.onerror = () => { loading = null; no(new Error('Could not load the connection library.')); }; document.head.append(s); });

function framer(onText) { // reassembles split messages
  const parts = new Map();
  return raw => { if (typeof raw !== 'string') return; if (raw[0] !== '#') return onText(raw); const m = /^#(\d+):(\d+):(\d+):/.exec(raw); if (!m || +m[3] > 400) return; const [head, id, i, n] = m, p = parts.get(id) ?? parts.set(id, []).get(id); p[+i] = raw.slice(head.length); if (p.filter(x => x !== undefined).length === +n) { parts.delete(id); onText(p.join('')); } if (parts.size > 40) parts.clear(); };
}
let mid = 0;
const split = (text, send) => { if (text.length <= PIECE) return send(text); const n = Math.ceil(text.length / PIECE), id = ++mid; for (let i = 0; i < n; i++) send(`#${id}:${i}:${n}:${text.slice(i * PIECE, (i + 1) * PIECE)}`); };

// cb: open(peerKey), close(peerKey), message(peerKey, text), fail(message)
export function peerTransport() {
  let peer = null, onCall = null; const links = new Map(); // key → {fast, sure}
  const steady = () => { peer.on('call', c => onCall ? onCall(c) : c.close()); peer.on('disconnected', () => { const p = peer; if (p && !p.destroyed) setTimeout(() => { try { if (p === peer) p.reconnect(); } catch { /* the match keeps running on existing links */ } }, 1500); }); };
  const wire = (conn, key, cb) => {
    const L = links.get(key) ?? links.set(key, {}).get(key), kind = conn.label === 'fast' ? 'fast' : 'sure', feed = framer(t => cb.message(key, t));
    conn.on('open', () => { L[kind] = conn; if (L.fast && L.sure && !L.up) { L.up = true; cb.open(key); } });
    conn.on('data', feed); const end = () => { if (links.get(key) === L) { links.delete(key); try { L.fast?.close(); L.sure?.close(); } catch { /* already closed */ } if (L.up) cb.close(key); } };
    conn.on('close', end); conn.on('error', end);
    conn.peerConnection?.addEventListener?.('connectionstatechange', () => { if (['failed', 'closed'].includes(conn.peerConnection?.connectionState)) end(); });
  };
  const words = e => ({ 'peer-unavailable': 'No match with that code is running.', 'unavailable-id': 'taken', network: 'Could not reach the matchmaking server. Check your connection.', 'browser-incompatible': 'This browser cannot make direct connections.' })[e.type] ?? 'The connection failed.';
  return {
    async host(code, cb) {
      await loadPeer(); return new Promise((ok, no) => {
        peer = new window.Peer(PREFIX + code, OPTIONS); let open = false; const late = setTimeout(() => no(new Error('The matchmaking server did not answer.')), 15000);
        peer.on('open', () => { open = true; clearTimeout(late); ok(); }); peer.on('connection', c => wire(c, c.peer, cb));
        steady();
        peer.on('error', e => { if (!open) { clearTimeout(late); no(new Error(words(e))); } });
      });
    },
    async join(code, cb) {
      await loadPeer(); return new Promise((ok, no) => {
        peer = new window.Peer(OPTIONS); steady(); const late = setTimeout(() => no(new Error('The host did not answer. Check the code, or try another network.')), 20000);
        peer.on('error', e => { clearTimeout(late); no(new Error(words(e))); });
        peer.on('open', () => { const key = PREFIX + code, w = { ...cb, open: k => { clearTimeout(late); ok(); cb.open(k); } }; wire(peer.connect(key, { label: 'sure', reliable: true, serialization: 'raw' }), key, w); wire(peer.connect(key, { label: 'fast', reliable: false, serialization: 'raw' }), key, w); });
      });
    },
    send(key, text, sure) { const L = links.get(key), c = L && (sure || text.length > PIECE ? L.sure : L.fast); if (!c?.open) return; if (!sure && c.dataChannel?.bufferedAmount > 200000) return; split(text, t => { try { c.send(t); } catch { /* link is closing */ } }); },
    // Sound between any two players. on(fn): who answers. call(key, stream, options) → PeerJS media connection
    voice: { on(fn) { onCall = fn; }, call(key, stream, o) { try { return peer?.open ? peer.call(key, stream, o) ?? null : null; } catch { return null; } } },
    close() { links.clear(); onCall = null; try { peer?.destroy(); } catch { /* gone */ } peer = null; },
  };
}

export function tabTransport() {
  let ch = null; const me = Math.random().toString(36).slice(2), seen = new Set(), feeds = new Map(); let host = false;
  const listen = (code, cb) => { ch = new BroadcastChannel('overburden-' + code); ch.onmessage = ({ data: m }) => { if (m.to !== me && !(host && m.to === 'host')) return; if (m.bye) { if (seen.delete(m.from)) cb.close(m.from); return; } if (m.hi) { if (!seen.has(m.from)) { seen.add(m.from); if (host) ch.postMessage({ from: me, to: m.from, hi: 1 }); cb.open(host ? m.from : 'host'); } return; } const k = host ? m.from : 'host'; (feeds.get(k) ?? feeds.set(k, framer(t => cb.message(k, t))).get(k))(m.text); }; };
  return {
    async host(code, cb) { host = true; listen(code, cb); },
    join(code, cb) { return new Promise((ok, no) => { listen(code, { ...cb, open: k => { ok(); cb.open(k); } }); ch.postMessage({ from: me, to: 'host', hi: 1 }); setTimeout(() => no(new Error('No match with that code is running.')), 4000); }); },
    send(key, text) { split(text, t => ch?.postMessage({ from: me, to: key, text: t })); },
    close() { ch?.postMessage({ from: me, to: 'host', bye: 1 }); ch?.close(); ch = null; },
  };
}
