// Translation of a tapped word, and the words marked to become cards.

let tipN = -1;
const glossing = {};
const READY = new Set([
  'a1-first-day',
  'a2-broken-printer',
  'b1-job-interview',
  'b2-night-shift',
  'invisible-architecture',
]); // the built-in dictionary already covers these texts
const wkey = (w) => w.toLowerCase().replace(/’/g, "'");
const aiOn = () => sample && (!self.claude?.local || self.claude.local.hasKey());

// From the text, if the AI already translated it. Otherwise, from the built-in dictionary.
const trans = (t, x) => (x.w === 'IT' ? 'TI' : t.gloss?.[wkey(x.w)] || DICT[wkey(x.w)] || '');

/** Translates every missing word of a text in one request, and saves the result with the text. */
function gloss(t) {
  if (!aiOn()) return Promise.resolve();
  const need = [
    ...new Set(
      tokens(t.body)
        .filter(
          (x) => !x.name && /\p{L}/u.test(x.w) && (READY.has(t.id) ? !trans(t, x) : !(wkey(x.w) in (t.gloss || {}))),
        )
        .map((x) => wkey(x.w)),
    ),
  ].slice(0, 400);
  if (!need.length) return Promise.resolve();
  return (glossing[t.id] ??= (async () => {
    try {
      const v = await sample.json(
        'Texto em inglês: ' +
          JSON.stringify(t.body) +
          '\nTraduza para o português do Brasil cada item desta lista, com o sentido que tem no texto, em até 4 palavras. Se fizer parte de uma expressão, dê o sentido da expressão. Responda só com um objeto JSON {"palavra":"tradução"}, com as chaves exatamente como na lista: ' +
          JSON.stringify(need),
      );
      const g = { ...t.gloss };
      for (const k of need) g[k] = typeof v?.[k] === 'string' ? v[k].trim().slice(0, 80) : ''; // empty: do not ask again
      if (!Object.values(g).some(Boolean)) throw { code: 'invalid_json' };
      const c = texts.find((x) => x.id === t.id);
      if (c) c.gloss = g;
      t.gloss = g;
      save(() => db.doc('texts/' + t.id).update({ gloss: g }));
    } finally {
      delete glossing[t.id];
    }
  })());
}

// The bubble above a word.
function tip(s) {
  const b = $('text').children[tipN];
  $('tip').hidden = !s || !b;
  if (!s || !b) return;
  $('tip').textContent = s;
  const box = $('tbody').getBoundingClientRect();
  const w = b.getBoundingClientRect();
  const p = $('tip');
  p.style.left =
    Math.max(8, Math.min(w.left - box.left + w.width / 2 - p.offsetWidth / 2, box.width - p.offsetWidth - 12)) + 'px';
  p.style.top = w.top - box.top - p.offsetHeight - 6 + 'px';
}

/** Shows the translation of a word, asking the AI when the dictionary lacks it. */
async function translate(n) {
  const t = text();
  const x = toks[n];
  tipN = n;
  let s = trans(t, x);
  if (s) return tip(x.w + ' = ' + s);
  if (x.name) return tip(x.w + ': nome próprio');
  if (!aiOn()) return tip('Conecte uma IA em Ajustes para traduzir');
  tip('Traduzindo…');
  try {
    await gloss(t);
    s = trans(text() || t, x);
  } catch (e) {
    if (tipN === n) {
      tip('');
      say(aiErr(e));
    }
    return;
  }
  drawMarks();
  if (tipN === n && tid === t.id) tip(s ? x.w + ' = ' + s : 'Sem tradução para “' + x.w + '”');
}

/* ---------- marked words, which become cards ---------- */
function drawMarks() {
  const w = picked();
  $('text')
    .querySelectorAll('b')
    .forEach((b, i) => b.classList.toggle('mk', marks.has(i)));
  $('rmiss')
    .querySelectorAll('button')
    .forEach((b) => {
      const n = +b.dataset.n;
      const on = marks.has(n);
      b.classList.toggle('mk', on);
      b.querySelector('i').textContent =
        on && toks[n] && text() && trans(text(), toks[n]) ? ' = ' + trans(text(), toks[n]) : '';
    });
  $('tadd').hidden = !w.length || busy;
  if (!working)
    $('tadd').textContent = w.length === 1 ? 'Adicionar “' + w[0].w + '”' : 'Adicionar ' + w.length + ' palavras';
}

// The same word marked twice becomes a single card.
const picked = () => [
  ...new Map(
    [...marks]
      .sort((a, b) => a - b)
      .filter((n) => toks[n])
      .map((n) => [toks[n].w.toLowerCase(), toks[n]]),
  ).values(),
];

/** Marks or unmarks a word for the cards. */
function mark(n, quiet) {
  if (marks.has(n)) {
    marks.delete(n);
    if (tipN === n) tip('');
  } else {
    marks.add(n);
    if (!quiet) speak(toks[n].w, 0.85);
    translate(n);
  }
  drawMarks();
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('#text b,#rmiss button')) tip('');
});
addEventListener('resize', () => tip(''));
$('text').onclick = (e) => {
  const b = e.target.closest('b');
  if (b) mark(+b.dataset.n, busy || reading);
};
$('tadd').onclick = async () => {
  const w = picked();
  const body = text().body;
  const L = lines(body);
  const ctx = (t) => L.findLast((x) => x.at <= t.i) || L[0];
  if (!w.length) return;
  if (w.length > 15) return say('Escolha até 15 palavras por vez.');
  let n = 0;
  if (aiOn())
    n = await newCards(
      $('tadd'),
      'O aluno leu um texto e marcou palavras que não entendeu. Crie ' +
        w.length +
        ' cartões, exatamente um para cada, com o sentido que a palavra tem na frase do texto: ' +
        JSON.stringify(w.map((t) => ({ palavra: t.w, frase: ctx(t).text.slice(0, 300) }))) +
        '. Cada frase do cartão é curta, nova e usa a palavra. A dica começa com a tradução da palavra.',
      w.length,
      'leitura',
    );
  else {
    // without AI: the sentence of the text itself, with the word hidden
    const l = w
      .map((t) => {
        const x = ctx(t);
        const p = t.i - x.at;
        return {
          en: x.text.slice(0, 300),
          pt:
            'Complete: ' +
            x.text.slice(0, p) +
            '____' +
            (trans(text(), t) ? ' (' + trans(text(), t).split(';')[0] + ')' : '') +
            x.text.slice(p + t.w.length),
          note:
            'A palavra é “' + t.w + '”' + (trans(text(), t) ? ', que aqui quer dizer: ' + trans(text(), t) : '') + '.',
        };
      })
      .filter((c) => !cards.some((k) => k.en === c.en && k.note === c.note));
    try {
      await addCards(l, 'leitura');
      n = l.length || w.length;
    } catch {
      say('Não consegui salvar. Tente de novo.');
    }
  }
  if (n) {
    marks.clear();
    say(
      (n === 1 ? '1 cartão entrou' : n + ' cartões entraram') +
        ' em Palavras dos textos.' +
        (aiOn() || w.every((t) => trans(text(), t)) ? '' : ' Conecte uma IA em Ajustes para ter a tradução.'),
    );
  }
  drawMarks();
};
