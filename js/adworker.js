// Paints billboards off the main thread. In: {n, id, px, env, seed}. Out: {n, bmp}, or {n} when it could not.
import { find, paint, fonts } from './adart.js';
self.onmessage = async ({ data: q }) => { try { await fonts(); const v = paint(find(q.id), q.px, q.env, q.seed), bmp = v.transferToImageBitmap(); self.postMessage({ n: q.n, bmp }, [bmp]); } catch (e) { self.postMessage({ n: q.n, why: String(e?.message ?? e) }); } };
self.postMessage({ up: 1 });
