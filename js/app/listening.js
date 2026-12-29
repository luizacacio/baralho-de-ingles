// Listening to the learner: microphone, live text, recordings and scores of spoken cards.

let parts = '';
let partial = '';
let sink = null;
let chunks = [];

// Ends the listening after a silence.
const arm = (ms) => {
  clearTimeout(timer);
  timer = setTimeout(() => dic.stop().catch(() => {}), ms);
};
const btnTxt = (t, l) => {
  sink.btn.textContent = t;
  sink.btn.classList.toggle('live', !!l);
  if (view === 'conversa') drawCall();
};

/** Opens the microphone for a "sink": the button to update, how long a silence ends it, and what to do with the text. */
function listen(o) {
  if (busy) {
    dic.stop().catch(() => {});
    return;
  }
  hush();
  busy = true;
  parts = partial = '';
  sink = o;
  sink.idle = o.btn.textContent;
  btnTxt('Abrindo o microfone…');
  const p = dic.start({
    language: 'en',
    ...(self.claude?.local?.rec ? { record: !!(o.rec && recOn) } : {}),
    ...(AZ?.on ? { reference: o.ref || '' } : {}),
  });
  p.then(() => {
    o.ready?.();
    arm(o.quiet * 6);
    o.t0 = Date.now();
    if (o.rec && recOn) startRec(o.bits);
  }).catch((e) => {
    clearTimeout(timer);
    busy = false;
    btnTxt(sink.idle);
    say(
      e.code === 'not_granted'
        ? 'O microfone está bloqueado. Libere em Permissões do app.'
        : e.code === 'rate_limited'
          ? 'Muitas tentativas seguidas. Espere um pouco.'
          : e.code === 'dismissed' || e.code === 'stopped'
            ? ''
            : 'Não consegui ouvir agora. Você ainda pode continuar sem falar.',
    );
  });
}
const heardSoFar = () => (parts + ' ' + partial).trim();

/** Connects the recognizer, whichever it is, to the current sink. */
function wireDic() {
  dic.onPartial(({ text }) => {
    if (!sink) return;
    partial = text;
    if (text) arm(sink.quiet);
    sink.live(heardSoFar());
  });
  dic.onFinal(({ text }) => {
    if (!sink) return;
    parts += text;
    partial = '';
    arm(sink.quiet);
    sink.live(heardSoFar());
  });
  dic.onState(({ state }) => {
    if (!sink) return;
    if (state === 'listening') btnTxt(sink.stop || 'Parar de ouvir', 1);
    if (state === 'finishing') btnTxt('Conferindo…');
    if (state === 'idle') {
      clearTimeout(timer);
      btnTxt(sink.idle);
      if (busy) {
        busy = false;
        sink.done(heardSoFar());
      }
    }
  });
}
$('talk').onclick = () => {
  const c = card();
  if (!c) return;
  if (!busy) {
    heard = '';
    $('why').hidden = true;
  }
  listen({
    btn: $('talk'),
    quiet: 2300,
    rec: true,
    ref: c.en,
    live: (t) => {
      $('res').hidden = false;
      $('heard').textContent = 'Ouvindo: ' + t;
    },
    done: (t) => finish(c.id, t, azHeard()),
  });
};

/** Scores a spoken card, and keeps the attempt and the recording. */
async function finish(id, said, az) {
  const clip = await stopRec();
  if (!said) {
    say('Não ouvi nada. Tente de novo, mais perto do microfone.');
    $('res').hidden = true;
    return;
  }
  const c = cards.find((x) => x.id === id);
  if (!c) return;
  const J = az && judge(tokens(c.en), said, az);
  const s = J ? J.pron : compare(c.en, said).score;
  const at = Date.now();
  const list = [
    ...(tries[id] || []),
    {
      at,
      heard: said.slice(0, 400),
      score: s,
      ...(J
        ? {
            az: 1,
            som: J.miss
              .slice(0, 6)
              .map((m) => m.w + ': ' + (m.txt || 'faltou'))
              .join('; ')
              .slice(0, 400),
          }
        : {}),
    },
  ];
  const kept = list.length > 20 ? [list[0], ...list.slice(-19)] : list;
  tries[id] = kept;
  save(() => db.doc('attempts/' + id).set({ en: c.en, list: kept }));
  if (clip && uid) {
    let cs = await getClips(id);
    cs = [...cs, { at, score: s, ...clip }];
    while (cs.length > 5 || (cs.length > 2 && JSON.stringify(cs).length > (self.claude?.local ? 3e6 : 220000)))
      cs.splice(1, 1);
    if (JSON.stringify(cs).length < (self.claude?.local ? 3e6 : 250000)) {
      clips[id] = cs;
      save(() => db.doc('data/users/' + uid + '/' + id).set({ clips: cs }));
    }
  }
  if (cur === id) {
    heard = said;
    heardAz = az;
    if (mode !== 'ent') open = true;
    drawCard();
  }
}

