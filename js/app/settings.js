// Settings screen: level, AI provider, Azure and the MCP teacher.

$('tl').innerHTML = LV.map((l) => `<option value="${l}">${l}, ${LN[l].toLowerCase()}</option>`).join('');
$('slev').innerHTML = '<option value="">Ainda não sei</option>' + $('tl').innerHTML;

/** Draws the Settings screen. */
function drawSet() {
  $('slev').value = S.level || '';
  $('lim').value = S.limit;
  if (document.activeElement !== $('goal') && !$('goal').value) $('goal').value = S.goal || '';
  const k = self.claude?.local;
  $('kbox').hidden = !k;
  $('aist').textContent = k
    ? ''
    : sample
      ? 'O professor usa o Claude da sua conta. Aqui não precisa de chave de API.'
      : 'A IA não está disponível nesta tela.';
  if (k) drawAi();
  drawVoices();
  drawAz();
  drawTeacher();
}
$('slev').onchange = () => {
  S.level = $('slev').value;
  S.why = '';
  tlv = '';
  saveS();
};
$('retest').onclick = startTest;
$('lim').onchange = () => {
  S.limit = +$('lim').value;
  saveS();
  cur = null;
};
$('gform').onsubmit = (e) => {
  e.preventDefault();
  S.goal = $('goal').value.trim();
  saveS();
  say('Objetivo salvo.');
};
const AI = self.claude?.local?.ai;
let lists = {};

