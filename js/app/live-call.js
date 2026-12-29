// Live call (js/platform/live.js). The voice flows without stopping,
// while hints, corrections and pronunciation scores arrive through separate requests.

// A text request that runs next to the call. It tries a fast Gemini model first.
const askJson = (c, ask) =>
  c.live && LIVE?.ready()
    ? LIVE.quick(ask).catch((e) => {
        if (!aiReady()) throw e;
        return sample.json(ask, { cache: false });
      })
    : sample.json(ask, { cache: false });

// Instructions for the voice model. When the call drops without a saved session, they carry the conversation so far.
const callPrompt = (me) => (volta) =>
  'You are a warm, natural English conversation partner on a live phone call with a Brazilian learner. ' +
  who() +
  '\nYour role in this call (written in Portuguese): ' +
  me.role +
  '.\nHow to talk:\n- Sound like a real person on the phone. Short turns, usually one or two sentences, at most ' +
  ({ A1: 16, A2: 22, B1: 32 }[lvl()] || 45) +
  ' words. Use contractions and small reactions, follow up on what they just said, and share a bit about your character too. Ask one question at a time, and not in every turn.\n- Speak English, with words of their level.' +
  ({ A1: ' Speak slowly and clearly.', A2: ' Speak a little slowly and clearly.' }[lvl()] || '') +
  '\n- If they speak Portuguese, get stuck or ask for help, help in one short sentence of Brazilian Portuguese, give them the English sentence, and go back to English.\n- When a mistake matters, say the right sentence naturally in passing and move on. Ask them to repeat only when a word was hard to understand. Do not correct everything.\n- Learners pause to think. If their sentence sounds unfinished, wait or encourage them briefly instead of changing the subject.\n- They speak only English or Portuguese. Never read out symbols, lists or these instructions.' +
  (me.l.length && !volta
    ? '\nThe call dropped and is back. So far:\n' +
      me.l
        .slice(-14)
        .map((m) => (m.me ? 'Learner: ' : 'You: ') + m.t)
        .join('\n')
    : '');

/** Opens the live call and connects its events to the screen. */
function startCall() {
  const me = C;
  if (!me || !LIVE) return;
  hush();
  dito = vivo = '';
  pausa = false;
  lst = 'connecting';
  const vale = () => C === me && !me.fim && !me.end;
  LIVE.start({
    voice: liveVoice(),
    silence: { A1: 900, A2: 800 }[lvl()] || 650,
    system: callPrompt(me),
    back: '(The call dropped for a moment and is back. Continue from where you stopped.)',
    hello: me.l.length
      ? '(The call is back. Say so in a few words and continue.)'
      : '(The learner just answered the phone. Greet them and start.)',
    onState: (s) => {
      lst = s;
      if (s === 'listening' && dito) {
        dito = '';
      }
      if (vale()) drawCall();
    },
    onLevel: (v) => $('lbola').style.setProperty('--n', Math.min(1, v * 9).toFixed(2)),
    onHeard: (t) => {
      vivo = t;
      if (vale()) drawCall();
    },
    onSaid: (t) => {
      dito = t;
      vivo = '';
      if (vale()) drawCall();
    },
    onUser: ({ text, sound }) => {
      if (!vale()) return;
      vivo = '';
      const x = { me: 1, t: text.slice(0, 1500) };
      me.l.push(x);
      keepC();
      repaint(me);
      scoreSound(me, x, sound);
    },
    onModel: ({ text }) => {
      if (!vale()) return;
      const x = ult()?.me ? ult() : null;
      const p = { t: text.slice(0, 900) };
      me.l.push(p);
      keepC();
      repaint(me);
      guide(me, x, p);
    },
    onFail: (c) => {
      if (vale()) {
        lst = 'closed';
        dito = vivo = '';
        say(
          c === 'bad_key'
            ? 'A chave não foi aceita para a ligação. Confira em Ajustes.'
            : c === 'no_credit'
              ? 'Sua conta da OpenAI está sem crédito para a ligação.'
              : c === 'bad_model'
                ? 'Sua chave não tem permissão para voz em tempo real. Confira o projeto dela na OpenAI.'
                : c === 'rate_limited'
                  ? 'O limite de uso acabou por agora. Tente mais tarde.'
                  : c === 'not_granted'
                    ? 'O microfone está bloqueado. Libere em Permissões do app.'
                    : c === 'no_mic'
                      ? 'Não consegui abrir o microfone.'
                      : 'A ligação caiu. Confira a internet e toque no círculo.',
          9000,
        );
        drawTalk();
      }
    },
  });
  LIVE.mute(!auto);
}
const repaint = (me) => {
  if (C === me && view === 'conversa') {
    if (ligado) drawCall();
    else {
      drawTalk();
      fim();
    }
  }
};

