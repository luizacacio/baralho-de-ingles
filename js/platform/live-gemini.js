// Live calls with the Gemini Live API. It has a free tier.
// Protocol: https://ai.google.dev/api/live
(() => {
  const { live, liveModels, forgetLiveModels, newest, askForJson } = self.claude.local;
  const HOST = 'generativelanguage.googleapis.com';
  const SOCKET = `wss://${HOST}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent`;

  const models = (key) =>
    liveModels('gemini', `https://${HOST}/v1beta/models?pageSize=1000`, { 'x-goog-api-key': key }, (json) => {
      const can = (what, not) =>
        (json.models || [])
          .filter((m) => m.supportedGenerationMethods?.includes(what) && !not.test(m.name))
          .map((m) => m.name.replace('models/', ''));
      return {
        call:
          newest(can('bidiGenerateContent', /translate|transcri|duplex|thinking/), [
            /^gemini-live-\d+$/,
            /^gemini-[\d.]+-live$/,
            /^gemini-.*live-preview/,
            /native-audio/,
          ]) || 'gemini-live-1',
        text: newest(can('generateContent', /tts|audio|image|live|thinking/), [
          /^gemini-[\d.]+-flash-lite$/,
          /^gemini-[\d.]+-flash$/,
          /flash/,
        ]),
      };
    });

  live.engines.gemini = {
    voices: { Aoede: 'f', Sulafat: 'f', Kore: 'f', Puck: 'm', Achird: 'm', Charon: 'm' },

    async connect(call, key) {
      const { call: model } = await models(key);
      const { options } = call;
      // A browser cannot send headers when opening a WebSocket, so Google takes the key in the address.
      const socket = new WebSocket(`${SOCKET}?key=${encodeURIComponent(key)}`);
      socket.binaryType = 'arraybuffer';
      socket.onopen = () => {
        const setup = {
          model: 'models/' + model,
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: options.voice } } },
          },
          systemInstruction: { parts: [{ text: options.system(!!call.handle) }] },
          realtimeInputConfig: {
            automaticActivityDetection: { silenceDurationMs: options.silence || 700, prefixPaddingMs: 200 },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          contextWindowCompression: { slidingWindow: {} }, // no limit of duration
          sessionResumption: call.handle ? { handle: call.handle } : {},
        };
        socket.send(JSON.stringify({ setup }));
      };
      return socket;
    },

    message(call, m) {
      const { on } = call;
      if (m.setupComplete) on.ready();
      const resume = m.sessionResumptionUpdate;
      if (resume?.resumable && resume.newHandle) call.handle = resume.newHandle;
      // A connection lasts about 10 minutes. The handle carries the session to a new one.
      if (m.goAway) return on.moved();
      const content = m.serverContent;
      if (!content) return;
      if (content.interrupted) {
        on.interrupted();
        on.modelDone();
      }
      const heard = content.inputTranscription?.text;
      const guess = content.interimInputTranscription?.text;
      if (heard || guess) on.heard(heard || '', guess);
      for (const part of content.modelTurn?.parts || []) if (part.inlineData?.data) on.sound(part.inlineData.data);
      if (content.outputTranscription?.text) on.said(content.outputTranscription.text);
      if (content.generationComplete || content.turnComplete) on.modelDone();
    },

    closed(call, { reason = '' }) {
      if (/api key|permission|unauthenticated/i.test(reason)) return 'bad_key';
      if (/quota|exceeded|exhausted|billing/i.test(reason)) return 'rate_limited';
      if (/not found|not supported/i.test(reason)) forgetLiveModels('gemini');
      if (!call.ready) call.handle = null; // the server may have dropped the old session
      return '';
    },

    audio: (pcm, toB64) => [{ realtimeInput: { audio: { data: toB64(pcm), mimeType: 'audio/pcm;rate=16000' } } }],
    text: (text) => [{ realtimeInput: { text } }],
    pause: [{ realtimeInput: { audioStreamEnd: true } }],

    async quick(key, prompt) {
      const { text } = await models(key);
      if (!text) throw { code: 'bad_model' };
      return askForJson(
        `https://${HOST}/v1beta/models/${text}:generateContent`,
        { 'x-goog-api-key': key },
        {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        },
        (json) =>
          json.candidates[0].content.parts
            .filter((p) => !p.thought)
            .map((p) => p.text || '')
            .join(''),
      );
    },
  };
})();
