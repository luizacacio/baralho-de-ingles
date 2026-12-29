// Today screen, and the tutor that studies recent mistakes.

/** Draws the Today screen. */
function drawHoje() {
  if (!loaded) return;
  const n = queue(
    cards.filter((c) => !decks[deckOf(c)]?.off),
    Date.now(),
    newLeft(),
  ).length;
  const k = key(Date.now());
  const d = days[k]?.n || 0;
  $('due').textContent = n;
  $('dueT').textContent = n
    ? (n === 1 ? 'cartão' : 'cartões') + ' para hoje, cerca de ' + Math.max(1, Math.ceil(n / 2)) + ' min'
    : d
      ? 'Tudo revisado. Bom trabalho.'
      : 'Nenhum cartão para agora';
  $('go').textContent = n ? (d ? 'Continuar revisão' : 'Começar revisão') : 'Aprender palavras novas';
  const g = nowGroup();
  $('lvl').innerHTML = !S.level
    ? '<p style="font-size:22px;font-weight:800;line-height:1.2">Descubra seu nível</p><p>Umas dez perguntas. O professor escolhe palavras e textos a partir do resultado.</p><button class="main" data-a="teste">Fazer o teste</button>'
    : `<div class="row"><b class="l">${lvl()}</b><span>${LN[lvl()]}</span></div>` +
      (g
        ? `<p><b>${esc(g.name)}</b><br><span class="mut">${g.n ? g.k + ' de ' + g.n + ' fixados' : 'Próximo grupo da trilha'}</span></p><div class="track"><i style="width:${g.pc}%"></i></div><button style="margin-top:14px" data-a="grupo">${g.n ? 'Estudar este grupo' : 'Abrir grupo'}</button>`
        : lvl() === 'C2'
          ? '<p>Você completou a trilha inteira.</p>'
          : '<p>Você completou a trilha deste nível.</p><button class="main" data-a="subir">Subir para ' +
            LV[LV.indexOf(lvl()) + 1] +
            '</button>');
  const fal = Object.values(tries)
    .flat()
    .filter((t) => key(t.at) === k).length;
  const lid = texts.filter((t) => t.read && key(t.read) === k).length;
  const conv = talks.filter((t) => key(t.at) === k).length;
  $('steps').innerHTML = [
    ['revisar', 'Revisar', d ? d + (d === 1 ? ' cartão feito' : ' cartões feitos') : 'Ainda não começou'],
    ['revisar', 'Falar', fal ? fal + (fal === 1 ? ' frase falada' : ' frases faladas') : 'Fale pelo menos uma frase'],
    [
      'conversa',
      'Conversar',
      conv ? conv + (conv === 1 ? ' conversa feita' : ' conversas feitas') : 'Fale com o professor',
    ],
    ['ler', 'Ler', lid ? lid + (lid === 1 ? ' texto lido' : ' textos lidos') : 'Leia um texto curto'],
  ]
    .map(([h, t, s]) => `<a class="box" href="#${h}"><b>${t}</b><span class="mut">${s}</span></a>`)
    .join('');
  $('coach').textContent =
    coach?.msg || 'Depois da revisão, eu olho o que você errou e coloco cartões de reforço no baralho.';
  $('cbtn').hidden = !sample;
}
$('go').onclick = () => {
  if (+$('due').textContent) return go('revisar', '');
  const g = nowGroup();
  if (!S.level) return go('teste');
  g && !g.n ? startGroup(g.id, $('go')) : go('baralho');
};
$('lvl').onclick = (e) => {
  const a = e.target.dataset.a;
  if (a === 'teste') startTest();
  if (a === 'grupo') startGroup(nowGroup().id, e.target);
  if (a === 'subir') {
    S.level = LV[LV.indexOf(lvl()) + 1];
    tlv = '';
    saveS();
    say('Agora você está no ' + S.level + '. Os próximos cartões e textos já vêm nesse nível.');
    drawHoje();
  }
};

/** The tutor looks for a pattern in recent mistakes and adds reinforcement cards. */
async function teach(btn, auto) {
  const er = cards
    .filter((c) => wrongTry(tries[c.id]?.at(-1)))
    .map((c) => ({
      certo: c.en,
      ouvido: tries[c.id].at(-1).heard,
      ...(tries[c.id].at(-1).som ? { sons: tries[c.id].at(-1).som } : {}),
    }))
    .slice(-12);
  const hd = cards
    .filter((c) => c.lapses || (c.reps && c.ease < 2.3))
    .map((c) => c.en)
    .slice(0, 10);
  if (!er.length && !hd.length) {
    if (!auto) say('Ainda não tenho erros seus para analisar. Fale algumas frases primeiro.');
    return;
  }
  if (!sample || working) return;
  working = true;
  btn.disabled = true;
  $('coach').textContent = 'Analisando suas tentativas…';
  try {
    const v = await sample.json(
      'Você é o professor de inglês do aluno. ' +
        who() +
        ' Falas recentes, com a frase certa e o que o reconhecimento de voz ouviu (pode ter falhas do próprio reconhecimento): ' +
        JSON.stringify(er) +
        '. Cartões que ele erra: ' +
        JSON.stringify(hd) +
        '. Responda só com JSON {"msg":"até 45 palavras em português, direto e gentil: o padrão de erro mais importante e o que treinar","cards":[4 objetos {"en","pt","note"} com frases novas e curtas que treinam exatamente esses erros]}',
      { cache: false },
    );
    const l = (Array.isArray(v?.cards) ? v.cards : []).filter((c) => c && c.en && c.pt).slice(0, 4);
    await addCards(l, 'reforco');
    coach = { msg: String(v.msg || '').slice(0, 600), day: key(Date.now()) };
    const o = { ...coach };
    save(() => db.doc('settings/coach').set(o));
    say(
      l.length === 1 ? '1 cartão de reforço entrou no baralho.' : l.length + ' cartões de reforço entraram no baralho.',
    );
  } catch (e) {
    if (!auto) say(aiErr(e));
  } finally {
    working = false;
    btn.disabled = false;
    draw();
    $('coach').textContent =
      coach?.msg || 'Depois da revisão, eu olho o que você errou e coloco cartões de reforço no baralho.';
  }
}
$('cbtn').onclick = () => teach($('cbtn'));
