// Keeps a complete copy of the game on the device, so it starts fast and still starts with no connection.
// tools/build.mjs fills in BUILD on every deployment. Without it (a plain local copy) nothing is cached.
const BUILD = null;
const CDN = 'https://cdn.jsdelivr.net/npm/', OUTSIDE = ['three@0.170.0/build/three.module.js', 'three@0.170.0/examples/jsm/postprocessing/Pass.js', 'three@0.170.0/examples/jsm/postprocessing/SMAAPass.js', 'three@0.170.0/examples/jsm/shaders/SMAAShader.js', 'peerjs@1.5.4/dist/peerjs.min.js'].map(p => CDN + p);
const PRE = 'overburden-', NAME = PRE + (BUILD?.v ?? 'none'), FONTS = 'overfonts-1', LIST = new URL('__files', registration.scope).href, HOME = registration.scope, here = p => new URL(p, registration.scope).href;
const digest = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');

// A new version downloads only what changed. It is all or nothing: any file that fails or does not match stops it, and the old version stays.
async function fill() {
  const next = await caches.open(NAME), old = []; if (await next.match(LIST)) return; // the list goes in last, so this copy is complete
  for (const k of await caches.keys()) if (k.startsWith(PRE) && k !== NAME) { const c = await caches.open(k), l = await (await c.match(LIST))?.json().catch(() => null); if (l) old.push([c, l]); }
  const todo = Object.entries(BUILD.files), one = async ([path, sum]) => {
    const url = path === 'index.html' ? HOME : here(path); for (const [c, l] of old) if (l[path] === sum) { const r = await c.match(url); if (r) return next.put(url, r); }
    const r = await fetch(url, { cache: 'no-cache', credentials: 'same-origin' }); if (!r.ok || r.redirected) throw new Error(`${path}: ${r.status}`); const b = await r.clone().arrayBuffer(); if (await digest(b) !== sum) throw new Error(`${path} is from another version`); return next.put(url, r);
  };
  const lane = async () => { while (todo.length) await one(todo.shift()); }; await Promise.all(Array.from({ length: 6 }, lane));
  await Promise.all(OUTSIDE.map(async u => { for (const [c] of old) { const r = await c.match(u); if (r) return next.put(u, r); } const r = await fetch(u, { mode: 'cors', credentials: 'omit' }); if (!r.ok) throw new Error(u); return next.put(u, r); }));
  await next.put(LIST, new Response(JSON.stringify(BUILD.files), { headers: { 'content-type': 'application/json' } }));
}
addEventListener('install', e => { if (!BUILD) return void skipWaiting(); e.waitUntil(fill().catch(async err => { if (!await (await caches.open(NAME)).match(LIST)) await caches.delete(NAME); throw err; })); });
addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith(PRE) && k !== NAME) await caches.delete(k); await clients.claim(); })()));
addEventListener('message', e => { if (e.data === 'go') skipWaiting(); else if (e.data === 'version') e.ports[0]?.postMessage(BUILD?.v ?? null); });

addEventListener('fetch', e => {
  const q = e.request; if (!BUILD || q.method !== 'GET') return; const u = new URL(q.url);
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) { e.respondWith((async () => { const c = await caches.open(FONTS), had = await c.match(q.url); if (had) return had; const r = await fetch(q); if (r.ok || r.type === 'opaque') c.put(q.url, r.clone()); return r; })()); return; }
  let key = null; if (OUTSIDE.includes(u.href)) key = u.href; else if (u.origin === location.origin && u.href.startsWith(HOME)) { const p = decodeURIComponent(u.pathname.slice(new URL(HOME).pathname.length)); if (p === '' || p === 'index.html') key = HOME; else if (BUILD.files[p]) key = here(p); }
  if (key) e.respondWith((async () => (await (await caches.open(NAME)).match(key)) ?? fetch(q))());
});