// Fills the list of models of the current provider.
function fillModels(l) {
  const m = AI.model();
  const g = [...new Set(l.map((x) => x.group || ''))].sort();
  const o = (x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`;
  $('amodel').innerHTML =
    (l.some((x) => x.id === m) || !m ? '' : o({ id: m, name: m })) +
    (g.length > 1
      ? g
          .map(
            (n) =>
              `<optgroup label="${esc(n)}">${l
                .filter((x) => x.group === n)
                .map(o)
                .join('')}</optgroup>`,
          )
          .join('')
      : l.map(o).join(''));
  $('amodel').value = m;
}

/** Draws the AI box: provider, key and model. */
function drawAi() {
  const id = AI.provider;
  const p = AI.all.find((x) => x.id === id);
  const on = AI.hasKey();
  if (!$('aprov').options.length)
    $('aprov').innerHTML = AI.all.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
  $('aprov').value = id;
  $('alink').href = p.keys;
  $('akey').placeholder = on ? 'Chave salva. Cole outra para trocar' : 'Cole sua chave aqui';
  $('orbox').hidden = !AI.canSignIn;
  $('mbox').hidden = !on;
  $('aist').textContent = on
    ? 'Professor ligado com ' + p.name + '.'
    : 'Conecte uma IA para ligar o professor. Sem ela, a revisão e a leitura continuam funcionando.';
  if (on) {
    fillModels(lists[id] || []);
    if (!lists[id]) {
      lists[id] = [];
      AI.models(id)
        .then((l) => {
          lists[id] = l;
          if (AI.provider === id) fillModels(l);
        })
        .catch((e) => {
          delete lists[id];
          if (view === 'ajustes') say(aiErr(e));
        });
    }
  }
}
if (AI) {
  $('aprov').onchange = () => {
    AI.use($('aprov').value);
    $('akey').value = '';
    drawAi();
  };
  $('kform').onsubmit = async (e) => {
    e.preventDefault();
    const k = $('akey').value.trim();
    if (!k) return $('akey').focus();
    const b = $('kgo');
    const id = $('aprov').value;
    b.disabled = true;
    b.textContent = 'Conferindo a chave…';
    try {
      lists[id] = await AI.connectKey(k, id);
      $('akey').value = '';
      say('Conectado. ' + lists[id].length + ' modelos disponíveis.');
    } catch (x) {
      say(aiErr(x));
    }
    b.disabled = false;
    b.textContent = 'Conectar';
    drawAi();
  };
  $('amodel').onchange = () => {
    AI.setModel($('amodel').value);
    say('Modelo trocado.');
  };
  $('kdel').onclick = () => {
    delete lists[AI.provider];
    AI.forget();
    say('Chave apagada deste aparelho.');
    drawAi();
  };
  $('ktest').onclick = async () => {
    const b = $('ktest');
    b.disabled = true;
    b.textContent = 'Testando…';
    try {
      await sample('Responda apenas: ok');
      say('Funcionou. O professor está pronto.');
    } catch (e) {
      say(aiErr(e));
    }
    b.disabled = false;
    b.textContent = 'Testar';
  };
  $('orbtn').onclick = () => AI.signIn().catch(() => say('Não consegui abrir o OpenRouter. Tente de novo.'));
  AI.returning?.then(
    (l) => {
      lists.openrouter = l;
      say('Conectado pelo OpenRouter. ' + l.length + ' modelos disponíveis.');
      if (view === 'ajustes') drawAi();
    },
    () => say('A conexão com o OpenRouter não foi concluída. Tente de novo.'),
  );
}

/* ---------- Azure: pronunciation scores and neural voices ---------- */
const azErr = (c) =>
  ({
    azure_key: 'O Azure recusou a chave. Confira se copiou a Chave 1 inteira e se a região é a do recurso.',
    azure_region: 'Não encontrei essa região. Use o nome curto que aparece no portal, como eastus.',
    azure_quota:
      'O limite do seu plano no Azure acabou ou há pedidos demais. Desligue em Ajustes para usar o reconhecimento comum.',
  })[c] || 'Não consegui falar com o Azure. Confira a internet e tente de novo.';
self.onAzureFail = (c) => say(azErr(c), 9000);

/** Draws the Azure box. */
function drawAz() {
  $('abox').hidden = !AZ;
  if (!AZ) return;
  $('azst').textContent = AZ.on
    ? 'Ligado. O app avalia o som de cada palavra. Uso neste aparelho este mês: ' +
      AZ.minutes +
      ' min, de 300 grátis no plano F0.'
    : AZ.saved
      ? 'Desligado. O app usa o reconhecimento comum, que só confere as palavras.'
      : 'O app passa a avaliar o som de cada palavra, não só se ela foi entendida.';
  $('azon').hidden = !AZ.saved;
  $('azturn').textContent = AZ.on ? 'Desligar' : 'Ligar';
  $('azkey').placeholder = AZ.saved ? 'Chave salva. Cole outra para trocar' : 'Cole sua chave aqui';
  if (document.activeElement !== $('azreg')) $('azreg').value = AZ.region;
  drawVoices();
}
if (AZ) {
  $('evp').textContent =
    'Com o Azure ligado, é a nota de pronúncia. Sem ele, é a porcentagem de palavras reconhecidas. O app só compara notas do mesmo tipo.';
  const redo = () => {
    drawAz();
    drawRecording();
  };
  $('azf').onsubmit = async (e) => {
    e.preventDefault();
    const k = $('azkey').value.trim();
    const b = $('azgo');
    if (!k) return $('azkey').focus();
    b.disabled = true;
    b.textContent = 'Conferindo a chave…';
    try {
      await AZ.connect(k, $('azreg').value.trim() || 'eastus');
      $('azkey').value = '';
      say('Conectado ao Azure. Fale um cartão para ver a nota.');
    } catch (x) {
      say(azErr(x?.code), 9000);
    }
    b.disabled = false;
    b.textContent = 'Conectar';
    redo();
  };
  $('aztest').onclick = async () => {
    const b = $('aztest');
    b.disabled = true;
    try {
      await AZ.test();
      say('Funcionou. A chave está valendo.');
    } catch (x) {
      say(azErr(x?.code), 9000);
    }
    b.disabled = false;
  };
  $('azturn').onclick = () => {
    AZ.turn(!AZ.on);
    redo();
  };
  $('azdel').onclick = () => {
    AZ.forget();
    say('Chave apagada deste aparelho.');
    redo();
  };
}

/* ---------- teacher in Claude or ChatGPT, through the MCP server ---------- */
const TE = self.claude?.local?.teacher;
let syncing = false;
let leaving = false;
function drawTeacher() {
  $('tbox').hidden = !TE;
  if (!TE) return;
  $('toff').hidden = TE.on;
  $('tlive').hidden = !TE.on;
  $('turl').value = TE.on ? TE.address : '';
}

/** Text summary of the progress for the MCP server. No recordings and no keys. */
function summary() {
  const now = Date.now();
  const cut = (s, n) =>
    String(s ?? '')
      .trim()
      .slice(0, n);
  let st = 0;
  for (let i = days[key(now)]?.n ? 0 : 1; days[key(plus(now, -i) + 36e5)]?.n; i++) st++;
  return {
    level: LV.includes(S.level) ? S.level : null,
    goal: cut(S.goal, 200),
    streakDays: st,
    cards: {
      total: cards.length,
      seen: cards.filter((c) => c.reps).length,
      mastered: cards.filter((c) => c.ivl >= 21).length,
      due: cards.filter((c) => c.reps && c.due <= now).length,
    },
    mistakes: cards
      .filter((c) => wrongTry(tries[c.id]?.at(-1)))
      .sort((a, b) => tries[b.id].at(-1).at - tries[a.id].at(-1).at)
      .slice(0, 20)
      .map((c) => ({
        expected: cut(c.en, 300),
        heard: cut(tries[c.id].at(-1).heard, 400),
        score: +tries[c.id].at(-1).score || 0,
      })),
    hardCards: cards
      .filter((c) => c.lapses || (c.reps && c.ease < 2.3))
      .slice(0, 20)
      .map((c) => cut(c.en, 300)),
    reading: Object.entries(reads)
      .filter(([id, x]) => x.length && texts.some((t) => t.id === id))
      .sort((a, b) => b[1].at(-1).at - a[1].at(-1).at)
      .slice(0, 5)
      .map(([id, x]) => ({
        title: cut(texts.find((t) => t.id === id).title, 120),
        score: +x.at(-1).score || 0,
        missedWords: (x.at(-1).miss || []).slice(0, 30).map((w) => cut(w, 60)),
      })),
    decks: ids()
      .slice(0, 60)
      .map((i) => ({ name: cut(nameOf(i), 60), cards: cards.filter((c) => deckOf(c) === i).length })),
    sentences: cards.slice(-150).map((c) => cut(c.en, 300)),
  };
}

/** Sends the summary and receives what the teacher created. */
async function sync(loud) {
  if (!TE?.on || !loaded || syncing || busy) return;
  syncing = true;
  try {
    const items = await TE.inbox();
    let nc = 0;
    let nt = 0;
    for (const it of items) {
      if (it.type === 'cards') {
        const d = slug(it.deck);
        if (!decks[d])
          await db.doc('decks/' + d).set({ name: String(it.deck).slice(0, 60), level: lvl(), created: Date.now() });
        for (const [i, c] of it.cards.entries()) {
          const ref = db.doc('cards/m-' + it.id + '-' + i);
          if ((await ref.get()).exists) continue;
          await ref.set({
            en: String(c.en).slice(0, 300),
            pt: String(c.pt).slice(0, 300),
            note: String(c.note || '').slice(0, 300),
            deck: d,
            created: Date.now() + i,
            reps: 0,
          });
          nc++;
        }
      }
      if (it.type === 'text') {
        const ref = db.doc('texts/m-' + it.id);
        if (!(await ref.get()).exists) {
          await ref.set({
            title: String(it.title).slice(0, 120),
            level: LV.includes(it.level) ? it.level : lvl(),
            body: String(it.body).slice(0, 9000),
            created: Date.now(),
          });
          nt++;
        }
      }
      await TE.received([it.id]);
    }
    await TE.send(summary());
    const got = [nc && (nc === 1 ? '1 cartão' : nc + ' cartões'), nt && (nt === 1 ? '1 texto' : nt + ' textos')]
      .filter(Boolean)
      .join(' e ');
    if (got) say('Seu professor mandou ' + got + '.');
    else if (loud) say('Tudo em dia. Nada novo por enquanto.');
  } catch (e) {
    if (leaving);
    else if (e?.code === 'gone') {
      TE.forget();
      drawTeacher();
      say('Sua conexão com o professor expirou. Crie outra em Ajustes.');
    } else if (loud)
      say(
        e?.code === 'rate_limited'
          ? 'Muitos pedidos seguidos. Tente daqui a pouco.'
          : 'Não consegui falar com o servidor. Tente de novo.',
      );
  }
  syncing = false;
}
if (TE) {
  $('ton').onclick = async () => {
    const b = $('ton');
    b.disabled = true;
    b.textContent = 'Criando…';
    try {
      await TE.connect();
      drawTeacher();
      await sync();
      say('Conexão criada. Agora copie o endereço.');
    } catch (e) {
      say(
        e?.code === 'rate_limited'
          ? 'Muitas conexões criadas. Tente daqui a uma hora.'
          : 'Não consegui falar com o servidor. Tente de novo.',
      );
    }
    b.disabled = false;
    b.textContent = 'Criar minha conexão';
  };
  $('tcopy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(TE.address);
      say('Endereço copiado.');
    } catch {
      $('turl').focus();
      $('turl').select();
      say('Selecionei o endereço. Copie por aqui.');
    }
  };
  $('tsync').onclick = () => sync(true);
  $('tdel').onclick = async () => {
    leaving = true;
    try {
      await TE.disconnect();
      say('Desconectado. O resumo foi apagado do servidor.');
    } catch {
      say('Não consegui apagar agora. Tente de novo com internet.');
    }
    leaving = false;
    drawTeacher();
  };
  setInterval(() => {
    if (document.visibilityState === 'visible') sync();
  }, 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') sync();
  });
  setTimeout(sync, 4000);
}
