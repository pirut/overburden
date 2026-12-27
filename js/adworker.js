// Paints billboards off the main thread. In: {n, id, tall, px, env, seed}. Out: {n, bmp}, or {n} when it could not.
import { WIDE, TALL, paint, fonts } from './adart.js';
self.onmessage = async ({ data: q }) => { try { await fonts(); const v = paint((q.tall ? TALL : WIDE).find(a => a.id === q.id), q.px, q.env, q.seed), bmp = v.transferToImageBitmap(); self.postMessage({ n: q.n, bmp }, [bmp]); } catch (e) { self.postMessage({ n: q.n, why: String(e?.message ?? e) }); } };
self.postMessage({ up: 1 });