// Records the voice in the browser, next to the recognizer.
async function startRec(bits = 24000) {
  if (self.claude?.local?.app || AZ?.on) return;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!busy) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    chunks = [];
    recorder = new MediaRecorder(stream, { audioBitsPerSecond: bits });
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.start();
  } catch {
    recorder = null;
    recOn = false;
    keep('recOn', '0');
    micBad = true;
    drawRecording();
  }
}

// Ends the recording and returns it, wherever it came from.
const stopRec = () =>
  new Promise((r) => {
    if (AZ?.on) return r(recOn ? AZ.take() : null);
    const nat = self.claude?.local;
    if (nat?.app) return r(recOn && nat.rec ? nat.rec.take() : null);
    const m = recorder;
    recorder = null;
    if (!m || m.state === 'inactive') return r(null);
    m.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const f = new FileReader();
      f.onload = () => r({ mime: m.mimeType, b64: String(f.result).split(',').pop() });
      f.onerror = () => r(null);
      f.readAsDataURL(new Blob(chunks, { type: m.mimeType }));
    };
    m.stop();
  });

// Recordings of a card, loaded on demand.
async function getClips(id) {
  if (clips[id]) return clips[id];
  if (!uid) return [];
  try {
    const s = await db.doc('data/users/' + uid + '/' + id).get();
    return (clips[id] = s.exists ? [...s.data().clips] : []);
  } catch {
    return [];
  }
}

/** Plays a recording. The button that started it becomes the stop button. */
function playClip(c, btn) {
  hush();
  const bin = atob(c.b64);
  const a = new Uint8Array(bin.length);
  for (let i = 0; i < a.length; i++) a[i] = bin.charCodeAt(i);
  const u = URL.createObjectURL(new Blob([a], { type: c.mime }));
  const t = btn.textContent;
  const me = (au = new Audio(u));
  btn.textContent = 'Parar';
  btn.classList.add('live');
  btn._on = true;
  auEnd = () => {
    URL.revokeObjectURL(u);
    btn.textContent = t;
    btn.classList.remove('live');
    btn._on = false;
  };
  me.onended = () => {
    if (au === me) stopClip();
  };
  me.play().catch(() => {
    if (au === me) {
      stopClip();
      say('Não consegui tocar essa gravação.');
    }
  });
}
$('mine').onclick = () => ($('mine')._on ? stopClip() : playClip(clips[cur].at(-1), $('mine')));
$('enrec').onclick = $('enrec2').onclick = async () => {
  if (busy) return;
  keep('recOn', '1');
  if (self.claude?.local?.rec || AZ?.on) {
    recOn = true;
    say('Pronto. Cada frase falada agora fica guardada só neste aparelho.');
    drawCard();
    drawRecording();
    return;
  }
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    recOn = true;
    say('Pronto. Cada frase falada agora fica guardada só para você.');
  } catch {
    say('Se você acabou de permitir, a página recarrega e já grava. Senão, a gravação não está disponível aqui.');
  }
  drawCard();
  drawRecording();
};
function drawRecording() {
  $('offrec').hidden = !recOn || !canTalk();
  $('enrec2').hidden = recOn || !canTalk() || noRec() || !uid;
  $('aloud').hidden = !canTalk();
  $('rno').hidden = canTalk();
  $('voz').textContent = !canTalk()
    ? 'Aqui não dá para ouvir você falar. Abra este app no Chrome do computador para usar o microfone. A revisão e o áudio funcionam normalmente.'
    : recOn
      ? 'Sua voz fica guardada: a primeira gravação e as quatro mais recentes de cada frase.'
      : noRec()
        ? 'A gravação não está disponível neste navegador, mas a correção das palavras funciona.'
        : '';
  if (AZ && !AZ.on && canTalk())
    $('voz').textContent += ' Agora eu só confiro as palavras. Para avaliar também o som, ligue o Azure em Ajustes.';
}
$('offrec').onclick = () => {
  recOn = false;
  keep('recOn', '0');
  say('Gravação desligada. A correção continua.');
  drawCard();
  drawRecording();
};
$('ask').onclick = async () => {
  const c = card();
  const id = c.id;
  const ctl = $('ask');
  ctl.disabled = true;
  $('why').hidden = false;
  $('why').textContent = 'Pensando…';
  try {
    const r = await sample(
      'Você é professor de inglês. ' +
        who() +
        ' Frase certa: ' +
        JSON.stringify(c.en) +
        '. ' +
        (heardAz
          ? 'O som da fala foi avaliado palavra por palavra. Problemas: ' +
            JSON.stringify(judge(tokens(c.en), heard, heardAz).miss.map((m) => [m.w, m.txt || 'não foi dita'])) +
            '.'
          : 'O reconhecimento de voz ouviu: ' + JSON.stringify(heard) + '.') +
        ' Em português, em até 70 palavras e sem markdown: explique o erro mais importante, dê uma dica prática de pronúncia ou gramática e um trecho curto para ele repetir. Se a diferença puder ser só falha do reconhecimento, diga isso.',
      {
        onText: ({ text }) => {
          if (cur === id) $('why').textContent = text;
        },
      },
    );
    if (cur === id) $('why').textContent = r.text;
  } catch (e) {
    if (cur === id) $('why').textContent = aiErr(e);
  }
  ctl.disabled = false;
};
