// Storage behind a small interface: Redis over REST in production, memory for tests.
const DAY = 86400;
export const KEEP = 180 * DAY; // unused connections disappear after 180 days

export function createStore(env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return redisStore(url, token);
  if (env.VERCEL) throw new Error('Connect a Redis database: KV_REST_API_URL and KV_REST_API_TOKEN are missing.');
  return memoryStore();
}

function redisStore(url, token) {
  const run = async (...commands) => {
    const r = await fetch(url.replace(/\/$/, '') + '/multi-exec', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(commands),
    });
    if (!r.ok) throw new Error('Redis answered ' + r.status);
    const results = await r.json();
    if (!Array.isArray(results)) throw new Error('Redis transaction failed');
    return results.map((x) => {
      if (x.error) throw new Error('Redis command failed');
      return x.result;
    });
  };
  return {
    async create(id) {
      await run(['SET', 'c:' + id, '1', 'EX', KEEP]);
    },
    async exists(id) {
      return (await run(['EXPIRE', 'c:' + id, KEEP]))[0] === 1;
    },
    async remove(id) {
      await run(['DEL', 'c:' + id, 'p:' + id, 'i:' + id]);
    },
    async setProgress(id, value) {
      await run(['SET', 'p:' + id, JSON.stringify(value), 'EX', KEEP]);
    },
    async getProgress(id) {
      const [v] = await run(['GET', 'p:' + id]);
      return v ? JSON.parse(v) : null;
    },
    async addItem(id, key, value) {
      await run(['HSET', 'i:' + id, key, JSON.stringify(value)], ['EXPIRE', 'i:' + id, KEEP]);
    },
    async countItems(id) {
      return (await run(['HLEN', 'i:' + id]))[0];
    },
    async items(id) {
      const [flat] = await run(['HGETALL', 'i:' + id]),
        out = [];
      for (let i = 0; i < (flat || []).length; i += 2) out.push({ id: flat[i], ...JSON.parse(flat[i + 1]) });
      return out;
    },
    async removeItems(id, keys) {
      if (keys.length) await run(['HDEL', 'i:' + id, ...keys]);
    },
    async hit(key, seconds) {
      return (await run(['INCR', 'h:' + key], ['EXPIRE', 'h:' + key, seconds, 'NX']))[0];
    },
  };
}

export function memoryStore() {
  const connections = new Map(),
    hits = new Map();
  return {
    async create(id) {
      connections.set(id, { progress: null, items: new Map() });
    },
    async exists(id) {
      return connections.has(id);
    },
    async remove(id) {
      connections.delete(id);
    },
    async setProgress(id, value) {
      connections.get(id).progress = structuredClone(value);
    },
    async getProgress(id) {
      return connections.get(id)?.progress ?? null;
    },
    async addItem(id, key, value) {
      connections.get(id).items.set(key, structuredClone(value));
    },
    async countItems(id) {
      return connections.get(id).items.size;
    },
    async items(id) {
      return [...connections.get(id).items].map(([key, v]) => ({ id: key, ...v }));
    },
    async removeItems(id, keys) {
      keys.forEach((k) => connections.get(id).items.delete(k));
    },
    async hit(key, seconds) {
      const now = Date.now(),
        h = hits.get(key);
      if (!h || h.until < now) {
        hits.set(key, { n: 1, until: now + seconds * 1000 });
        return 1;
      }
      return ++h.n;
    },
  };
}
