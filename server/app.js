// One request handler with two sides:
//   /api/...      the app sends a summary of the learner's progress and collects what the teacher made
//   /mcp/<token>  Claude, ChatGPT or another MCP client reads that summary and creates cards and texts
//
// There are no accounts. A connection is a random 256-bit token that the app creates, and the
// server only stores its hash. Whoever has the address can use it, so it works like a password.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';

const MAX_BODY = 120_000,
  MAX_WAITING = 60,
  PER_MINUTE = 60,
  NEW_PER_HOUR = 20;
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const CORS = {
  'access-control-allow-origin': '*', // no cookies: every call carries its own token
  'access-control-allow-methods': 'GET, POST, PUT, DELETE',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-max-age': '86400',
};

const hash = (s) => createHash('sha256').update(s).digest('hex');
const reply = (status, body) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      'cache-control': 'no-store',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
  });
class Refused extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const text = (max) => z.string().trim().max(max);
const count = z.number().int().min(0).max(1e6);
const Progress = z.object({
  level: z.enum(LEVELS).nullable(),
  goal: text(200),
  cards: z.object({ total: count, seen: count, mastered: count, due: count }),
  streakDays: count,
  mistakes: z.array(z.object({ expected: text(300), heard: text(400), score: count })).max(20),
  hardCards: z.array(text(300)).max(20),
  reading: z.array(z.object({ title: text(120), score: count, missedWords: z.array(text(60)).max(30) })).max(5),
  decks: z.array(z.object({ name: text(60), cards: count })).max(60),
  sentences: z.array(text(300)).max(150),
});

const Card = z.object({
  en: text(300).min(1).describe('Natural English sentence, up to about 16 words'),
  pt: text(300).min(1).describe('Natural Brazilian Portuguese translation'),
  note: text(300).optional().describe('Short tip in Portuguese about the hard word, sound or grammar point'),
});

async function body(request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) throw new Refused(413, 'Too much data');
  try {
    return JSON.parse(raw);
  } catch {
    throw new Refused(400, 'Invalid JSON');
  }
}

export function createApp(store) {
  async function open(token) {
    const id = /^[\w-]{43}$/.test(token || '') && hash(token);
    if (!id || !(await store.exists(id))) throw new Refused(404, 'Connection not found');
    if ((await store.hit(`${id}:${Math.floor(Date.now() / 60000)}`, 120)) > PER_MINUTE)
      throw new Refused(429, 'Too many requests');
    return id;
  }

  async function api(request, path) {
    if (path === '/api/connections' && request.method === 'POST') {
      const ip = (request.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
      if ((await store.hit('new:' + hash(ip), 3600)) > NEW_PER_HOUR) throw new Refused(429, 'Too many requests');
      const token = randomBytes(32).toString('base64url');
      await store.create(hash(token));
      return reply(201, { token });
    }
    const id = await open((request.headers.get('authorization') || '').replace(/^Bearer /, ''));
    switch (request.method + ' ' + path) {
      case 'DELETE /api/connections':
        await store.remove(id);
        return reply(204);
      case 'PUT /api/progress': {
        const p = Progress.safeParse(await body(request));
        if (!p.success) throw new Refused(400, 'Invalid progress');
        await store.setProgress(id, { ...p.data, updatedAt: new Date().toISOString() });
        return reply(204);
      }
      case 'GET /api/inbox':
        return reply(200, { items: await store.items(id) });
      case 'POST /api/inbox/ack': {
        const ids = z
          .array(z.uuid())
          .max(200)
          .safeParse((await body(request))?.ids);
        if (!ids.success) throw new Refused(400, 'Invalid ids');
        await store.removeItems(id, ids.data);
        return reply(204);
      }
    }
    throw new Refused(404, 'Not found');
  }

  async function mcp(request, token) {
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } });
    const id = await open(token),
      parsedBody = await body(request);
    const server = teacher(store, id);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    try {
      return await transport.handleRequest(request, { parsedBody });
    } finally {
      await server.close();
    }
  }

  return async function app(request) {
    const path = new URL(request.url).pathname.replace(/\/+$/, '');
    if (request.method === 'OPTIONS') return reply(204);
    try {
      const token = path.match(/^\/mcp\/([^/]+)$/)?.[1];
      if (token) return await mcp(request, token);
      if (path.startsWith('/api/')) return await api(request, path);
      if (path === '') return reply(200, { name: 'baralho-mcp', status: 'ok' });
      throw new Refused(404, 'Not found');
    } catch (e) {
      if (e instanceof Refused) return reply(e.status, { error: e.message });
      console.error(e.message); // never the request: its address holds the token
      return reply(500, { error: 'Something went wrong' });
    }
  };
}

function teacher(store, id) {
  const server = new McpServer(
    { name: 'baralho-de-ingles', title: 'Baralho de inglês', version: '1.0.0' },
    {
      instructions:
        'You teach English to a Brazilian who studies with the Baralho de inglês app. Call get_progress first. ' +
        "Base new cards on the mistakes and on what comes up in the conversation, at the learner's level. " +
        'Explain in Portuguese unless they ask for English. What the app heard comes from speech recognition, so some mistakes may be recognition errors. ' +
        'Cards and texts reach the app the next time it is open.',
    },
  );
  const say = (value) => ({
    content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
  });
  const fail = (message) => ({ ...say(message), isError: true });
  const full = async () => (await store.countItems(id)) >= MAX_WAITING;
  const FULL = 'The app has not collected the last deliveries yet. Ask the learner to open it.';

  server.registerTool(
    'get_progress',
    {
      title: 'See progress and mistakes',
      description:
        'Level, goal, recent speaking and reading mistakes, hard cards, decks and the sentences already studied.',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () =>
      say((await store.getProgress(id)) || 'The app has not sent any progress yet. Ask the learner to open it.'),
  );

  server.registerTool(
    'add_cards',
    {
      title: 'Add cards',
      description:
        'Adds flashcards to a deck. A deck with a new name is created. Sentences the learner already has are skipped.',
      inputSchema: {
        deck: text(60).min(1).describe('Deck name in Portuguese, such as "Reforço da conversa"'),
        cards: z.array(Card).min(1).max(20),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ deck, cards }) => {
      if (await full()) return fail(FULL);
      const plain = (s) =>
        s
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .trim();
      const known = new Set(((await store.getProgress(id))?.sentences || []).map(plain));
      const fresh = cards.filter((c) => !known.has(plain(c.en)) && known.add(plain(c.en)));
      if (!fresh.length) return say('The learner already has all of these cards. Nothing was added.');
      await store.addItem(id, randomUUID(), { type: 'cards', deck, cards: fresh });
      return say(
        `${fresh.length} of ${cards.length} cards added to "${deck}". They reach the app the next time it is open.`,
      );
    },
  );

  server.registerTool(
    'add_text',
    {
      title: 'Add a reading text',
      description:
        "Adds an original reading text at the learner's level. About 60 words for A1, 90 for A2, 140 for B1, 200 for B2, 260 or more for C1 and C2.",
      inputSchema: {
        title: text(120).min(1),
        level: z.enum(LEVELS),
        body: text(9000).min(1).describe('The text in English, with paragraphs separated by a blank line'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ title, level, body }) => {
      if (await full()) return fail(FULL);
      await store.addItem(id, randomUUID(), { type: 'text', title, level, body });
      return say(`"${title}" added. It reaches the app the next time it is open.`);
    },
  );
  return server;
}
