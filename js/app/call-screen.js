// The full-screen call, shared by the live call and the turn-by-turn mode, and the result at the end.

const MIN = (s) => String((s / 60) | 0).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
let trava = null;
const acesa = (on) => {
  if (NV) self.claude.local.awake?.(on);
  else if (on && !trava)
    navigator.wakeLock
      ?.request('screen')
      .then((w) => {
        trava = w;
        w.onrelease = () => (trava = null);
      })
      .catch(() => {});
  else if (!on) {
    trava?.release();
    trava = null;
  }
};

/** Draws the full-screen call. */
function drawCall() {
  const on = !!C && !C.end && ligado && view === 'conversa';
  if ($('liga').hidden === on) {
    $('liga').hidden = !on;
    acesa(on);
    document.body.style.overflow = on ? 'hidden' : '';
  }
  if (!on) return;
  const live = C.live;
  const u = ult();
  const p = C.l.findLast((x) => !x.me);
  const e = C.l.findLast((x) => x.me);
  const agora = live || busy ? vivo : '';
  const erro = !live && !thinking && !fechando && (!u || u.me);
  const est = fechando
    ? 'pensa'
    : live
      ? { speaking: 'fala', listening: 'ouve vivo' }[lst] || 'pensa'
      : thinking
        ? 'pensa'
        : busy
          ? 'ouve'
          : falando
            ? 'fala'
            : '';
  $('lnome').textContent = live
    ? LIVE?.voices[liveVoice()] === 'f'
      ? 'Professora'
      : 'Professor'
    : azureVoiceOn()
      ? azureVoiceOptions().voice.split(':')[0]
      : 'Professor';
  $('lcena').textContent = C.name;
  $('ltempo').textContent = MIN(C.s || 0);
  $('lbola').className = est;
  $('lest').textContent = fechando
    ? 'Montando o resumo…'
    : live
      ? {
          connecting: 'Chamando…',
          reconnecting: 'Voltando…',
          speaking: 'Falando',
          listening: auto ? 'Pode falar' : 'Você está no mudo',
        }[lst] || 'A ligação parou. Toque no círculo para voltar.'
      : thinking
        ? p
          ? 'Pensando…'
          : 'Chamando…'
        : busy
          ? 'Ouvindo. Toque no círculo quando terminar.'
          : falando
            ? 'Falando. Toque para responder já.'
            : erro
              ? 'A ligação falhou. Toque para tentar de novo.'
              : canTalk()
                ? 'Toque no círculo para falar'
                : 'Sem microfone aqui. Use Ver texto para escrever.';
  $('lprof').textContent = (live && dito) || p?.t || '';
  $('lpt').textContent = p?.open ? p.pt : '';
  $('lpt').hidden = !p?.open;
  $('ltrad').hidden = !p?.pt || (live && !!dito);
  $('ltrad').textContent = p?.open ? 'Esconder tradução' : 'Traduzir';
  $('lvoce').textContent = agora ? agora : thinking && e ? e.t : '';
  $('lvoce').hidden = !$('lvoce').textContent;
  const som =
    e?.w
      ?.filter((w) => w[1])
      .slice(0, 2)
      .map((w) => w[0] + ': ' + w[1])
      .join(' · ') || '';
  const fx = !agora && !thinking && e && (e.fix || som);
  $('lfix').hidden = !fx;
  if (fx)
    $('lfix').innerHTML =
      (e.fix ? 'Melhor assim: <b lang="en">' + esc(e.fix) + '</b>' : '') + (e.fix && som ? '<br>' : '') + esc(som);
  const l = sugs && !thinking && !fechando && !erro ? hintsOf(u) : [];
  const oks = l.map((h) => (agora ? compare(h.en, agora).ok : []));
  const top = oks.map((o) => o.filter(Boolean).length);
  const qual = top.indexOf(Math.max(1, ...top)); // lights up only the hint the learner is following
  $('lsug').innerHTML = l.length
    ? '<p class="small">Você pode dizer:</p>' +
      l
        .map((h, i) => {
          const c = i === qual ? oks[i] : [];
          let n = 0;
          return `<button data-i="${i}"><b lang="en">${h.en
            .split(/\s+/)
            .map((w) => {
              const k = words(w).length;
              const ja = k && c.slice(n, n + k).length && !c.slice(n, n + k).includes(false);
              n += k;
              return `<i${ja ? ' class="ja"' : ''}>${esc(w)}</i>`;
            })
            .join(' ')}</b><span>${esc(h.pt)}</span></button>`;
        })
        .join('')
    : '';
  $('lmudo').textContent = auto ? 'Silenciar' : 'Mudo';
  $('lmudo').setAttribute('aria-pressed', !auto);
  $('lmudo').hidden = !live && !canTalk();
  $('ldica').textContent = 'Dicas';
  $('ldica').setAttribute('aria-pressed', sugs);
  $('ltexto').disabled = $('ldes').disabled = fechando;
}
setInterval(() => {
  if (C && !C.end && !fechando && view === 'conversa' && !document.hidden && C.l.length) {
    C.s = (C.s || 0) + 1;
    $('ltempo').textContent = MIN(C.s);
    if (C.s % 10 === 0) keepC();
  }
}, 1000);
$('lbola').onclick = () => {
  if (C?.live) {
    if (!LIVE.on && !fechando) startCall();
    return;
  }
  if (thinking || fechando || !C) return;
  if (busy) return dic.stop().catch(() => {});
  const u = ult();
  if (!u || u.me) return reply().then(keepC);
  if (canTalk()) {
    hush();
    listenTurn();
  }
};
$('ltrad').onclick = () => {
  const p = C.l.findLast((x) => !x.me);
  p.open = !p.open;
  drawCall();
};
$('ldica').onclick = () => {
  sugs = !sugs;
  keep('sugs', sugs ? '1' : '0');
  drawCall();
};
$('lmudo').onclick = async () => {
  auto = !auto;
  if (C?.live) {
    LIVE.mute(!auto);
    return drawCall();
  }
  if (!auto) {
    if (busy) await closeMic();
    vez++;
    falando && hush();
  } else if (!busy && !thinking && !falando && !ult()?.me) listenTurn();
  drawCall();
};

