// Conversation screen, and the turn-by-turn mode, which works with any AI provider.

const CEN = [
  [
    'Entrevista de emprego',
    'Perguntas de recrutador sobre você e sua experiência.',
    'um recrutador que entrevista o aluno para uma vaga ligada ao objetivo dele',
  ],
  [
    'Reunião com a equipe',
    'Conte o que fez, o que falta e o que atrapalha.',
    'um colega que conduz a reunião diária da equipe de TI',
  ],
  [
    'Chamado de suporte',
    'Descubra o problema do usuário e explique a solução.',
    'um usuário com um problema no computador, e o aluno é o técnico de suporte que atende',
  ],
  ['Conversa do dia a dia', 'Fim de semana, comida, família, planos.', 'um amigo que puxa assunto sobre o dia a dia'],
  [
    'Restaurante e compras',
    'Peça, pergunte o preço, resolva um engano.',
    'o garçom de um restaurante, e o aluno é o cliente',
  ],
  ['Viagem', 'Aeroporto, hotel e caminho.', 'o recepcionista de um hotel no exterior, e o aluno acabou de chegar'],
];

// C: the conversation in progress. C.l holds the turns: { me: 1, t, fix, tip, w, pron } from the learner
// and { t, pt, hints } from the teacher. C.live marks a live call, and C.end holds the result.
// auto: hands-free microphone. ligado: call screen instead of the transcript. sugs: hints on screen.
// lst: state of the live call. dito and vivo: what the teacher and the learner are saying right now.
let C = null;
let thinking = false;
let auto = true;
let falando = false;
let fechando = false;
let vivo = '';
let ligado = true;
let sugs = true;
let lst = 'closed';
let dito = '';
let pausa = false;
try {
  auto = localStorage.auto !== '0';
  ligado = localStorage.ligacao !== '0';
  sugs = localStorage.sugs !== '0';
  C = JSON.parse(localStorage.conversa || 'null');
} catch {}
const keepC = () =>
  keep('conversa', C && !C.end ? JSON.stringify(C, (k, v) => (k === 'clip' || k === 'fim' ? undefined : v)) : 'null');
const eu = () => C.l.filter((x) => x.me);
const ult = () => C?.l.at(-1);

// Hints of what to say after a turn of the teacher.
const hintsOf = (u) => u?.hints || (u?.hint ? [{ en: u.hint, pt: '' }] : []);

// Whether there is an AI to talk to.
const aiReady = () => !!sample && (!AI || AI.hasKey());
$('cens').innerHTML = CEN.map(
  ([t, d], i) => `<button data-i="${i}"><b>${t}</b><span class="mut">${d}</span></button>`,
).join('');
$('cens').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) startTalk(CEN[b.dataset.i][0], CEN[b.dataset.i][2]);
};
$('ctf').onsubmit = (e) => {
  e.preventDefault();
  const t = $('ctema').value.trim();
  if (!t) return $('ctema').focus();
  startTalk(t, 'a outra pessoa nesta situação escolhida pelo aluno: ' + JSON.stringify(t));
};

/** Starts a conversation. With a Google key it is a live call, otherwise turn by turn. */
function startTalk(name, role) {
  const live = LIVE?.ready();
  if (live) setCallMode(true);
  if (!live && !aiReady()) return say('Conecte uma IA em Ajustes para conversar.');
  if (thinking) return;
  C = { name, role, at: Date.now(), l: [] };
  if (ligado) auto = true;
  if (live) {
    C.live = 1;
    $('ctxt').value = '';
    keepC();
    startCall();
    drawTalk();
    scrollTo(0, 0);
    return;
  }
  $('ctxt').value = '';
  keepC();
  drawTalk();
  scrollTo(0, 0);
  reply();
}

