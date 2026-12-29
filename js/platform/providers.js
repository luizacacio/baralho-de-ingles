// AI providers. Everything runs in the browser: each key stays in localStorage
// and goes only to the provider that issued it. The model list comes from the
// provider itself, so it never goes out of date.
(() => {
  const NOT_CHAT =
    /embed|whisper|tts|audio|realtime|transcri|image|imagen|veo|lyria|moderation|guard|instruct|search|live|robotics|computer-use|orpheus|dall|sora|ocr|codex/i;
  const bearer = (key) => ({ authorization: 'Bearer ' + key });
  const newest = (a, b) => (b.created || 0) - (a.created || 0);
  const byVersion = (a, b) => b.id.localeCompare(a.id, 'en', { numeric: true });

  const openAiChat = (base, extra) => ({
    // extra: for OpenAI, asks it not to keep the conversation in the account's logs
    request: (key, model, messages) => [base + '/chat/completions', bearer(key), { model, messages, ...extra }],
    read: (j) => j.choices?.[0]?.message?.content || '',
  });
  const openAiList = (base, keep = () => true) => ({
    list: (key) => [base + '/models', bearer(key)],
    parse: (j) =>
      (j.data || [])
        .filter((m) => !NOT_CHAT.test(m.id) && keep(m))
        .sort(newest)
        .map((m) => ({ id: m.id, name: m.name || m.id })),
  });

  const P = {
    anthropic: {
      name: 'Anthropic (Claude)',
      keys: 'https://platform.claude.com/settings/keys',
      prefer: /sonnet/,
      head: (key) => ({
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      }),
      list(key) {
        return ['https://api.anthropic.com/v1/models?limit=100', this.head(key)];
      },
      parse: (j) => j.data.map((m) => ({ id: m.id, name: m.display_name || m.id })),
      request(key, model, messages) {
        return ['https://api.anthropic.com/v1/messages', this.head(key), { model, max_tokens: 8000, messages }];
      },
      read: (j) =>
        j.content
          .filter((b) => b.type === 'text')
          .map((b) => b.text)
          .join(''),
    },
    openai: {
      name: 'OpenAI (ChatGPT)',
      keys: 'https://platform.openai.com/api-keys',
      prefer: /mini/,
      ...openAiChat('https://api.openai.com/v1', { store: false }),
      ...openAiList('https://api.openai.com/v1', (m) => /^(gpt|chatgpt|o\d)/.test(m.id)),
    },
    gemini: {
      name: 'Google (Gemini)',
      keys: 'https://aistudio.google.com/apikey',
      prefer: /flash(?!.*lite)/,
      list: (key) => [
        'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',
        { 'x-goog-api-key': key },
      ],
      parse: (j) =>
        (j.models || [])
          .filter((m) => m.supportedGenerationMethods?.includes('generateContent') && !NOT_CHAT.test(m.name))
          .map((m) => ({ id: m.name.replace('models/', ''), name: m.displayName || m.name }))
          .sort(byVersion),
      request: (key, model, messages) => [
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        { 'x-goog-api-key': key },
        {
          contents: messages.map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          })),
        },
      ],
      read: (j) =>
        (j.candidates?.[0]?.content?.parts || [])
          .filter((p) => !p.thought)
          .map((p) => p.text || '')
          .join(''),
    },
    openrouter: {
      name: 'OpenRouter (vários modelos)',
      keys: 'https://openrouter.ai/settings/keys',
      prefer: /^anthropic\/.*sonnet/,
      ...openAiChat('https://openrouter.ai/api/v1'),
      list: (key) => ['https://openrouter.ai/api/v1/models', bearer(key)],
      check: (key) => ['https://openrouter.ai/api/v1/key', bearer(key)], // its model list is public, so it does not test the key
      parse: (j) =>
        j.data
          .filter((m) => m.architecture?.output_modalities?.includes('text') && !NOT_CHAT.test(m.id))
          .sort(newest)
          .map((m) => ({
            id: m.id,
            name:
              (m.name || m.id) +
              (+m.pricing?.prompt === 0 && +m.pricing?.completion === 0 && !/free/i.test(m.name) ? ' (grátis)' : ''),
            group: m.id.split('/')[0],
          })),
    },
    groq: {
      name: 'Groq',
      keys: 'https://console.groq.com/keys',
      prefer: /gpt-oss|llama/,
      ...openAiChat('https://api.groq.com/openai/v1'),
      ...openAiList('https://api.groq.com/openai/v1'),
    },
    mistral: {
      name: 'Mistral',
      keys: 'https://console.mistral.ai/api-keys',
      prefer: /medium-latest/,
      ...openAiChat('https://api.mistral.ai/v1'),
      ...openAiList('https://api.mistral.ai/v1', (m) => m.capabilities?.completion_chat !== false),
    },
    deepseek: {
      name: 'DeepSeek',
      keys: 'https://platform.deepseek.com/api_keys',
      prefer: /./,
      ...openAiChat('https://api.deepseek.com'),
      ...openAiList('https://api.deepseek.com'),
    },
  };

  let saved = {};
  try {
    saved = JSON.parse(localStorage.ai || '{}');
  } catch {
    /* starts clean */
  }
  saved.keys ??= {};
  saved.models ??= {};
  const store = () => {
    localStorage.ai = JSON.stringify(saved);
  };
  if (localStorage.anthropicKey) {
    // from the first version
    saved.keys.anthropic ??= localStorage.anthropicKey;
    if (localStorage.anthropicModel) saved.models.anthropic ??= localStorage.anthropicModel;
    delete localStorage.anthropicKey;
    delete localStorage.anthropicModel;
    store();
  }
  if (!P[saved.provider]) saved.provider = Object.keys(P).find((p) => saved.keys[p]) || 'anthropic';

  async function call([url, headers, body]) {
    let r, text;
    try {
      r = await fetch(
        url,
        body
          ? { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }
          : { headers },
      );
      text = await r.text();
    } catch {
      throw { code: 'unavailable' };
    }
    if (r.ok)
      try {
        return JSON.parse(text);
      } catch {
        throw { code: 'upstream_error' };
      }
    const s = r.status;
    throw {
      code:
        s === 402 || /insufficient_quota|credit balance|insufficient balance/i.test(text)
          ? 'no_credit'
          : s === 401 || s === 403 || /api key not valid/i.test(text)
            ? 'bad_key'
            : s === 429
              ? 'rate_limited'
              : s === 404
                ? 'bad_model'
                : 'upstream_error',
    };
  }

  const b64url = (bytes) =>
    btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

  const ai = (self.aiProviders = {
    all: Object.entries(P).map(([id, p]) => ({ id, name: p.name, keys: p.keys })),
    get provider() {
      return saved.provider;
    },
    use(id) {
      saved.provider = id;
      store();
    },
    key: (id) => saved.keys[id],
    hasKey: (id = saved.provider) => !!saved.keys[id],
    model: (id = saved.provider) => saved.models[id] || '',
    setModel(m) {
      saved.models[saved.provider] = m;
      store();
    },
    forget() {
      delete localStorage['liveModels.' + saved.provider];
      delete saved.keys[saved.provider];
      delete saved.models[saved.provider];
      store();
    },

    /** Checks the key by asking for the models, then saves it. */
    async connectKey(key, id = saved.provider) {
      const list = await ai.models(id, key);
      saved.keys[id] = key;
      saved.provider = id;
      if (!list.some((m) => m.id === saved.models[id]))
        saved.models[id] = (list.find((m) => P[id].prefer.test(m.id)) || list[0])?.id || '';
      store();
      return list;
    },
    async models(id = saved.provider, key = saved.keys[id]) {
      if (!key) throw { code: 'no_key' };
      if (P[id].check) await call(P[id].check(key));
      return P[id].parse(await call(P[id].list(key)));
    },
    async ask(messages) {
      const id = saved.provider,
        key = saved.keys[id];
      if (!key) throw { code: 'no_key' };
      if (!saved.models[id]) await ai.connectKey(key, id);
      const text = P[id].read(await call(P[id].request(key, saved.models[id], messages)));
      if (!text) throw { code: 'upstream_error' };
      return text;
    },

    // One-click sign-in with OpenRouter (OAuth with PKCE, no server needed).
    canSignIn:
      (location.protocol === 'https:' && !self.NativeApp) || /^(localhost|127\.0\.0\.1)$/.test(location.hostname),
    async signIn() {
      const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
      const hash = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
      sessionStorage.orVerifier = verifier;
      location.href =
        'https://openrouter.ai/auth?' +
        new URLSearchParams({
          callback_url: location.origin + location.pathname,
          code_challenge: hash,
          code_challenge_method: 'S256',
        });
    },
  });

  // Coming back from OpenRouter: trade the code for a key, and take it out of the address.
  const back = new URLSearchParams(location.search),
    verifier = sessionStorage.orVerifier;
  if (back.has('code') && verifier) {
    delete sessionStorage.orVerifier;
    history.replaceState(null, '', location.pathname + '#ajustes');
    ai.returning = call([
      'https://openrouter.ai/api/v1/auth/keys',
      {},
      { code: back.get('code'), code_verifier: verifier, code_challenge_method: 'S256' },
    ]).then((j) => ai.connectKey(j.key, 'openrouter'));
    ai.returning.catch(() => {});
  }
})();
