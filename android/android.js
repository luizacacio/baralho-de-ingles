// Connects the page to the Android side (MainActivity.java). Loads after local.js.
(() => {
  const N = self.NativeApp,
    on = {};
  let state = 'idle',
    settle,
    id = 0,
    talks = {},
    why = null;
  const local = self.claude.local,
    base = self.claude.use;
  local.app = true;
  local.rec = N.canRecord() && {
    take() {
      const b64 = N.takeRecording();
      return b64 ? { mime: 'audio/wav', b64 } : null;
    },
  };
  local.awake = (on) => N.keepAwake(on);
  local.voices = { list: () => JSON.parse(N.voices()), set: (id, pitch) => N.setVoice(id, pitch) };
  const move = (s) => {
    state = s;
    on.state?.({ state: s });
  };

  self.nativeEvent = (json) => {
    const e = JSON.parse(json);
    if (e.type === 'listening') {
      settle?.ok();
      settle = null;
      move('listening');
    }
    if (e.type === 'finishing') move('finishing');
    if (e.type === 'partial') on.partial?.({ text: e.text });
    if (e.type === 'final') on.final?.({ text: ' ' + e.text.trim() });
    if (e.type === 'voices') self.onVoices?.();
    if (e.type === 'denied') {
      settle?.no({ code: 'not_granted' });
      settle = null;
    }
    if (e.type === 'failed') why = e.code;
    if (e.type === 'norecording') {
      local.rec = false;
      self.onNoRecording?.();
    }
    if (e.type === 'idle') {
      local.how = e.how || '';
      local.voicedMs = e.voicedMs ?? -1;
      move('idle');
      if (why !== null) {
        const c = why;
        why = null;
        setTimeout(() => self.onListenFail?.(c), 80);
      }
    }
    if (e.type === 'word' && e.id === id) on.word?.(e);
    if (e.type === 'spoken') {
      const t = talks[e.id];
      delete talks[e.id];
      e.ok ? t?.ok() : t?.no({ code: 'unavailable' });
    }
  };

  const dictation = {
    onPartial: (f) => (on.partial = f),
    onFinal: (f) => (on.final = f),
    onState: (f) => (on.state = f),
    start: (o = {}) =>
      new Promise((ok, no) => {
        settle = { ok, no };
        N.listen(!!o.record);
      }),
    stop: async () => {
      if (state === 'listening') N.stopListening();
    },
  };
  const tts = {
    speak: (what, o = {}) =>
      new Promise((ok, no) => {
        for (const k in talks) {
          talks[k].ok();
          delete talks[k];
        }
        const lines = typeof what === 'string' ? [what] : what.map((l) => l.text);
        talks[++id] = { ok, no };
        N.speak(id, JSON.stringify(lines.map((l) => l.slice(0, 3900))), o.rate || what[0]?.rate || 1);
      }),
    onWord(f) {
      on.word = f;
      return () => {
        if (on.word === f) on.word = null;
      };
    },
    stop() {
      N.stopSpeaking();
    },
  };
  const extra = { tts, dictation: N.canListen() ? dictation : null };
  self.claude.use = async (n) => (n in extra ? extra[n] : base(n));
})();
