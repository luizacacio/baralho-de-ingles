// Live calls with the OpenAI Realtime API. Paid per use.
// Protocol: https://developers.openai.com/api/docs/guides/realtime-conversations
(() => {
  const { live, liveModels, forgetLiveModels, newest, askForJson } = self.claude.local;
  const API = 'https://api.openai.com/v1';
  const bearer = (key) => ({ authorization: 'Bearer ' + key });

  const models = (key) =>
    liveModels('openai', API + '/models', bearer(key), (json) => {
      const ids = (json.data || []).map((m) => m.id);
      return {
        // The mini model costs about a third of the full one, and is enough for everyday conversation.
        call:
          newest(ids, [
            /^gpt-realtime-[\d.]+-mini$/,
            /^gpt-realtime-mini$/,
            /^gpt-realtime-[\d.]+$/,
            /^gpt-realtime$/,
          ]) || 'gpt-realtime-2.1-mini',
        hear: newest(ids, [/^gpt-transcribe$/, /^gpt-4o-mini-transcribe$/, /^gpt-4o-transcribe$/]) || 'whisper-1',
        text: newest(ids, [/^gpt-4\.1-mini$/, /^gpt-4o-mini$/, /^gpt-[\d.]+-nano$/, /^gpt-[\d.]+-mini$/]),
      };
    });

  /** The microphone runs at 16 kHz and OpenAI takes 24 kHz: two samples become three. */
  function to24k(pcm) {
    const out = new Int16Array(Math.floor(pcm.length * 1.5));
    for (let i = 0; i < out.length; i++) {
      const at = i / 1.5;
      const left = Math.floor(at);
      const right = Math.min(left + 1, pcm.length - 1);
      out[i] = pcm[left] + (pcm[right] - pcm[left]) * (at - left);
    }
    return out;
  }

  const configure = (call) => {
    const format = { type: 'audio/pcm', rate: 24000 };
    call.socket.send(
      JSON.stringify({
        type: 'session.update',
        session: {
          type: 'realtime',
          output_modalities: ['audio'],
          instructions: call.options.system(false),
          audio: {
            input: {
              format,
              transcription: { model: call.hear },
              // Semantic detection understands whether the sentence is over, so a pause to think is not the end.
              turn_detection: {
                type: 'semantic_vad',
                eagerness: 'auto',
                create_response: true,
                interrupt_response: true,
              },
            },
            output: { format, voice: call.options.voice },
          },
        },
      }),
    );
  };
  const problem = (code = '', text = '') => {
    if (/invalid_api_key|unauthorized|permission/i.test(code)) return 'bad_key';
    if (/quota|billing|credit/i.test(code + text)) return 'no_credit';
    if (/rate_limit/i.test(code)) return 'rate_limited';
    return '';
  };

  live.engines.openai = {
    voices: { marin: 'f', coral: 'f', shimmer: 'f', cedar: 'm', ash: 'm', verse: 'm' },

    async connect(call, key) {
      const { call: model, hear } = await models(key);
      call.hear = hear;
      // The socket gets a secret that lasts a few seconds, instead of the key itself.
      let response;
      try {
        response = await fetch(API + '/realtime/client_secrets', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...bearer(key) },
          body: JSON.stringify({ session: { type: 'realtime', model } }),
        });
      } catch {
        throw { code: 'unavailable' };
      }
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 404) forgetLiveModels('openai');
        throw {
          code:
            problem(json.error?.code, json.error?.message) ||
            (response.status === 401 ? 'bad_key' : response.status === 403 ? 'bad_model' : 'unavailable'),
        };
      }
      const secret = json.value || json.client_secret?.value;
      return new WebSocket(`${API.replace('https', 'wss')}/realtime?model=${model}`, [
        'realtime',
        'openai-insecure-api-key.' + secret,
      ]);
    },

    message(call, m) {
      const { on, player } = call;
      switch (m.type) {
        case 'session.created':
          return configure(call);
        case 'session.updated':
          return call.ready || on.ready();

        // the learner
        case 'input_audio_buffer.speech_started': {
          // Tells the server how much of the answer was heard, so it does not count on the rest.
          const heard = Math.max(0, Math.round((player.ctx.currentTime - call.itemStart) * 1000));
          if (player.busy && call.item) {
            const cut = { type: 'conversation.item.truncate', item_id: call.item, content_index: 0 };
            call.socket.send(
              JSON.stringify({ ...cut, audio_end_ms: Math.min(heard, Math.floor(call.itemLength * 1000)) }),
            );
          }
          call.cutItem = call.item; // pieces of the interrupted answer may still arrive
          call.item = null;
          return on.interrupted();
        }
        case 'input_audio_buffer.committed':
          return on.userEnded();
        case 'conversation.item.input_audio_transcription.delta':
          call.partial = true;
          return on.heard(m.delta || '');
        case 'conversation.item.input_audio_transcription.completed':
          if (!call.partial) on.heard(m.transcript || '');
          call.partial = false;
          return on.userDone();
        case 'conversation.item.input_audio_transcription.failed':
          call.partial = false;
          return on.userDone();

        // the model
        case 'response.output_audio.delta': {
          if (m.item_id === call.cutItem) return;
          const start = on.sound(m.delta);
          if (call.item !== m.item_id) {
            call.item = m.item_id;
            call.itemStart = start;
            call.itemLength = 0;
          }
          call.itemLength += (m.delta.length * 3) / 4 / 2 / 24000;
          return;
        }
        case 'response.output_audio_transcript.delta':
          return on.said(m.delta || '');
        case 'response.output_audio_transcript.done':
          return on.modelDone();
        case 'response.done': {
          on.modelDone();
          const error = m.response?.status_details?.error;
          const code = error && problem(error.code, error.message);
          return code && on.fail(code);
        }

        case 'error': {
          const code = problem(m.error?.code, m.error?.message);
          if (code) return on.fail(code);
          // This key may not have the newer transcription model.
          if (/transcription/.test(m.error?.param || '') && call.hear !== 'whisper-1') {
            call.hear = 'whisper-1';
            configure(call);
          }
        }
      }
    },

    closed: (call, { reason = '' }) => problem(reason),

    audio: (pcm, toB64) => [{ type: 'input_audio_buffer.append', audio: toB64(to24k(pcm)) }],
    text: (text) => [
      {
        type: 'conversation.item.create',
        item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] },
      },
      { type: 'response.create' },
    ],

    async quick(key, prompt) {
      const { text } = await models(key);
      if (!text) throw { code: 'bad_model' };
      return askForJson(
        API + '/chat/completions',
        bearer(key),
        {
          model: text,
          messages: [{ role: 'user', content: prompt }],
          response_format: { type: 'json_object' },
          store: false,
        },
        (json) => json.choices[0].message.content,
      );
    },
  };
})();
