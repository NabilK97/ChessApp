// Web Worker that runs the Maia-2 network with onnxruntime-web (WASM, single thread),
// so inference never blocks the board UI.
import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

export type MaiaRequest =
  | { type: 'load'; url: string }
  | { type: 'infer'; id: number; board: Float32Array; eloSelf: number; eloOppo: number };

export type MaiaResponse =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready' }
  | { type: 'error'; message: string; id?: number }
  | { type: 'result'; id: number; logits: Float32Array; value: number };

ort.env.wasm.wasmPaths = { wasm: wasmUrl };
ort.env.wasm.numThreads = 1; // GitHub Pages can't send the headers needed for threads

let session: ort.InferenceSession | undefined;
const post = (m: MaiaResponse, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

const CACHE = 'maia-models-v1';

/** Download the model once, then keep it in the Cache API so later visits load instantly. */
async function fetchModel(url: string): Promise<Uint8Array> {
  let cache: Cache | undefined;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(url);
    if (hit) return new Uint8Array(await hit.arrayBuffer());
  } catch {
    cache = undefined; // Cache API unavailable (private mode, file://…)
  }
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Model download failed (${res.status})`);
  // Content-Length is the compressed size when the host gzips, so progress is approximate.
  const total = +(res.headers.get('content-length') ?? 0) || 42_510_872;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    post({ type: 'progress', loaded, total: Math.max(total, loaded) });
  }
  const bytes = new Uint8Array(loaded);
  let o = 0;
  for (const c of chunks) {
    bytes.set(c, o);
    o += c.length;
  }
  try {
    await cache?.put(url, new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } }));
  } catch {
    // quota exceeded: fine, the browser's HTTP cache still helps
  }
  return bytes;
}

self.onmessage = async (e: MessageEvent<MaiaRequest>) => {
  const msg = e.data;
  if (msg.type === 'load') {
    try {
      const bytes = await fetchModel(msg.url);
      session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      post({ type: 'ready' });
    } catch (err) {
      post({ type: 'error', message: String((err as Error)?.message ?? err) });
    }
    return;
  }
  if (msg.type === 'infer') {
    try {
      if (!session) throw new Error('Maia model not loaded');
      const out = await session.run({
        boards: new ort.Tensor('float32', msg.board, [1, 18, 8, 8]),
        elos_self: new ort.Tensor('int64', BigInt64Array.from([BigInt(msg.eloSelf)]), [1]),
        elos_oppo: new ort.Tensor('int64', BigInt64Array.from([BigInt(msg.eloOppo)]), [1]),
      });
      const logits = new Float32Array(out.logits_maia.data as Float32Array);
      const value = (out.logits_value.data as Float32Array)[0];
      post({ type: 'result', id: msg.id, logits, value }, [logits.buffer]);
    } catch (err) {
      post({ type: 'error', id: msg.id, message: String((err as Error)?.message ?? err) });
    }
  }
};
