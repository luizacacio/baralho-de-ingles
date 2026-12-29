// Level test: three questions per level, until two are wrong. Then a free answer that the AI evaluates.

function startTest() {
  T = { i: 0, ok: 0, log: [] };
  go('teste');
}
let opts = [];

/** Draws the current question of the level test, or its result. */
function drawTest() {
  if (!T) T = { i: 0, ok: 0, log: [] };
  const fim = T.end;
  $('tq').hidden = !!fim;
  $('prod').hidden = !fim || !!T.res;
  $('tres').hidden = !T.res;
  $('tpb').style.width = (T.res ? 100 : fim ? 90 : T.i * 5) + '%';
  $('ptalk').hidden = !canTalk();
  if (T.res) {
    $('tres').innerHTML =
      `<p style="font-size:84px;font-weight:800;line-height:1;margin-top:24px">${esc(T.res)}</p><p style="font-size:22px;font-weight:700">${LN[T.res]}</p><p>${esc(S.why || '')}</p><p>Você vai estudar nesse nível. Palavras e textos já se ajustam.</p><div class="row"><button class="main" data-a="1">Abrir minha trilha</button></div>`;
    return;
  }
  if (fim) return;
  const q = BANK[T.i];
  opts = [1, 2, 3].sort(() => Math.random() - 0.5);
  $('tq').innerHTML =
    `<p style="font-size:28px;font-weight:800;line-height:1.25;margin-top:24px">${esc(q[0])}</p>` +
    opts.map((o) => `<button data-o="${o}">${esc(q[o])}</button>`).join('') +
    '<button class="ghost" data-o="0">Não sei</button>';
}
$('tq').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const r = b.dataset.o === '1';
  T.log.push([BANK[T.i][0], r]);
  T.ok += r;
  T.i++;
  if (T.i % 3 === 0) {
    const L = T.i / 3 - 1;
    if (T.ok < 2 || L === 5) T.end = LV[L];
    else T.ok = 0;
  }
  drawTest();
};
const setLevel = (l, why) => {
  S.level = l;
  S.why = why;
  tlv = '';
  saveS();
  T.res = l;
  drawTest();
};
$('pskip').onclick = () => setLevel(T.end, 'Definido pelas perguntas de gramática e vocabulário.');
$('ptalk').onclick = () => {
  const b = busy ? '' : $('ptxt').value.trim();
  listen({
    btn: $('ptalk'),
    quiet: 5000,
    live: (t) => ($('ptxt').value = (b + ' ' + t).trim()),
    done: (t) => ($('ptxt').value = (b + ' ' + t).trim()),
  });
};
$('prod').onsubmit = async (e) => {
  e.preventDefault();
  const t = $('ptxt').value.trim();
  if (!t || !sample) return $('pskip').click();
  const b = $('pgo');
  b.disabled = true;
  b.textContent = 'Avaliando…';
  try {
    const i = LV.indexOf(T.end);
    const v = await sample.json(
      'Avalie o nível de inglês de um brasileiro pelo quadro europeu. Num teste de múltipla escolha, o nível em que ele começou a errar foi ' +
        T.end +
        '. Ele produziu este texto, escrito ou falado: ' +
        JSON.stringify(t) +
        '. Escolha o nível em que ele deve estudar agora: ' +
        LV.slice(Math.max(0, i - 1), i + 2).join(', ') +
        '. Na dúvida, o mais baixo. Responda só com JSON {"level":"..","why":"até 35 palavras em português, falando com ele: o que já faz bem e o que falta"}',
    );
    const l = LV.includes(v?.level) && Math.abs(LV.indexOf(v.level) - i) < 2 ? v.level : T.end;
    setLevel(l, String(v?.why || '').slice(0, 300));
  } catch (x) {
    say(aiErr(x));
    setLevel(T.end, 'Definido pelas perguntas de gramática e vocabulário.');
  }
  b.disabled = false;
  b.textContent = 'Ver meu nível';
};
$('tres').onclick = (e) => {
  if (e.target.dataset.a) {
    T = null;
    $('ptxt').value = '';
    go('baralho');
  }
};