/** Draws the conversation: choice of situation, transcript or result. */
function drawTalk() {
  const viva = !!C && !C.end;
  $('cini').hidden = !!C;
  $('cviva').hidden = !viva;
  $('cres').hidden = !C?.end;
  drawCall();
  if (!C) {
    $('cvivo').hidden = !LIVE || LIVE.ready();
    $('cpag').hidden = !LIVE?.ready() || LIVE.provider !== 'openai';
    const a = $('cav');
    a.hidden = (aiReady() || LIVE) && (!AZ || AZ.on);
    a.innerHTML =
      (!aiReady() && !LIVE
        ? 'Para conversar, conecte uma IA com a sua chave.'
        : 'Sem o Azure, eu corrijo as frases, mas não avalio o som.') +
      ' <a href="#ajustes" style="color:var(--blue)">Abrir Ajustes</a>';
    $('cant').hidden = !talks.length;
    $('clist').innerHTML = talks
      .slice(0, 8)
      .map(
        (t) =>
          `<div class="box"><b>${esc(t.name)}</b> <span class="mut small">${new Date(t.at).toLocaleDateString('pt-BR')} · ${t.turns === 1 ? '1 fala' : t.turns + ' falas'}${t.pron ? ' · pronúncia ' + t.pron + '%' : ''}</span><p>${esc(t.msg)}</p></div>`,
      )
      .join('');
    return;
  }
  if (!viva) return drawEnd();
  $('cviva').hidden = ligado;
  $('ctit').textContent = C.name;
  $('cauto').textContent = 'Microfone automático: ' + (auto ? 'ligado' : 'desligado');
  $('cauto').hidden = $('cfalar').hidden = !canTalk() || !!C.live;
  $('cdb').hidden = !!C.live;
  const u = ult();
  const wait = C.live ? fechando || !LIVE?.on : thinking || fechando || !u || u.me;
  $('cfalar').disabled = $('cform').lastElementChild.disabled = wait;
  $('cfim').disabled = fechando;
  $('cdb').disabled = wait || !hintsOf(u).length;
  if (wait) $('cdica').hidden = true;
  $('clog').innerHTML =
    C.l
      .map((x, i) =>
        x.me
          ? learnerBubble(x, i)
          : C.live
            ? `<div class="fala prof"><p class="t" lang="en">${esc(x.t)}</p>${x.pt ? `<p class="mut">${esc(x.pt)}</p>` : ''}</div>`
            : `<div class="fala prof"><p class="t" lang="en">${esc(x.t)}</p>${x.open ? `<p class="mut">${esc(x.pt)}</p>` : ''}<div class="row"><button data-a="ouvir" data-i="${i}">Ouvir</button><button data-a="devagar" data-i="${i}">Devagar</button>${x.pt ? `<button data-a="pt" data-i="${i}">${x.open ? 'Esconder' : 'Traduzir'}</button>` : ''}</div></div>`,
      )
      .join('') +
    (C.live
      ? ''
      : thinking
        ? '<div class="fala prof"><p class="t">Pensando…</p></div>'
        : !u || u.me
          ? '<div class="fala prof"><p class="t">Não consegui responder.</p><div class="row"><button data-a="denovo">Tentar de novo</button></div></div>'
          : '');
}

