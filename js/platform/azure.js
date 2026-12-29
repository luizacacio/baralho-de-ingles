// Pronunciation assessment with Azure AI Speech, using the learner's own key.
// It offers the same interface as the other speech recognizers (see dictation in local.js), plus a
// score for each word and sound. The key stays in localStorage and goes only to Microsoft.
(() => {
  const SDK = self.NativeApp
    ? 'speech-sdk.js'
    : 'https://cdn.jsdelivr.net/npm/microsoft-cognitiveservices-speech-sdk@1.53.0/distrib/browser/microsoft.cognitiveservices.speech.sdk.bundle-min.js';
  const RATE = 16000,
    MAX_SECONDS = 600;
  const local = self.claude.local,
    baseUse = self.claude.use;

  let cfg = {};
  try {
    cfg = JSON.parse(localStorage.azure || '{}');
  } catch {
    /* not set up */
  }
  const store = () => {
    localStorage.azure = JSON.stringify(cfg);
  };
  const month = () => new Date().toISOString().slice(0, 7);

  let sdk;
  const loadSdk = () =>
    (sdk ??= new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = SDK;
      s.onload = () => ok(self.SpeechSDK);
      s.onerror = () => {
        sdk = null;
        s.remove();
        no({ code: 'unavailable' });
      };
      document.head.append(s);
    }));

  /** Checks a key without spending any quota. */
  async function check(key, region) {
    if (!/^[a-z0-9]{3,30}$/.test(region)) throw { code: 'azure_region' };
    let r;
    try {
      r = await fetch(`https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
        method: 'POST',
        headers: { 'Ocp-Apim-Subscription-Key': key },
      });
    } catch {
      throw { code: navigator.onLine ? 'azure_region' : 'unavailable' };
    }
    if (!r.ok)
      throw {
        code: r.status === 401 || r.status === 403 ? 'azure_key' : r.status === 429 ? 'azure_quota' : 'unavailable',
      };
  }

  // --- microphone: 16-bit mono at 16 kHz, in pieces of 100 ms
  const WORKLET = (ms) => `registerProcessor('mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Int16Array(${(RATE * ms) / 1000}); this.n = 0; }
  process([[ch]]) {
    if (ch) for (const v of ch) {
      this.b[this.n++] = Math.max(-1, Math.min(1, v)) * 32767;
      if (this.n === this.b.length) { this.port.postMessage(this.b.slice()); this.n = 0; }
    }
    return true;
  }
});`;
  async function openMic(onPiece, { echo = false, ms = 100 } = {}) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, autoGainControl: true, noiseSuppression: echo, echoCancellation: echo },
    });
    const ctx = new AudioContext({ sampleRate: RATE });
    const close = () => {
      stream.getTracks().forEach((t) => t.stop());
      ctx.close().catch(() => {});
    };
    try {
      const url = URL.createObjectURL(new Blob([WORKLET(ms)], { type: 'text/javascript' }));
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const node = new AudioWorkletNode(ctx, 'mic');
      node.port.onmessage = (e) => onPiece(e.data);
      ctx.createMediaStreamSource(stream).connect(node);
      await ctx.resume();
    } catch (e) {
      close();
      throw e;
    }
    return close;
  }

  local.openMic = openMic;

  /** 16-bit sound to a mu-law WAV, half the size. */
  function wav(pieces) {
    const n = pieces.reduce((s, p) => s + p.length, 0),
      pad = n & 1,
      out = new Uint8Array(58 + n + pad),
      v = new DataView(out.buffer);
    const text = (at, s) => {
      for (let i = 0; i < 4; i++) out[at + i] = s.charCodeAt(i);
    };
    text(0, 'RIFF');
    v.setUint32(4, 50 + n + pad, true);
    text(8, 'WAVE');
    text(12, 'fmt ');
    v.setUint32(16, 18, true);
    v.setUint16(20, 7, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, RATE, true);
    v.setUint32(28, RATE, true);
    v.setUint16(32, 1, true);
    v.setUint16(34, 8, true);
    text(38, 'fact');
    v.setUint32(42, 4, true);
    v.setUint32(46, n, true);
    text(50, 'data');
    v.setUint32(54, n, true);
    let at = 58;
    for (const p of pieces)
      for (const s of p) {
        const sign = s < 0 ? 0x80 : 0,
          x = Math.min(Math.abs(s), 32635) + 132;
        let e = 7;
        for (let mask = 0x4000; e > 0 && !(x & mask); mask >>= 1) e--;
        out[at++] = ~(sign | (e << 4) | ((x >> (e + 3)) & 15));
      }
    let bin = '';
    for (let i = 0; i < out.length; i += 32768) bin += String.fromCharCode(...out.subarray(i, i + 32768));
    return { mime: 'audio/wav', b64: btoa(bin) };
  }

  // --- recognizer
  const on = {};
  let state = 'idle',
    run = null,
    pieces = [];
  const move = (s) => {
    state = s;
    on.state?.({ state: s });
  };

  function heardWords(json) {
    const best = JSON.parse(json).NBest?.[0];
    return {
      fluency: best?.PronunciationAssessment?.FluencyScore ?? null,
      words: (best?.Words || [])
        .filter((w) => w.PronunciationAssessment?.ErrorType !== 'Omission')
        .map((w) => ({
          w: w.Word,
          acc: Math.round(w.PronunciationAssessment?.AccuracyScore ?? 100),
          sounds: (w.Phonemes || []).map((p) => ({
            p: p.Phoneme,
            acc: Math.round(p.PronunciationAssessment?.AccuracyScore ?? 100),
            as: p.PronunciationAssessment?.NBestPhonemes?.[0]?.Phoneme || p.Phoneme,
          })),
        })),
    };
  }

  const dictation = {
    start({ reference = '' } = {}) {
      const me = (run = { queue: [] });
      azure.words = [];
      azure.fluency = null;
      pieces = [];
      return (async () => {
        // The microphone opens first, so nothing said while Azure connects is lost.
        try {
          me.close = await openMic((p) => {
            if (run !== me || me.ended) return;
            pieces.push(p);
            if (me.push) me.push.write(p.buffer);
            else me.queue.push(p);
            if (pieces.length > MAX_SECONDS * 10) dictation.stop();
          });
        } catch (e) {
          run = null;
          throw { code: e?.name === 'NotAllowedError' ? 'not_granted' : 'unavailable' };
        }
        if (me.ended) {
          me.close();
          run = null;
          throw { code: 'stopped' };
        }
        move('listening');
        connect(me, reference).catch((e) => fail(me, e.code || 'unavailable'));
      })();
    },
    async stop() {
      const me = run;
      if (!me || me.ended) return;
      me.ended = true;
      me.close?.();
      if (state !== 'listening') return;
      move('finishing');
      me.late = setTimeout(() => done(me), 8000);
      if (me.rec) finishInput(me);
    },
    onPartial: (f) => (on.partial = f),
    onFinal: (f) => (on.final = f),
    onState: (f) => (on.state = f),
  };

  function assessment(K, reference, rec) {
    const a = new K.PronunciationAssessmentConfig(
      reference,
      K.PronunciationAssessmentGradingSystem.HundredMark,
      K.PronunciationAssessmentGranularity.Phoneme,
      false,
    );
    a.phonemeAlphabet = 'IPA';
    a.nbestPhonemeCount = 3; // says which sound was heard instead
    a.applyTo(rec);
  }
  /** Scores a recording that already exists, such as one turn of a call. One at a time: the free plan allows no more. */
  let line = Promise.resolve();
  const assess = (sound) =>
    (line = line
      .catch(() => {})
      .then(
        () =>
          new Promise(async (ok, no) => {
            try {
              const K = await loadSdk(),
                speech = K.SpeechConfig.fromSubscription(cfg.key, cfg.region),
                out = { words: [], fluency: null };
              speech.speechRecognitionLanguage = 'en-US';
              const push = K.AudioInputStream.createPushStream(K.AudioStreamFormat.getWaveFormatPCM(RATE, 16, 1));
              const rec = new K.SpeechRecognizer(speech, K.AudioConfig.fromStreamInput(push));
              const end = () => {
                clearTimeout(late);
                try {
                  rec.close();
                } catch {
                  /* closed */
                }
                out.words.length ? ok(out) : no({ code: 'unavailable' });
              };
              const late = setTimeout(end, 15000);
              assessment(K, '', rec);
              rec.recognized = (_, e) => {
                if (e.result.reason !== K.ResultReason.RecognizedSpeech) return;
                const r = heardWords(e.result.properties.getProperty(K.PropertyId.SpeechServiceResponse_JsonResult));
                out.words.push(...r.words);
                out.fluency = r.fluency === null ? out.fluency : Math.round(r.fluency);
              };
              rec.canceled = rec.sessionStopped = end;
              rec.startContinuousRecognitionAsync(() => {
                sound.forEach((p) => push.write(p.slice().buffer));
                push.close();
              }, end);
              count(sound.reduce((s, p) => s + p.length, 0) / RATE);
            } catch (e) {
              no(e);
            }
          }),
      ));
  function count(seconds) {
    const m = month();
    if (cfg.month !== m) {
      cfg.month = m;
      cfg.seconds = 0;
    }
    cfg.seconds = Math.round((cfg.seconds || 0) + seconds);
    store();
  }

  async function connect(me, reference) {
    const K = await loadSdk();
    if (run !== me) return;
    const speech = K.SpeechConfig.fromSubscription(cfg.key, cfg.region);
    speech.speechRecognitionLanguage = 'en-US';
    const push = K.AudioInputStream.createPushStream(K.AudioStreamFormat.getWaveFormatPCM(RATE, 16, 1));
    const rec = (me.rec = new K.SpeechRecognizer(speech, K.AudioConfig.fromStreamInput(push)));
    assessment(K, reference, rec);
    rec.recognizing = (_, e) => {
      if (run === me && e.result.text) on.partial?.({ text: e.result.text });
    };
    rec.recognized = (_, e) => {
      if (run !== me || e.result.reason !== K.ResultReason.RecognizedSpeech) return;
      const { words, fluency } = heardWords(
        e.result.properties.getProperty(K.PropertyId.SpeechServiceResponse_JsonResult),
      );
      if (!words.length) return;
      const before = azure.words.length;
      azure.words.push(...words);
      if (fluency !== null)
        azure.fluency = Math.round(((azure.fluency ?? 0) * before + fluency * words.length) / azure.words.length);
      on.final?.({ text: ' ' + words.map((w) => w.w).join(' ') });
    };
    rec.canceled = (_, e) => {
      if (e.reason === K.CancellationReason.EndOfStream) return done(me);
      const C = K.CancellationErrorCode;
      if (e.errorCode === C.TooManyRequests || e.errorCode === C.Forbidden || /quota/i.test(e.errorDetails || ''))
        return fail(me, 'azure_quota');
      // A refused key looks like a lost connection, so ask.
      check(cfg.key, cfg.region).then(
        () => fail(me, 'unavailable'),
        (x) => fail(me, x.code),
      );
    };
    rec.sessionStopped = () => {
      if (me.ended) done(me);
    };
    await new Promise((ok, no) => rec.startContinuousRecognitionAsync(ok, () => no({ code: 'unavailable' })));
    if (run !== me) return;
    me.queue.forEach((p) => push.write(p.buffer));
    me.queue = [];
    me.push = push;
    if (me.ended) finishInput(me);
  }
  function finishInput(me) {
    if (!me.push) return; // connect() finishes it as soon as the queue is sent
    me.push.close();
    me.rec.stopContinuousRecognitionAsync(
      () => done(me),
      () => done(me),
    );
  }
  function done(me, code) {
    if (run !== me) return;
    run = null;
    clearTimeout(me.late);
    me.close?.();
    try {
      me.rec?.close();
    } catch {
      /* already closed */
    }
    count(pieces.length / 10);
    move('idle');
    if (code) setTimeout(() => self.onAzureFail?.(code), 80);
  }
  const fail = (me, code) => done(me, code);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'listening') dictation.stop();
  });

  const azure = (local.azure = {
    words: [],
    fluency: null,
    get saved() {
      return !!cfg.key;
    },
    get on() {
      return !!cfg.key && !cfg.off;
    },
    get region() {
      return cfg.region || 'eastus';
    },
    get minutes() {
      return cfg.month === month() ? Math.round((cfg.seconds || 0) / 60) : 0;
    },
    async connect(key, region) {
      region = region.toLowerCase().replace(/[^a-z0-9]/g, '');
      await check(key, region);
      cfg = { ...cfg, key, region, off: false };
      store();
    },
    assess,
    test: () => check(cfg.key, cfg.region),
    turn(v) {
      cfg.off = !v;
      store();
    },
    forget() {
      cfg = { month: cfg.month, seconds: cfg.seconds };
      store();
    },
    /** The sound of the last session. */
    take() {
      const p = pieces;
      pieces = [];
      return p.length > 3 ? wav(p) : null;
    },
  });

  // --- voice: Microsoft's neural voices. HD voices sound the most human but take no pitch or speed,
  // so speed is set while playing, which keeps the tone.
  const PEOPLE = { Ava: 'f', Emma: 'f', Andrew: 'm', Brian: 'm' };
  const sounds = new Map(); // what was already synthesized in this visit
  let turn = 0,
    player = null,
    endLine = null,
    onWord = null;
  const xml = (t) => t.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
  async function synth(text, voice, pitch) {
    const id = [voice, pitch, text].join('|');
    if (sounds.has(id)) return sounds.get(id);
    const [who, hd] = voice.split(':');
    const ask = async (name, body) => {
      let r;
      try {
        r = await fetch(`https://${cfg.region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
          method: 'POST',
          headers: {
            'Ocp-Apim-Subscription-Key': cfg.key,
            'Content-Type': 'application/ssml+xml',
            'X-Microsoft-OutputFormat': 'audio-24khz-96kbitrate-mono-mp3',
          },
          body: `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='${name}'>${body}</voice></speak>`,
        });
      } catch {
        throw { code: 'unavailable' };
      }
      if (r.ok) {
        const b = await r.blob();
        if (b.size) return b;
      }
      throw { code: r.status === 401 ? 'azure_key' : r.status === 429 ? 'azure_quota' : 'unavailable' };
    };
    const plain = () =>
      ask(
        `en-US-${who}MultilingualNeural`,
        pitch === 1
          ? xml(text)
          : `<prosody pitch='${pitch > 1 ? '+' : ''}${Math.round((pitch - 1) * 60)}%'>${xml(text)}</prosody>`,
      );
    let blob;
    if (hd) {
      try {
        blob = await ask(`en-US-${who}:DragonHDLatestNeural`, xml(text));
      } catch (e) {
        if (e.code === 'azure_key') throw e;
        blob = await plain();
      } // not every region or plan has HD
    } else blob = await plain();
    sounds.set(id, blob);
    if (sounds.size > 80) sounds.delete(sounds.keys().next().value);
    return blob;
  }
  const weight = (c) => (/[,;:.!?]/.test(c) ? 5 : 1);
  function playLine(blob, text, line, rate, me) {
    return new Promise((ok, no) => {
      const url = URL.createObjectURL(blob),
        a = (player = new Audio(url)),
        total = [...text].reduce((n, c) => n + weight(c), 0);
      let beat;
      const end = (f) => {
        clearInterval(beat);
        URL.revokeObjectURL(url);
        endLine = null;
        f();
      };
      endLine = () => {
        a.pause();
        end(ok);
      };
      a.preservesPitch = true;
      a.playbackRate = rate;
      a.onended = () => end(ok);
      a.onerror = () => end(() => no({ code: 'unavailable' }));
      if (onWord)
        beat = setInterval(() => {
          // Azure's REST voice has no word times, so they come from the length of the text
          if (me !== turn || !a.duration) return;
          let left = (total * a.currentTime) / a.duration,
            at = 0;
          while (at < text.length - 1 && (left -= weight(text[at])) > 0) at++;
          onWord?.({ line, start: at });
        }, 80);
      a.play().catch(() => end(() => no({ code: 'unavailable' })));
    });
  }
  azure.voice = {
    people: PEOPLE,
    async speak(what, { rate = 1, voice = 'Ava:hd', pitch = 1 } = {}) {
      azure.voice.stop();
      const me = turn,
        lines = (typeof what === 'string' ? [what] : what.map((l) => l.text)).map((l) => l.slice(0, 3000));
      for (let i = 0; i < lines.length; i++) {
        const blob = await synth(lines[i], voice, pitch);
        if (me !== turn) return;
        if (lines[i + 1]) synth(lines[i + 1], voice, pitch).catch(() => {}); // no gap between sentences
        await playLine(blob, lines[i], i, rate, me);
        if (me !== turn) return;
      }
    },
    onWord(f) {
      onWord = f;
      return () => {
        if (onWord === f) onWord = null;
      };
    },
    stop() {
      turn++;
      endLine?.();
    },
  };

  // The page binds its handlers once, so one recognizer stands in front and picks the engine at each start.
  self.claude.use = async (n) => {
    if (n !== 'dictation') return baseUse(n);
    const base = await baseUse(n);
    if (!base && !navigator.mediaDevices?.getUserMedia) return null;
    let engine = null;
    const pick = () => (azure.on ? dictation : base);
    return {
      get ready() {
        return !!pick();
      },
      onPartial(f) {
        base?.onPartial(f);
        dictation.onPartial(f);
      },
      onFinal(f) {
        base?.onFinal(f);
        dictation.onFinal(f);
      },
      onState(f) {
        base?.onState(f);
        dictation.onState(f);
      },
      start(o) {
        engine = pick();
        return engine ? engine.start(o) : Promise.reject({ code: 'unavailable' });
      },
      async stop() {
        return engine?.stop();
      },
    };
  };
})();
