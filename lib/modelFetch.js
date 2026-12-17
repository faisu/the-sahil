// Protected model loading: the GLBs are not served as files. The browser asks for a short-lived scene session
// (app/api/scene/session), then for each part AES-encrypted (app/api/scene/part), and decrypts it here.
let sessionPromise = null;
function sceneSession() {
  if (!sessionPromise) {
    sessionPromise = fetch('/api/scene/session', { method: 'POST', credentials: 'same-origin', cache: 'no-store' })
      .then((r) => { if (!r.ok) throw new Error('Scene session refused'); return r.json(); })
      .then(async ({ token, key, ttl }) => {
        const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
        const aes = await crypto.subtle.importKey('raw', raw, 'AES-CTR', false, ['decrypt']);
        setTimeout(() => { sessionPromise = null; }, Math.max(ttl - 30000, 1000));
        return { token, aes };
      });
    sessionPromise.catch(() => { sessionPromise = null; });
  }
  return sessionPromise;
}

const modelCache = new Map();
/** Model bytes are fetched once per page and shared by every stage that asks for them. */
export function fetchModel(name, onProgress) {
  if (!modelCache.has(name)) { const p = fetchModelOnce(name, onProgress); modelCache.set(name, p); p.catch(() => modelCache.delete(name)); }
  return modelCache.get(name);
}
async function fetchModelOnce(name, onProgress) {
  const { token, aes } = await sceneSession();
  const r = await fetch(`/api/scene/part/${name}`, { headers: { 'X-Scene-Token': token }, credentials: 'same-origin', cache: 'no-store' });
  if (!r.ok || !r.body) throw new Error('Model unavailable');
  const total = Number(r.headers.get('content-length')) || 0;
  const reader = r.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); loaded += value.length;
    onProgress && onProgress({ loaded, total });
  }
  const enc = new Uint8Array(loaded);
  let o = 0; for (const c of chunks) { enc.set(c, o); o += c.length; }
  return crypto.subtle.decrypt({ name: 'AES-CTR', counter: enc.subarray(0, 16), length: 128 }, aes, enc.subarray(16));
}