// One turn of the learner in the transcript, with its corrections.
function learnerBubble(x, i) {
  return (
    `<div class="fala eu"><p class="t" lang="en">${x.w ? x.w.map(([w, m]) => (m ? `<span class="bad">${esc(w)}</span>` : esc(w))).join(' ') : esc(x.t)}</p>` +
    (x.pron != null
      ? `<p class="small">Pronúncia: ${x.pron}%${x.w
          .filter((w) => w[1])
          .slice(0, 4)
          .map((w) => ' · ' + esc(w[0] + ': ' + w[1]))
          .join('')}</p>`
      : '') +
    (x.fix
      ? `<p class="certo" lang="en">${esc(x.fix)}</p>${x.tip ? `<p class="small">${esc(x.tip)}</p>` : ''}`
      : x.ok
        ? '<p class="small">Frase certa.</p>'
        : '') +
    (x.rep ? `<p class="small"><b>${esc(x.rep)}</b></p>` : '') +
    ((x.fix || x.clip) && !C.live
      ? `<div class="row">${x.fix ? `<button data-a="fix" data-i="${i}">Ouvir a certa</button>${canTalk() ? `<button data-a="rep" data-i="${i}">Repetir a certa</button>` : ''}` : ''}${x.clip ? `<button data-a="voz" data-i="${i}">Ouvir minha voz</button>` : ''}</div>`
      : '') +
    '</div>'
  );
}
const fim = () => {
  if (view === 'conversa' && !ligado)
    $('clog').lastElementChild?.scrollIntoView({
      block: 'center',
      behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth',
    });
};
const voz = () => ({ A1: 0.8, A2: 0.88, B1: 0.95 })[lvl()] || 1;

/** Turn-by-turn mode: one request corrects the last turn and brings the answer and the hints. */
async function reply() {
  if (thinking || !C) return;
  const me = C;
  const x = ult()?.me ? ult() : null;
  thinking = true;
  drawTalk();
  fim();
  const hist = C.l
    .slice(-13, x ? -1 : undefined)
    .map((m) => (m.me ? 'Aluno: ' : 'Você: ') + (m.fix || m.t))
    .join('\n');
  const sons = x?.w?.filter((w) => w[1]).map((w) => w[0] + ': ' + w[1]) || [];
  const ask =
    'Você conversa em inglês, por voz, com um aluno, e também corrige o inglês dele. ' +
    who() +
    '\nSeu papel na conversa: ' +
    C.role +
    '.\n' +
    (x
      ? 'Conversa até agora:\n' +
        hist +
        '\nO aluno acabou de dizer: ' +
        JSON.stringify(x.t) +
        (x.typed
          ? '.'
          : ' (veio do reconhecimento de voz, sem pontuação e talvez com alguma palavra trocada por outra de som parecido).') +
        (sons.length ? ' Sons que falharam: ' + JSON.stringify(sons) + '.' : '')
      : 'Comece a conversa: cumprimente e faça a primeira pergunta.') +
    '\nResponda só com um objeto JSON {"fix":"","tip":"","reply":"","pt":"","hints":[]}.\n' +
    (x
      ? 'fix: a fala do aluno em inglês correto e natural, com o mínimo de mudança e o mesmo sentido. Deixe vazio se já estava certa. Não corrija pontuação, maiúsculas nem estilo.\ntip: se houve correção, o motivo em português simples, até 20 palavras. Se a palavra estranha parecer falha do reconhecimento, diga isso.\n'
      : 'fix e tip: vazios.\n') +
    'reply: sua próxima fala em inglês, no papel, reagindo de verdade ao que ele disse e terminando com uma só pergunta. É uma ligação: soe como gente, com contrações e reações curtas. No máximo ' +
    ({ A1: 14, A2: 20, B1: 28 }[lvl()] || 40) +
    ' palavras, com vocabulário do nível dele. Não corrija o aluno aqui.\npt: tradução natural de reply em português do Brasil.\nhints: 3 sugestões {"en","pt"} do que ele pode responder agora, no nível dele e coerentes com o que ele já contou: uma bem curta, uma mais completa e um começo de frase terminado em … para ele completar com algo dele. pt é a tradução.';
  try {
    let v;
    try {
      v = await sample.json(ask, { cache: false });
    } catch (e) {
      if (e?.code !== 'invalid_json') throw e;
      v = await sample.json(ask, { cache: false });
    }
    if (Array.isArray(v)) v = v[0];
    if (!v?.reply) throw {};
    if (C !== me || me.fim) return;
    const cut = (s, n) =>
      String(s ?? '')
        .trim()
        .slice(0, n);
    if (x) {
      const f = cut(v.fix, 600);
      if (f && words(f).join(' ') !== words(x.t).join(' ')) {
        x.fix = f;
        x.tip = cut(v.tip, 300);
      } else x.ok = 1;
    }
    me.l.push({
      t: cut(v.reply, 600),
      pt: cut(v.pt, 700),
      hints: (Array.isArray(v.hints) ? v.hints : [])
        .filter((h) => h?.en)
        .slice(0, 3)
        .map((h) => ({ en: cut(h.en, 200), pt: cut(h.pt, 240) })),
    });
  } catch (e) {
    if (C === me && !me.fim) say(aiErr(e));
  } finally {
    thinking = false;
    if (view === 'conversa' && !me.fim) drawTalk();
  }
  if (C === me && !me.fim && !ult()?.me && ult() && view === 'conversa') {
    fim();
    sayTurn(ult().t);
  }
}

