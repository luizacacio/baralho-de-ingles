// Real-time voice call. The microphone streams all the time, the model answers with its own voice, and the
// learner can interrupt it. This file has what both services share: sound, echo protection, turns and reconnection.
// Each service is an engine: live-openai.js (OpenAI Realtime) and live-gemini.js (Gemini Live).
//
// An engine has:
//   voices                  { name: 'f' | 'm' }
//   connect(call, key)      opens the socket and resolves with it; the engine configures the session on its own
//   message(call, json)     translates one server event into the events of this file (call.on)
//   audio(b64), text(t)     messages to send, as a list
//   closed(call, event)     the error code of a closed socket, or '' when it is worth reconnecting
//   quick(key, prompt)      a fast text answer, used for hints and corrections during the call
(() => {
  const local = self.claude.local;
  const ai = local.ai;
  const OUT = 24000; // both services answer with 16-bit mono at 24 kHz
  const PIECE = 50; // milliseconds of sound in each message
  const engines = {};

  // The provider chosen in the settings comes first. Any other key that can make calls is the second option.
  const engineId = () => [ai.provider, 'openai', 'gemini'].find((id) => engines[id] && ai.hasKey(id));

  // ---------- sound ----------
  const toB64 = (pcm) => {
    const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(s);
  };
  function fromB64(b64) {
    const s = atob(b64);
    const out = new Float32Array(s.length >> 1);
    for (let i = 0; i < out.length; i++) {
      const v = s.charCodeAt(2 * i) | (s.charCodeAt(2 * i + 1) << 8);
      out[i] = (v > 32767 ? v - 65536 : v) / 32768;
    }
    return out;
  }
  const loudness = (pcm) => {
    let sum = 0;
    for (const v of pcm) sum += v * v;
    return Math.sqrt(sum / pcm.length) / 32768;
  };

  /** Plays pieces of sound one after the other, and can stop at once when the learner interrupts. */
  class Player {
    constructor() {
      this.ctx = new AudioContext({ sampleRate: OUT });
      this.end = 0;
      this.playing = new Set();
    }
    get busy() {
      return this.end > this.ctx.currentTime + 0.03;
    }
    /** Queues a piece and returns when it starts, in seconds of the audio clock. */
    add(samples) {
      if (!samples.length) return this.end;
      const buffer = this.ctx.createBuffer(1, samples.length, OUT);
      const source = this.ctx.createBufferSource();
      buffer.copyToChannel(samples, 0);
      source.buffer = buffer;
      source.connect(this.ctx.destination);
      const start = Math.max(this.end, this.ctx.currentTime + 0.06);
      source.start(start);
      this.end = start + buffer.duration;
      this.playing.add(source);
      source.onended = () => this.playing.delete(source);
      return start;
    }
    cut() {
      for (const source of this.playing) {
        source.onended = null;
        try {
          source.stop();
        } catch {
          /* already ended */
        }
      }
      this.playing.clear();
      this.end = 0;
    }
    close() {
      this.cut();
      this.ctx.close().catch(() => {});
    }
  }

  // ---------- the call ----------
  let current = null;

  /**
   * Starts a call. Options: voice, silence (ms), system(resumed) with the instructions, hello and back (first
   * messages of a new and of a recovered call), and the events onState, onLevel, onHeard, onSaid, onUser, onModel, onFail.
   */
  function start(options) {
    stop();
    const id = engineId();
    const call = (current = {
      options,
      id,
      engine: engines[id],
      player: new Player(),
      tries: 0,
      heard: '', // what the learner is saying
      said: '', // what the model is saying
      voice: [], // sound of the current turn of the learner
      before: [], // the last pieces before the voice started
      waiting: [], // turns of the model that wait for the text of the learner's turn
      echo: 0,
      peaks: 0,
      openUntil: 0,
      lastVoice: 0,
    });
    call.on = events(call);
    call.player.ctx.resume().catch(() => {});
    show(call, 'connecting');
    call.clock = setInterval(() => {
      if (call.ready) show(call, call.player.busy ? 'speaking' : 'listening');
    }, 80);
    local
      .openMic((piece) => current === call && onPiece(call, piece), { echo: true, ms: PIECE })
      .then(
        (close) => {
          if (current !== call) return close();
          call.closeMic = close;
          greet(call);
        },
        (e) => fail(call, e?.name === 'NotAllowedError' ? 'not_granted' : 'no_mic'),
      );
    connect(call);
  }
  function stop() {
    const call = current;
    if (!call) return;
    current = null;
    clearInterval(call.clock);
    clearTimeout(call.again);
    clearTimeout(call.late);
    call.closeMic?.();
    call.player.close();
    drop(call);
  }
  function drop(call) {
    const { socket } = call;
    call.ready = false;
    call.socket = null;
    if (!socket) return;
    socket.onclose = socket.onmessage = null;
    socket.close();
  }
  function fail(call, code) {
    if (current !== call) return;
    stop();
    call.options.onState?.('closed');
    call.options.onFail?.(code);
  }
  function show(call, state) {
    if (call.state === state) return;
    call.state = state;
    call.options.onState?.(state);
  }

  async function connect(call) {
    let socket;
    try {
      socket = await call.engine.connect(call, ai.key(call.id));
    } catch (e) {
      return retry(call, e.code || 'unavailable');
    }
    if (current !== call) return socket.close();
    call.socket = socket;
    socket.onmessage = (e) => {
      if (current !== call || call.socket !== socket) return;
      call.engine.message(call, JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data)));
    };
    socket.onclose = (e) => {
      if (current !== call || call.socket !== socket) return;
      const code = call.engine.closed(call, e);
      if (code) fail(call, code);
      else retry(call, 'unavailable');
    };
  }
  function retry(call, code) {
    if (current !== call) return;
    drop(call);
    if (code !== 'unavailable' || ++call.tries > 4) return fail(call, code);
    call.lost = call.met;
    show(call, call.met ? 'reconnecting' : 'connecting');
    call.again = setTimeout(() => connect(call), call.tries === 1 ? 100 : call.tries * 700);
  }
  const send = (call, messages) => {
    if (call.ready && call.socket?.readyState === 1) messages.forEach((m) => call.socket.send(JSON.stringify(m)));
  };
  /** The model speaks first, once the microphone and the connection are ready. */
  function greet(call) {
    if (!call.ready || !call.closeMic || call.met) return;
    call.met = true;
    send(call, call.engine.text(call.options.hello));
  }

  /** Handles each piece of sound from the microphone. */
  function onPiece(call, piece) {
    const level = loudness(piece);
    const now = performance.now();
    const quiet = call.muted || call.held;
    call.options.onLevel?.(quiet ? 0 : level);
    if (quiet) {
      if (!call.paused) send(call, call.engine.pause || []);
      call.paused = true;
      return;
    }
    call.paused = false;
    const put = (pcm) => send(call, call.engine.audio(pcm, toB64));

    // Echo protection. While the model speaks, only a voice clearly above what leaks from the loudspeaker goes
    // through, so it does not hear itself and stop. Everything else is sent as silence.
    if (call.player.busy && now > call.openUntil) {
      const limit = Math.max(0.02, call.echo * 3);
      call.peaks = level > limit ? call.peaks + 1 : 0;
      if (call.peaks < 3) {
        if (level <= limit) call.echo = call.echo * 0.9 + level * 0.1;
        remember(call, piece, 6);
        return put(new Int16Array(piece.length));
      }
      call.before.forEach(put);
      call.peaks = 0;
      call.openUntil = now + 1000;
    } else if (level > 0.02) call.openUntil = Math.max(call.openUntil, now + 1000);
    put(piece);

    // Keeps the sound of the turn for the pronunciation score.
    if (level > 0.012) call.lastVoice = now;
    if (now - call.lastVoice > 700) return remember(call, piece, 4);
    if (call.voice.length < 1200) call.voice.push(...call.before, piece);
    call.before = [];
  }
  function remember(call, piece, count) {
    call.before.push(piece);
    if (call.before.length > count) call.before.shift();
  }

  /** What the engines report. The texts of the two sides arrive in any order, and leave here in the right one. */
  function events(call) {
    const { options } = call;
    const user = () => {
      clearTimeout(call.late);
      call.late = 0;
      const text = call.heard.trim();
      const sound = call.sound || call.voice;
      if (!call.sound) call.voice = [];
      call.heard = '';
      call.sound = null;
      if (text) options.onUser?.({ text, sound });
      call.waiting.splice(0).forEach((t) => options.onModel?.({ text: t }));
    };
    return {
      ready() {
        call.ready = true;
        call.tries = 0;
        greet(call);
        if (call.lost && !call.handle) send(call, call.engine.text(options.back));
        call.lost = false;
      },
      /** The learner finished a turn, but its text is still on the way. */
      userEnded() {
        call.sound = call.voice;
        call.voice = [];
        clearTimeout(call.late);
        call.late = setTimeout(user, 4000);
      },
      heard(text, live = '') {
        call.heard += text;
        options.onHeard?.((call.heard + live).trim());
      },
      userDone: user,
      sound(b64) {
        // Gemini does not say when a turn ends: it ends when the answer starts, and the last words may still arrive.
        if (call.heard && !call.late) call.late = setTimeout(user, 600);
        return call.player.add(fromB64(b64));
      },
      said(text) {
        if (call.heard && !call.late) call.late = setTimeout(user, 600);
        call.said += text;
        options.onSaid?.(call.said.trim());
      },
      modelDone() {
        const text = call.said.trim();
        call.said = '';
        if (call.late && call.sound) return text && call.waiting.push(text);
        if (call.late) user();
        if (text) options.onModel?.({ text });
      },
      interrupted() {
        call.player.cut();
      },
      moved() {
        drop(call);
        call.lost = true;
        connect(call);
      },
      fail: (code) => fail(call, code),
    };
  }

  local.live = {
    engines,
    start,
    stop,
    ready: () => !!engineId() && !!navigator.mediaDevices?.getUserMedia && !!self.WebSocket,
    get on() {
      return !!current;
    },
    get provider() {
      return engineId();
    },
    get voices() {
      return engines[engineId()]?.voices || {};
    },
    quick: (prompt) => engines[engineId()].quick(ai.key(engineId()), prompt),
    /** Stops listening until it is turned off again. */
    mute(on) {
      if (current) current.muted = on;
    },
    /** Pauses the microphone while the app itself plays something. */
    hold(on) {
      if (current) current.held = on;
    },
    hushModel() {
      current?.player.cut();
    },
    text(t) {
      if (!current) return;
      current.player.cut();
      send(current, current.engine.text(t));
    },
  };

  // ---------- helpers for the engines ----------
  /** Asks the provider which models the key can use and remembers it for three days, so new versions just work. */
  local.liveModels = async (id, url, headers, choose) => {
    const slot = 'liveModels.' + id;
    try {
      const saved = JSON.parse(localStorage[slot] || 'null');
      if (saved?.until > Date.now()) return saved;
    } catch {
      /* asks again */
    }
    let response;
    try {
      response = await fetch(url, { headers });
    } catch {
      throw { code: 'unavailable' };
    }
    if (!response.ok)
      throw { code: response.status === 429 ? 'rate_limited' : response.status < 500 ? 'bad_key' : 'unavailable' };
    const models = { ...choose(await response.json()), until: Date.now() + 3 * 864e5 };
    localStorage[slot] = JSON.stringify(models);
    return models;
  };
  local.forgetLiveModels = (id) => delete localStorage['liveModels.' + id];
  /** The newest model that matches the first pattern with any match. */
  local.newest = (ids, patterns) => {
    for (const re of patterns) {
      const found = ids.filter((id) => re.test(id)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
      if (found.length) return found[0];
    }
  };
  /** Sends a request and reads the JSON written by the model. */
  local.askForJson = async (url, headers, body, read) => {
    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
      });
    } catch {
      throw { code: 'unavailable' };
    }
    if (!response.ok) throw { code: response.status === 429 ? 'rate_limited' : 'upstream_error' };
    try {
      return JSON.parse(read(await response.json()).match(/[[{][\s\S]*[\]}]/)[0]);
    } catch {
      throw { code: 'invalid_json' };
    }
  };
})();
