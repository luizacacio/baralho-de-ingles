// Runs the app outside claude.ai. It offers the same interface the page expects there:
// db -> IndexedDB, dictation -> Web Speech API, sample -> the AI provider the user chose (providers.js).
(() => {
  const opened = new Promise((ok, no) => {
    const r = indexedDB.open('baralho-ingles', 1);
    let fresh = false;
    r.onupgradeneeded = () => {
      r.result.createObjectStore('docs');
      fresh = true;
    };
    r.onsuccess = async () => {
      // First visit only: put the starter content in place.
      if (fresh)
        try {
          const seed = await (await fetch('seed.json')).json(),
            t = r.result.transaction('docs', 'readwrite');
          for (const [path, v] of Object.entries(seed)) t.objectStore('docs').put(v, path);
          await new Promise((done, bad) => {
            t.oncomplete = done;
            t.onerror = t.onabort = bad;
          });
        } catch {
          /* starts empty */
        }
      ok(r.result);
    };
    r.onerror = () => no(r.error);
  });
  const run = async (mode, f) => {
    const d = await opened;
    return new Promise((ok, no) => {
      const t = d.transaction('docs', mode),
        q = f(t.objectStore('docs'));
      t.oncomplete = () => ok(q.result);
      t.onerror = t.onabort = () =>
        no({ code: t.error?.name === 'QuotaExceededError' ? 'quota_exceeded' : 'unavailable' });
    });
  };

  const subs = {};
  const parent = (p) => p.slice(0, p.lastIndexOf('/'));
  const snap = (id, v) => ({ id, exists: v !== undefined, data: () => v, metadata: { fromCache: false } });
  async function list(c) {
    const range = IDBKeyRange.bound(c + '/', c + '/\uffff');
    const [keys, vals] = await Promise.all([
      run('readonly', (s) => s.getAllKeys(range)),
      run('readonly', (s) => s.getAll(range)),
    ]);
    const docs = keys
      .map((k, i) => [k, vals[i]])
      .filter(([k]) => parent(k) === c)
      .map(([k, v]) => snap(k.slice(c.length + 1), v));
    return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } };
  }
  const fire = async (p) => {
    const c = parent(p);
    if (subs[c]) {
      const s = await list(c);
      subs[c].forEach((f) => f(s));
    }
  };
  const doc = (path) => ({
    get: async () => snap(path.split('/').pop(), await run('readonly', (s) => s.get(path))),
    set: async (v) => {
      await run('readwrite', (s) => s.put(v, path));
      fire(path);
    },
    update: async (v) => {
      const old = await run('readonly', (s) => s.get(path));
      if (!old) throw { code: 'invalid_argument' };
      await run('readwrite', (s) => s.put({ ...old, ...v }, path));
      fire(path);
    },
    delete: async () => {
      await run('readwrite', (s) => s.delete(path));
      fire(path);
    },
  });
  const db = {
    doc,
    collection: (c) => ({
      add: (v) => doc(c + '/' + crypto.randomUUID()).set(v),
      onSnapshot: (next, error) => {
        (subs[c] ??= new Set()).add(next);
        list(c).then(next, error);
        return () => subs[c].delete(next);
      },
    }),
  };

  const ai = self.aiProviders;
  const local = { ai, hasKey: () => ai.hasKey() };
  async function sample(input, opts = {}) {
    const text = await ai.ask(typeof input === 'string' ? [{ role: 'user', content: input }] : input);
    opts.onText?.({ text, delta: text });
    return { text, truncated: false };
  }
  sample.json = async (input, opts) => {
    const { text } = await sample(input, opts),
      m = text.match(/[[{][\s\S]*[\]}]/);
    try {
      return JSON.parse(m[0]);
    } catch {
      throw { code: 'invalid_json' };
    }
  };

  const SR = self.SpeechRecognition || self.webkitSpeechRecognition;
  function dictation() {
    let rec, partial, final, state;
    return {
      onPartial: (f) => (partial = f),
      onFinal: (f) => (final = f),
      onState: (f) => (state = f),
      stop: async () => rec?.stop(),
      start: () =>
        new Promise((ok, no) => {
          let on = false,
            err;
          rec = new SR();
          Object.assign(rec, { lang: 'en-US', continuous: true, interimResults: true });
          rec.onstart = () => {
            on = true;
            state({ state: 'listening' });
            ok();
          };
          rec.onresult = (e) => {
            let live = '';
            for (let i = e.resultIndex; i < e.results.length; i++) {
              const t = e.results[i][0].transcript;
              if (e.results[i].isFinal) final({ text: ' ' + t.trim() });
              else live += t;
            }
            partial({ text: live });
          };
          rec.onerror = (e) => {
            err = e.error;
          };
          rec.onend = () => {
            if (!on) no({ code: err === 'not-allowed' ? 'not_granted' : 'unavailable' });
            state({ state: 'idle' });
          };
          rec.start();
        }),
    };
  }
  const parts = { db, sample, user: { id: async () => 'local' }, dictation: SR ? dictation() : null };
  self.claude = { local, use: async (n) => parts[n] ?? null };
})();