// Tapping a hint plays it, and then the microphone comes back.
$('lsug').onclick = async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const h = hintsOf(ult())[b.dataset.i];
  if (!h) return;
  if (C.live) {
    LIVE.hushModel();
    LIVE.hold(true);
    hush();
    await speak(h.en.replace(/[…_]+/g, ''), voz());
    LIVE.hold(false);
    return;
  }
  if (!(await closeMic())) return;
  sayTurn(h.en.replace(/[…_]+/g, ''));
};
const setCallMode = (v) => {
  ligado = v;
  keep('ligacao', v ? '1' : '0');
};
const switchMode = (v) => {
  setCallMode(v);
  drawTalk();
  if (!v) fim();
};
$('ltexto').onclick = () => switchMode(false);
$('cliga').onclick = () => switchMode(true);
$('ldes').onclick = () => $('cfim').click();
$('cauto').onclick = () => {
  auto = !auto;
  keep('auto', auto ? '1' : '0');
  vez++;
  $('cauto').textContent = 'Microfone automático: ' + (auto ? 'ligado' : 'desligado');
};
$('cdb').onclick = () => {
  const h = hintsOf(ult())
    .map((x) => x.en)
    .join(' / ');
  if (!h) return;
  vez++;
  $('cdica').hidden = !$('cdica').hidden;
  $('cdica').textContent = 'Você pode dizer: ' + h;
};

