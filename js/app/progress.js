// Progress screen: totals, last 14 days, first and latest attempt of each sentence.

/** Draws the Progress screen. */
function drawEvo() {
  const now = Date.now();
  const D = Array.from({ length: 14 }, (_, i) => {
    const t = plus(now, i - 13) + 36e5;
    return { n: days[key(t)]?.n || 0, d: new Date(t).getDate() };
  });
  let st = 0;
  for (let i = days[key(now)]?.n ? 0 : 1; days[key(plus(now, -i) + 36e5)]?.n; i++) st++;
  $('nums').innerHTML = [
    [cards.length, 'cartões'],
    [cards.filter((c) => c.reps).length, 'já vistos'],
    [cards.filter((c) => c.ivl >= 21).length, 'dominados (21 dias ou mais)'],
    [st, st === 1 ? 'dia seguido' : 'dias seguidos'],
  ]
    .map(([n, t]) => `<div><b>${n}</b>${t}</div>`)
    .join('');
  const mx = Math.max(1, ...D.map((d) => d.n));
  $('days').innerHTML = D.map(
    (d) => `<div>${d.n || ''}<i style="height:${d.n ? Math.max(4, (100 * d.n) / mx) : 2}px"></i>${d.d}</div>`,
  ).join('');
  const l = cards
    .filter((c) => tries[c.id]?.length)
    .sort((a, b) => tries[b.id].at(-1).at - tries[a.id].at(-1).at)
    .slice(0, 30);
  $('evs').innerHTML =
    l
      .map((c) => {
        const t = same(tries[c.id]);
        const row = (n, s) =>
          `<div class="bar"><span>${n}</span><i style="width:${Math.max(2, +s || 0)}%"></i><span>${+s || 0}%</span></div>`;
        return `<div class="ev"><b>${esc(c.en)}</b>${row('Primeira', t[0].score)}${row('Última', t.at(-1).score)}<div class="row" style="margin-top:8px"><button data-c="${esc(c.id)}" data-i="0">Ouvir a primeira</button><button data-c="${esc(c.id)}" data-i="-1">Ouvir a última</button></div></div>`;
      })
      .join('') || '<p>Fale algumas frases em Revisar e sua evolução aparece aqui.</p>';
}
$('evs').onclick = async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b._on) return stopClip();
  const c = (await getClips(b.dataset.c)).at(+b.dataset.i);
  c ? playClip(c, b) : say('Essa frase foi falada sem gravação ligada.');
};

/** Draws the ladder of levels. */
function drawLadder() {
  const i = LV.indexOf(S.level);
  $('ladder').innerHTML = LV.map((l, j) => `<div class="${j < i ? 'ok' : j === i ? 'me' : ''}">${l}</div>`).join('');
  $('lnote').textContent =
    i < 0 ? 'Faça o teste de nível em Hoje para começar.' : LN[S.level] + (S.why ? '. ' + S.why : '');
}