/** The teacher speaks and, at the end, the microphone opens by itself. */
async function sayTurn(t) {
  hush();
  const v = vez;
  const me = C;
  falando = true;
  drawCall();
  await speak(t, voz());
  if (vez === v) {
    falando = false;
    drawCall();
  }
  await new Promise((r) => setTimeout(r, 250));
  if (
    auto &&
    canTalk() &&
    vez === v &&
    C === me &&
    !me.end &&
    !busy &&
    !thinking &&
    view === 'conversa' &&
    !document.hidden &&
    !ult()?.me &&
    !$('ctxt').value &&
    document.activeElement !== $('ctxt')
  )
    listenTurn();
}

/** Turn-by-turn mode: listens to one answer of the learner. */
function listenTurn() {
  const me = C;
  let b = null;
  vivo = '';
  listen({
    btn: $('cfalar'),
    quiet: 3500,
    rec: true,
    ref: '',
    stop: 'Pronto',
    live: (t) => {
      if (!b) {
        b = document.createElement('div');
        b.className = 'fala eu';
        b.innerHTML = '<p class="t" lang="en"></p>';
        $('clog').append(b);
        fim();
      }
      b.firstChild.textContent = t;
      vivo = t;
      drawCall();
    },
    done: async (t) => {
      const az = azHeard();
      const clip = await stopRec();
      if (C !== me || me.end) return;
      if (view !== 'conversa') return;
      if (me.fim) return;
      if (!t) {
        b?.remove();
        drawCall();
        if (ligado && auto && !me.sil) {
          me.sil = 1;
          return setTimeout(() => {
            if (
              C === me &&
              !me.fim &&
              auto &&
              !busy &&
              !falando &&
              !thinking &&
              view === 'conversa' &&
              !document.hidden
            )
              listenTurn();
          }, 400);
        }
        return say(
          ligado
            ? 'Não ouvi nada. Toque no círculo quando quiser responder.'
            : 'Não ouvi nada. Toque em Falar quando quiser responder.',
        );
      }
      me.sil = 0;
      push({
        t: t.slice(0, 1500),
        ...(az
          ? {
              w: az.map((x) => [x.w, x.acc < LOW ? soundOf(x) : '']),
              pron: Math.round(az.reduce((s, x) => s + x.acc, 0) / az.length),
              flu: AZ.fluency,
            }
          : {}),
        ...(clip ? { clip } : {}),
      });
    },
  });
}
function push(x) {
  C.l.push({ me: 1, ...x });
  keepC();
  reply().then(keepC);
}
$('cfalar').onclick = () => {
  if (busy) return dic.stop().catch(() => {});
  listenTurn();
};
$('cform').onsubmit = (e) => {
  e.preventDefault();
  const t = $('ctxt').value.trim();
  if (C?.live) {
    if (t && LIVE.on) {
      $('ctxt').value = '';
      C.l.push({ me: 1, t, typed: 1 });
      LIVE.text(t);
      keepC();
      drawTalk();
      fim();
    }
    return;
  }
  if (!t || thinking || busy || ult()?.me) return;
  hush();
  $('ctxt').value = '';
  push({ t, typed: 1 });
};