/** Closes the microphone without sending anything, if the learner has not spoken yet. */
const closeMic = async () => {
  if (!busy) return true;
  const vazio = !heardSoFar();
  if (vazio)
    sink.done = () => {
      stopRec();
    };
  await dic.stop().catch(() => {});
  for (let i = 0; busy && i < 80; i++) await new Promise((r) => setTimeout(r, 50));
  return vazio && !busy;
};
$('ctxt').onfocus = () => {
  vez++;
  if (busy && !heardSoFar()) closeMic();
};
$('clog').onclick = async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const x = C.l[b.dataset.i];
  const a = b.dataset.a;
  if (a === 'denovo') return reply().then(keepC);
  if (a === 'pt') {
    x.open = !x.open;
    b.textContent = x.open ? 'Esconder' : 'Traduzir';
    const f = b.closest('.fala');
    const p = f.querySelector('.mut');
    if (p) p.remove();
    else f.querySelector('.t').insertAdjacentHTML('afterend', `<p class="mut">${esc(x.pt)}</p>`);
    return;
  }
  if (busy && sink.btn === b) {
    dic.stop().catch(() => {});
    return;
  }
  if (!(await closeMic())) return;
  if (a === 'ouvir' || a === 'devagar' || a === 'fix') {
    hush();
    speak(a === 'fix' ? x.fix : x.t, a === 'devagar' ? 0.7 : voz());
  }
  if (a === 'voz') b._on ? stopClip() : playClip(x.clip, b);
  if (a === 'rep') {
    const me = C;
    listen({
      btn: b,
      quiet: 2300,
      rec: false,
      ref: x.fix,
      stop: 'Pronto',
      live() {},
      done: (t) => {
        const az = azHeard();
        if (C !== me) return;
        if (!t) return say('Não ouvi nada. Tente de novo.');
        const J = az && judge(tokens(x.fix), t, az);
        const n = J ? J.pron : compare(x.fix, t).score;
        const falta = J
          ? J.miss
              .slice(0, 3)
              .map((m) => m.w + ': ' + (m.txt || 'faltou'))
              .join(' · ')
          : n < 100
            ? 'ouvi “' + t + '”'
            : '';
        x.rep = (!falta ? 'Agora sim! ' : 'Quase. ') + n + '%' + (falta ? ' · ' + falta : '');
        keepC();
        if (view === 'conversa') drawTalk();
      },
    });
  }
};
$('cfim').onclick = async () => {
  if (fechando || !C) return;
  if (C.live) {
    LIVE?.stop();
    lst = 'closed';
    dito = vivo = '';
  }
  if (!eu().length && thinking) C.fim = 1;
  if (busy) {
    sink.done = () => {
      stopRec();
    };
    await dic.stop().catch(() => {});
  }
  hush();
  const me = C;
  const l = eu();
  if (!l.length) {
    C = null;
    keepC();
    return drawTalk();
  }
  me.fim = 1;
  fechando = true;
  drawCall();
  const b = $('cfim');
  const er = l.filter((x) => x.fix).map((x) => ({ disse: x.t, certo: x.fix, motivo: x.tip }));
  const sons = l.flatMap((x) => (x.w || []).filter((w) => w[1]).map((w) => w[0] + ': ' + w[1])).slice(0, 20);
  const av = l.filter((x) => x.pron != null);
  const n = av.reduce((s, x) => s + x.w.length, 0);
  const med = (k) => (n ? Math.round(av.reduce((s, x) => s + (x[k] ?? 0) * x.w.length, 0) / n) : 0);
  b.textContent = 'Montando o resumo…';
  $('cfalar').disabled = b.disabled = true;
  let cs = [];
  let msg = '';
  try {
    const v = await askJson(
      me,
      'Você é o professor de inglês do aluno. ' +
        who() +
        ' Ele acabou de praticar uma conversa: ' +
        JSON.stringify(me.name) +
        '. Falas dele: ' +
        JSON.stringify(l.map((x) => x.t)).slice(0, 6000) +
        '. Frases corrigidas: ' +
        JSON.stringify(er) +
        '. Sons que falharam: ' +
        JSON.stringify(sons) +
        '. Responda só com JSON {"msg":"até 45 palavras em português, direto e gentil: o que ele fez bem, com um exemplo, e o erro mais importante","cards":[até 6 objetos {"en","pt","note"}]}. Os cartões são frases curtas em inglês certo, até 12 palavras, que treinam exatamente esses erros e palavras, começando pelos que mais se repetem. pt é a tradução natural e note é uma dica curta em português. Se não houve erro nenhum, cards é uma lista vazia.',
    );
    const have = new Set(cards.map((c) => words(c.en).join(' ')));
    cs =
      er.length || sons.length
        ? (Array.isArray(v?.cards) ? v.cards : [])
            .filter((c) => c && c.en && c.pt && !have.has(words(c.en).join(' ')))
            .slice(0, 6)
        : [];
    msg = String(v?.msg || '').slice(0, 600);
    await addCards(cs, 'conversa');
  } catch (e) {
    fechando = false;
    me.fim = 0;
    b.textContent = 'Terminar';
    drawTalk();
    return say(aiErr(e));
  }
  fechando = false;
  b.textContent = 'Terminar';
  const r = {
    at: Date.now(),
    name: me.name.slice(0, 200),
    sec: me.s || 0,
    turns: l.length,
    words: l.reduce((s, x) => s + words(x.t).length, 0),
    certas: l.filter((x) => x.ok).length,
    pron: med('pron'),
    flu: med('flu'),
    msg,
    cards: cs.map((c) => ({ en: String(c.en).slice(0, 300), pt: String(c.pt).slice(0, 300) })),
  };
  save(() => db.collection('talks').add(r));
  C = { ...me, end: r };
  keepC();
  if (view === 'conversa') {
    drawTalk();
    scrollTo(0, 0);
  }
};

/** Draws the result of a conversation. */
function drawEnd() {
  const r = C.end;
  $('cnum').innerHTML = [
    ...(r.sec ? [[MIN(r.sec), 'de ligação']] : []),
    [r.turns, r.turns === 1 ? 'fala' : 'falas'],
    [r.words, 'palavras em inglês'],
    [r.certas + ' de ' + r.turns, 'frases certas de primeira'],
    ...(r.pron
      ? [
          [r.pron + '%', 'de pronúncia'],
          [r.flu + '%', 'de fluência'],
        ]
      : []),
  ]
    .map(([n, x]) => `<div><b>${n}</b>${x}</div>`)
    .join('');
  $('cmsg').textContent = r.msg;
  $('crev').hidden = !r.cards.length;
  $('ccards').innerHTML = r.cards.length
    ? `<h3>${r.cards.length === 1 ? '1 cartão novo' : r.cards.length + ' cartões novos'} no baralho</h3>` +
      r.cards
        .map((c) => `<div class="box"><b lang="en">${esc(c.en)}</b><br><span class="mut">${esc(c.pt)}</span></div>`)
        .join('')
    : '<p>Nenhum erro para virar cartão desta vez.</p>';
}
$('cnova').onclick = () => {
  C = null;
  keepC();
  drawTalk();
  scrollTo(0, 0);
};
$('crev').onclick = () => {
  C = null;
  keepC();
  go('revisar', 'conversa');
};