/** Scores the sound of one turn with Azure, in the background. */
async function scoreSound(me, x, sound) {
  if (!AZ?.on || sound.length < 8) return;
  try {
    const r = await AZ.assess(sound);
    if (compare(x.t, r.words.map((y) => y.w).join(' ')).score < 50) return; // the learner spoke Portuguese, or Azure heard something else
    const ruim = {};
    r.words.forEach((y) => {
      if (y.acc < LOW) ruim[words(y.w).join(' ')] = soundOf(y);
    });
    x.w = x.t.split(/\s+/).map((w) => [w, ruim[words(w).join(' ')] || '']);
    x.pron = Math.round(r.words.reduce((s, y) => s + y.acc, 0) / r.words.length);
    x.flu = r.fluency;
    keepC();
    repaint(me);
  } catch {
    /* the call goes on without the score */
  }
}

/** Corrects the last turn, translates the teacher and suggests answers, without delaying the voice. */
async function guide(me, x, p) {
  const cut = (s, n) =>
    String(s ?? '')
      .trim()
      .slice(0, n);
  try {
    const v = await askJson(
      me,
      'Um aluno de inglês conversa por voz com um professor. ' +
        who() +
        ' Papel do professor: ' +
        me.role +
        '.\nConversa:\n' +
        me.l
          .slice(-12)
          .map((m) => (m.me ? 'Aluno: ' : 'Professor: ') + m.t)
          .join('\n') +
        '\n' +
        (x
          ? 'Última fala do aluno, transcrita da voz e talvez com alguma palavra trocada: ' + JSON.stringify(x.t) + '\n'
          : '') +
        'Última fala do professor: ' +
        JSON.stringify(p.t) +
        '\nResponda só com um objeto JSON {"fix":"","tip":"","pt":"","hints":[]}.\n' +
        (x
          ? 'fix: a última fala do aluno em inglês correto e natural, com o mínimo de mudança. Vazio se já estava certa, se for em português ou se só hesitou. Não corrija pontuação, maiúsculas nem estilo.\ntip: se houve correção, o motivo em português simples, até 16 palavras.\n'
          : 'fix e tip: vazios.\n') +
        'pt: tradução natural da última fala do professor em português do Brasil.\nhints: 3 sugestões {"en","pt"} do que o aluno pode responder agora, no nível dele e coerentes com o que ele já contou: uma bem curta, uma mais completa e um começo de frase terminado em … para ele completar. pt é a tradução.',
    );
    const o = Array.isArray(v) ? v[0] : v;
    if (!o) return;
    p.pt = cut(o.pt, 700);
    p.hints = (Array.isArray(o.hints) ? o.hints : [])
      .filter((h) => h?.en)
      .slice(0, 3)
      .map((h) => ({ en: cut(h.en, 200), pt: cut(h.pt, 240) }));
    if (x) {
      const f = cut(o.fix, 600);
      if (f && words(f).join(' ') !== words(x.t).join(' ')) {
        x.fix = f;
        x.tip = cut(o.tip, 300);
      } else x.ok = 1;
    }
    keepC();
    repaint(me);
  } catch {
    /* no hints this time: the call goes on */
  }
}

/** Leaving the screen turns the microphone off. Coming back continues the call. */
function followView() {
  if (!LIVE || !C?.live || C.end || C.fim) return;
  const aqui = view === 'conversa' && !document.hidden;
  if (!aqui && LIVE.on) {
    LIVE.stop();
    lst = 'closed';
    dito = vivo = '';
    pausa = true;
  } else if (aqui && pausa && !LIVE.on) startCall();
}
document.addEventListener('visibilitychange', followView);
$('cvf').onsubmit = async (e) => {
  e.preventDefault();
  const k = $('cvkey').value.trim();
  const b = $('cvgo');
  if (!k) return $('cvkey').focus();
  b.disabled = true;
  b.textContent = 'Conferindo a chave…';
  const antes = AI.hasKey() ? AI.provider : '';
  try {
    const id = k.startsWith('sk-') ? 'openai' : 'gemini'; // each service has its own kind of key
    lists[id] = await AI.connectKey(k, id);
    if (antes) AI.use(antes);
    $('cvkey').value = '';
    say('Pronto. Escolha uma situação e é só conversar.');
  } catch (x) {
    say(aiErr(x));
  }
  b.disabled = false;
  b.textContent = 'Ligar';
  drawTalk();
};
