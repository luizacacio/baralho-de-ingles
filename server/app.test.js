import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from './app.js';
import { createStore, memoryStore } from './store.js';

const progress = {
  level: 'A2',
  goal: 'entrevistas',
  cards: { total: 2, seen: 1, mastered: 0, due: 1 },
  streakDays: 3,
  mistakes: [{ expected: "I'm a fast learner.", heard: "I'm fast learning", score: 60 }],
  hardCards: [],
  reading: [],
  decks: [{ name: 'Entrevista', cards: 2 }],
  sentences: ["I'm a fast learner."],
};
const base = 'https://x.test';
const calls = (app, token) => (method, path, body) =>
  app(
    new Request(base + path, {
      method,
      headers: token ? { authorization: 'Bearer ' + token } : {},
      body: body && JSON.stringify(body),
    }),
  );
async function connect(store = memoryStore()) {
  const app = createApp(store),
    { token } = await (await calls(app)('POST', '/api/connections')).json();
  return { app, token, call: calls(app, token) };
}
async function client(app, token) {
  const http = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const r = await app(
      new Request('http://localhost' + req.url, {
        method: req.method,
        headers: req.headers,
        body: chunks.length ? Buffer.concat(chunks) : undefined,
      }),
    );
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((ok) => http.listen(0, ok));
  const c = new Client({ name: 'test', version: '1' });
  await c.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${http.address().port}/mcp/${token}`)));
  return {
    c,
    close: async () => {
      await c.close();
      http.close();
    },
  };
}

test('a teacher reads mistakes and sends cards and a text to the app', async () => {
  const { app, token, call } = await connect();
  assert.equal((await call('PUT', '/api/progress', progress)).status, 204);
  const { c, close } = await client(app, token);
  assert.deepEqual(
    (await c.listTools()).tools.map((t) => t.name),
    ['get_progress', 'add_cards', 'add_text'],
  );
  const seen = JSON.parse((await c.callTool({ name: 'get_progress' })).content[0].text);
  assert.equal(seen.mistakes[0].heard, "I'm fast learning");
  const added = await c.callTool({
    name: 'add_cards',
    arguments: {
      deck: 'Reforço',
      cards: [
        { en: "I'm a fast learner!", pt: 'x' },
        { en: 'She learns fast.', pt: 'Ela aprende rápido.' },
      ],
    },
  });
  assert.match(added.content[0].text, /^1 of 2/);
  await c.callTool({ name: 'add_text', arguments: { title: 'Hi', level: 'A1', body: 'Hello.' } });
  const { items } = await (await call('GET', '/api/inbox')).json();
  assert.deepEqual(
    items.map((i) => i.type),
    ['cards', 'text'],
  );
  assert.equal((await call('POST', '/api/inbox/ack', { ids: [items[0].id] })).status, 204);
  assert.equal((await (await call('GET', '/api/inbox')).json()).items.length, 1);
  await close();
});

test('invalid arguments are refused and store nothing', async () => {
  const { app, token, call } = await connect(),
    { c, close } = await client(app, token);
  const r = await c
    .callTool({ name: 'add_text', arguments: { title: 'Hi', level: 'Z9', body: 'x' } })
    .catch((e) => ({ isError: true, e }));
  assert.ok(r.isError);
  assert.equal((await (await call('GET', '/api/inbox')).json()).items.length, 0);
  assert.equal((await call('PUT', '/api/progress', { level: 'A1' })).status, 400);
  assert.equal((await call('PUT', '/api/progress', { ...progress, goal: 'x'.repeat(200_000) })).status, 413);
  await close();
});

test('connections are separate, and a removed one stops working', async () => {
  const store = memoryStore(),
    a = await connect(store),
    b = await connect(store);
  await a.call('PUT', '/api/progress', progress);
  const { c, close } = await client(b.app, b.token);
  assert.match((await c.callTool({ name: 'get_progress' })).content[0].text, /not sent any progress/);
  await close();
  assert.equal((await a.call('DELETE', '/api/connections')).status, 204);
  assert.equal((await a.call('GET', '/api/inbox')).status, 404);
  assert.equal((await a.app(new Request(`${base}/mcp/${a.token}`, { method: 'POST', body: '{}' }))).status, 404);
  assert.equal((await calls(a.app, 'wrong')('GET', '/api/inbox')).status, 404);
});

test('limits calls per connection and new connections per address', async () => {
  const { app, call } = await connect();
  let last;
  for (let i = 0; i < 130; i++) last = await call('GET', '/api/inbox');
  assert.equal(last.status, 429);
  for (let i = 0; i < 25; i++) last = await calls(app)('POST', '/api/connections');
  assert.equal(last.status, 429);
});

test('the Redis store speaks the REST protocol', async (t) => {
  const kv = new Map(),
    sent = [];
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    assert.equal(url, 'https://redis.test/multi-exec');
    assert.equal(o.headers.authorization, 'Bearer k');
    return Response.json(
      JSON.parse(o.body).map(([cmd, key, ...a]) => {
        sent.push(cmd);
        let result = 'OK';
        if (cmd === 'SET') kv.set(key, a[0]);
        if (cmd === 'GET') result = kv.get(key) ?? null;
        if (cmd === 'EXPIRE') result = +kv.has(key);
        if (cmd === 'INCR') kv.set(key, (result = (kv.get(key) || 0) + 1));
        if (cmd === 'HSET') {
          const h = kv.get(key) || new Map();
          h.set(a[0], a[1]);
          kv.set(key, h);
          result = 1;
        }
        if (cmd === 'HLEN') result = kv.get(key)?.size || 0;
        if (cmd === 'HGETALL') result = [...(kv.get(key) || [])].flat();
        if (cmd === 'HDEL') a.forEach((k) => kv.get(key)?.delete(k));
        if (cmd === 'DEL') [key, ...a].forEach((k) => kv.delete(k));
        return { result };
      }),
    );
  });
  const s = createStore({ KV_REST_API_URL: 'https://redis.test/', KV_REST_API_TOKEN: 'k' });
  assert.equal(await s.exists('a'), false);
  await s.create('a');
  assert.equal(await s.exists('a'), true);
  await s.setProgress('a', progress);
  assert.deepEqual(await s.getProgress('a'), progress);
  await s.addItem('a', 'i1', { type: 'text' });
  assert.deepEqual(await s.items('a'), [{ id: 'i1', type: 'text' }]);
  await s.removeItems('a', ['i1']);
  assert.equal(await s.countItems('a'), 0);
  assert.equal(await s.hit('x', 60), 1);
  assert.equal(await s.hit('x', 60), 2);
  await s.remove('a');
  assert.equal(await s.exists('a'), false);
});
