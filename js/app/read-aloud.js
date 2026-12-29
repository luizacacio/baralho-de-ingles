// Reading aloud by the learner: follows the reading word by word and corrects it as it happens.

const okReads = () => {
  for (const id in reads) {
    const t = texts.find((x) => x.id === id);
    if (t)
      reads[id] = reads[id].filter(
        (r) => !r.heard || words(r.heard).length >= ((0.5 * (r.cover || 0)) / 100) * words(t.body).length,
      );
  }
};
const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
let toks = [];
let rlast = null;
const RNOTE = $('rnote').textContent;

/** Words of a text with their position. Proper names are flagged, because recognizers spell them in many ways. */
function tokens(body) {
  const l = [...body.matchAll(WORD)].map((m) => ({ w: m[0], i: m.index, k: words(m[0]).length }));
  const low = new Set(l.filter((t) => /^\p{Ll}/u.test(t.w)).map((t) => t.w.toLowerCase()));
  const names = new Set(
    l
      .filter(
        (t) => /^\p{Lu}\p{Ll}/u.test(t.w) && !low.has(t.w.toLowerCase()) && /[\p{L},] $/u.test(body.slice(0, t.i)),
      )
      .map((t) => t.w),
  );
  return l.map((t) => ({ ...t, name: names.has(t.w) }));
}
function drawBody(t) {
  toks = tokens(t.body);
  let o = '';
  let p = 0;
  toks.forEach((x, n) => {
    o += esc(t.body.slice(p, x.i)) + `<b data-n="${n}">${esc(x.w)}</b>`;
    p = x.i + x.w.length;
  });
  $('text').innerHTML = o + esc(t.body.slice(p));
  $('rres').hidden = true;
  $('rst').textContent = '';
  rlast = null;
  $('rmiss').innerHTML = '';
  tipN = -1;
  tip('');
  drawMarks();
}

// Where the reader is: the last correct word with another one nearby, so a false match does not move the circle.
const place = (j) => {
  for (let i = j.end - 1; i >= 0; i--)
    if (j.ok[i] && (i < 6 || j.ok.slice(i - 4, i).includes(true))) return Math.min(i + 1, j.ok.length - 1);
  return 0;
};

// What Azure heard so far, one entry per word.
const azHeard = () => (AZ?.on && AZ.words.length ? AZ.words.slice() : null);
const LOW = 60;
const SOM = {
  θ: '“th” de think',
  ð: '“th” de this',
  ɹ: '“r”',
  r: '“r”',
  ɪ: '“i” curto',
  i: '“i” longo',
  iː: '“i” longo',
  æ: '“é” aberto',
  ɛ: '“é”',
  ʌ: '“â”',
  ə: 'vogal fraca',
  ɑ: '“ó” aberto',
  ɔ: '“ó”',
  ʊ: '“u” curto',
  u: '“u” longo',
  uː: '“u” longo',
  ŋ: '“ng”',
  tʃ: '“tch”',
  dʒ: '“dj”',
  ʃ: '“ch”',
  ʒ: '“j”',
  h: '“h” soprado',
  j: '“i” de yes',
  ɚ: '“er”',
  ɝ: '“er”',
  eɪ: '“ei”',
  aɪ: '“ai”',
  oʊ: '“ou”',
  aʊ: '“au”',
  ɔɪ: '“ói”',
};
const som = (p) => SOM[p] || '“' + p + '”';

/** Says in plain Portuguese which sound of a word went wrong. */
function soundOf(x) {
  const l =
    x.sounds.filter((p) => p.acc < LOW).sort((a, b) => (a.as === a.p) - (b.as === b.p) || a.acc - b.acc)[0] ||
    x.sounds.toSorted((a, b) => a.acc - b.acc)[0];
  return !l
    ? 'pronúncia fraca'
    : l.as && l.as !== l.p
      ? som(l.p) + ' saiu como ' + som(l.as)
      : 'capriche no ' + som(l.p);
}

/** Compares a reading with the text: words missed, words fixed on a second try, and the pronunciation average. */
function judge(l, said, az) {
  const c = compare(l.map((t) => t.w).join(' '), said);
  const b = words(said);
  const a = l.flatMap((t) => words(t.w));
  const info = az ? az.flatMap((x) => words(x.w).map(() => x)) : [];
  let n = 0;
  const ok = l.map((t) => {
    const v = !c.ok.slice(n, n + t.k).includes(false);
    n += t.k;
    return v;
  });
  const end = ok.lastIndexOf(true) + 1;
  const near = [];
  const at = [];
  const used = new Set();
  let j = 0;
  let g = 0;
  for (let i = 0; i < a.length; i++)
    if (c.ok[i]) {
      const s = b.indexOf(a[i], j);
      used.add(s);
      at[i] = s;
      const x = b.slice(j, s).join(' ');
      for (let q = g; q < i; q++) near[q] = x;
      j = s + 1;
      g = i + 1;
    }
  // A word said again after the mistake: the learner fixed it.
  const extra = b.map((w, i) => ({ w, i })).filter((x) => !used.has(x.i) && !(info[x.i]?.acc < LOW));
  const fixed = new Set();
  const miss = [];
  let sum = 0;
  let cnt = 0;
  n = 0;
  l.forEach((t, i) => {
    if (i < end) {
      const x = ok[i]
        ? Array.from({ length: t.k }, (_, q) => info[at[n + q]])
            .filter(Boolean)
            .sort((p, q) => p.acc - q.acc)[0]
        : null;
      const weak = x && x.acc < LOW;
      let acc = ok[i] ? (x?.acc ?? null) : 0;
      if (weak || (!ok[i] && !t.name)) {
        const w = words(t.w);
        const k = t.w.length > 3 && w.length === 1 ? extra.findIndex((e) => e.w === w[0]) : -1;
        if (k >= 0) {
          acc = info[extra[k].i]?.acc ?? acc;
          extra.splice(k, 1);
          ok[i] = true;
          fixed.add(i);
        } else {
          const got = weak ? '' : (near[n] || '').split(' ').slice(0, 4).join(' ');
          ok[i] = ok[i] && !weak;
          miss.push({ n: i, w: t.w, got, weak, txt: weak ? soundOf(x) : got ? 'ouvi “' + got + '”' : '' });
        }
      }
      if (acc !== null && !(t.name && acc === 0)) {
        sum += acc;
        cnt++;
      }
    }
    n += t.k;
  });
  const base = l.slice(0, end).filter((t, i) => ok[i] || !t.name).length;
  const lost = miss.filter((m) => !m.weak).length;
  return {
    ok,
    end,
    miss,
    fixed,
    pron: cnt ? Math.round(sum / cnt) : 0,
    score: base ? Math.round((100 * (base - lost)) / base) : 0,
    cover: Math.round((100 * end) / l.length),
  };
}

// While reading, a mistake shows only after two correct words ahead, because the recognizer still changes its mind.
const wrongNow = (j) => j.miss.filter((m) => m.n < place(j) && j.ok.slice(m.n + 1).filter(Boolean).length > 1);

// Colors the words of the text.
const paint = (j, fim) => {
  const bad = new Set((fim ? j.miss : j.end ? wrongNow(j) : []).map((m) => m.n));
  $('text')
    .querySelectorAll('b')
    .forEach((b, i) => {
      b.classList.toggle('hit', !fim && !!j.ok[i]);
      b.classList.toggle('miss', bad.has(i));
    });
};
$('aloud').onclick = () => {
  const t = text();
  if (!t) return;
  const l = toks;
  const told = new Set();
  let at = 0;
  if (!busy) {
    $('rres').hidden = $('tadd').hidden = true;
    paint({ ok: [], miss: [] });
    $('rst').textContent = 'Espere…';
  }
  listen({
    btn: $('aloud'),
    quiet: 9000,
    rec: true,
    bits: 16000,
    ref: t.body.replace(/\s+/g, ' '),
    stop: 'Terminei',
    ready: () => {
      circle(0);
      $('rst').textContent = 'Pode ler';
    },
    live: (x) => {
      if (tid !== t.id) return;
      at = Date.now();
      const j = judge(l, x, azHeard());
      paint(j);
      circle(place(j));
      const bad = wrongNow(j);
      const novo = bad.findLast((m) => !told.has(m.n));
      if (novo) {
        told.add(novo.n);
        tipN = novo.n;
        tip(novo.w + ' · ' + (novo.txt || 'não ouvi'));
      } else if (told.has(tipN) && j.fixed.has(tipN)) {
        tip(toks[tipN].w + ' · agora sim!');
        told.delete(tipN);
      }
      $('rst').textContent =
        j.cover + '% lido' + (bad.length ? ', ' + bad.length + (bad.length === 1 ? ' erro' : ' erros') : '');
    },
    done: function (x) {
      circle(-1);
      tip('');
      drawMarks();
      finishRead(t, l, x, at - this.t0, azHeard());
    },
  });
};

/** Shows the result of a reading and saves it, when most of the text was read. */
async function finishRead(t, l, said, ms, az) {
  const clip = await stopRec();
  if (tid === t.id) $('rst').textContent = '';
  if (words(said).length < 3) {
    if (tid === t.id) {
      say('Não ouvi a leitura. Tente de novo, mais perto do microfone.');
      paint({ ok: [], miss: [] });
    }
    return;
  }
  const flu = az ? AZ.fluency : null;
  const j = judge(l, said, az);
  const wpm = ms > 3000 ? Math.round(words(said).length / (ms / 6e4)) : 0;
  const r = {
    at: Date.now(),
    score: az ? j.pron : j.score,
    ...(az ? { az: 1 } : {}),
    cover: j.cover,
    wpm,
    miss: j.miss.slice(0, 60).map((m) => m.w),
    heard: said.slice(0, 3000),
  };
  const nat = self.claude?.local?.app ? self.claude.local : null;
  const few =
    words(said).length < 0.5 * j.end ||
    (!az && nat?.voicedMs > 6000 && words(said).length < (nat.voicedMs / 1000) * 0.6);
  const full = j.cover >= 60 && !few;
  const old = reads[t.id] || [];
  const list = [...old, r];
  const kept = list.length > 15 ? [list[0], ...list.slice(-14)] : list;
  if (full) {
    reads[t.id] = kept;
    save(() => db.doc('readings/' + t.id).set({ title: t.title, list: kept }));
  }
  if (full && clip && uid)
    save(async () => {
      const f = await loadRead(t.id, 'first');
      if (!f) await saveRead(t.id, 'first', clip);
      await saveRead(t.id, 'last', clip);
    });
  if (j.cover >= 90 && !few && !t.read) save(() => db.doc('texts/' + t.id).update({ read: Date.now() }));
  if (tid !== t.id) return;
  rlast = { id: t.id, j, said, clip, az };
  paint(few ? { ok: [], miss: [] } : j, true);
  const pv = full && old.length && !!old.at(-1).az === !!az ? old.at(-1) : null;
  $('rnum').innerHTML = [
    ...(az ? [[j.pron + '%', 'de pronúncia']] : []),
    [j.score + '%', 'das palavras ' + (az ? 'ditas' : 'entendidas')],
    ...(flu !== null ? [[flu + '%', 'de fluência']] : []),
    ...(wpm ? [[wpm, 'palavras por minuto']] : []),
    ...(j.cover < 95 ? [[j.cover + '%', 'do texto lido']] : []),
  ]
    .map(([n, x]) => `<div><b>${n}</b>${x}</div>`)
    .join('');
  $('rmsg').textContent =
    (few
      ? 'O reconhecimento perdeu boa parte da sua fala, então esta nota não vale e não entra na sua evolução. '
      : !full
        ? 'Leia até o fim para esta nota entrar na sua evolução. '
        : pv
          ? r.score > pv.score
            ? 'Você subiu ' +
              (r.score - pv.score) +
              (r.score - pv.score === 1 ? ' ponto' : ' pontos') +
              ' desde a última vez. '
            : r.score < pv.score
              ? 'Da última vez foi ' + pv.score + '%. '
              : 'Mesma nota da última vez. '
          : '') +
    (few
      ? nat && clip
        ? 'Gravar ao mesmo tempo pode atrapalhar neste celular: desligue a gravação em Revisar e leia de novo.'
        : 'Leia de novo num lugar silencioso, com o celular mais perto.'
      : j.miss.length
        ? 'Toque para ouvir e marcar para o baralho:'
        : az
          ? 'Nenhuma palavra ficou abaixo do esperado.'
          : 'Todas as palavras foram entendidas.');
  $('rnote').textContent = az
    ? 'A pronúncia compara cada som com o inglês americano. Microfone ruim e barulho também baixam a nota.'
    : RNOTE;
  $('rhow').hidden = !nat?.how || !!az;
  $('rhow').textContent = nat?.how
    ? 'Detalhes da escuta: ' + nat.how + ', ouviu ' + words(said).length + ' palavras.'
    : '';
  $('rmiss').innerHTML = (few ? [] : j.miss)
    .slice(0, 40)
    .map(
      (m) =>
        `<button data-n="${m.n}"><b>${esc(m.w)}</b>${m.txt ? ' · ' + esc(m.txt) : ''}<i style="font-style:normal"></i></button>`,
    )
    .join('');
  $('rplay').hidden = !clip;
  $('rfirst').hidden = !(clip && old.length);
  $('rcards').hidden = few || !j.miss.length;
  $('rask').hidden = few || !sample || !j.miss.length;
  drawMarks();
  $('rwhy').hidden = true;
  $('rres').hidden = false;
  $('rres').scrollIntoView({ block: 'center' });
}

// The recording of a text does not fit in one document, so it is saved in parts.
const rp = (id, k, i) => db.doc('data/users/' + uid + '/read-' + id + '-' + k + '-' + i);
async function saveRead(id, k, c) {
  const n = Math.ceil(c.b64.length / 2e5);
  if (n > (self.claude?.local ? 60 : 12)) return;
  const o = await rp(id, k, 0).get();
  const on = o.exists ? o.data().n : 0;
  for (let i = n - 1; i >= 0; i--)
    await rp(id, k, i).set({ n, mime: c.mime, b64: c.b64.slice(i * 2e5, (i + 1) * 2e5) });
  for (let i = n; i < on; i++) await rp(id, k, i).delete();
}
async function loadRead(id, k) {
  if (!uid) return null;
  const a = await rp(id, k, 0).get();
  if (!a.exists) return null;
  const h = a.data();
  let s = h.b64;
  for (let i = 1; i < h.n; i++) {
    const d = await rp(id, k, i).get();
    if (!d.exists) return null;
    s += d.data().b64;
  }
  return { mime: h.mime, b64: s };
}
const hear = async (id, k, b) => {
  if (b._on) return stopClip();
  try {
    const c = await loadRead(id, k);
    c ? playClip(c, b) : say('Essa leitura foi feita sem gravação ligada.');
  } catch {
    say('Não consegui abrir a gravação.');
  }
};
$('rplay').onclick = () => ($('rplay')._on ? stopClip() : playClip(rlast.clip, $('rplay')));
$('rfirst').onclick = () => hear(rlast.id, 'first', $('rfirst'));
$('rmiss').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) mark(+b.dataset.n);
};
$('rask').onclick = async () => {
  const x = rlast;
  const b = $('rask');
  b.disabled = true;
  $('rwhy').hidden = false;
  $('rwhy').textContent = 'Pensando…';
  const put = (t) => {
    if (rlast === x) $('rwhy').textContent = t;
  };
  try {
    put(
      (
        await sample(
          'Você é professor de inglês. ' +
            who() +
            ' Ele leu um texto em voz alta. ' +
            (x.az
              ? 'O som foi avaliado por um serviço de pronúncia. Palavras fracas e o problema de cada uma: '
              : 'Palavras que o reconhecimento de voz não entendeu e o que ouviu no lugar: ') +
            JSON.stringify(x.j.miss.slice(0, 30).map((m) => [m.w, m.txt || 'não foi dita'])) +
            '. Em português, até 110 palavras, sem markdown: diga quais sons se repetem nesses erros, explique como fazer o som principal com uma comparação simples para brasileiros e dê uma frase curta para treinar. Avise se alguma diferença parece só falha do reconhecimento.',
          { onText: ({ text }) => put(text) },
        )
      ).text,
    );
  } catch (e) {
    put(aiErr(e));
  }
  b.disabled = false;
};
$('rcards').onclick = () => {
  for (const m of rlast.j.miss.slice(0, 15)) marks.add(m.n);
  drawMarks();
};

/** First and latest reading of each text. */
function drawReads() {
  const l = Object.entries(reads)
    .filter(([id, x]) => x.length && texts.some((t) => t.id === id))
    .sort((a, b) => b[1].at(-1).at - a[1].at(-1).at)
    .map(([i, x]) => [i, same(x)]);
  const row = (n, r) =>
    `<div class="bar"><span>${n}</span><i style="width:${Math.max(2, +r.score || 0)}%"></i><span>${+r.score || 0}%</span></div>`;
  $('evr').innerHTML =
    l
      .map(
        ([id, x]) =>
          `<div class="ev"><b>${esc(texts.find((t) => t.id === id).title)}</b>${row('Primeira', x[0])}${row('Última', x.at(-1))}<p class="mut small">${x.length === 1 ? '1 leitura' : x.length + ' leituras'}${x.at(-1).wpm ? ', ' + +x.at(-1).wpm + ' palavras por minuto na última' : ''}</p><div class="row"><button data-r="${esc(id)}" data-k="first">Ouvir a primeira</button><button data-r="${esc(id)}" data-k="last">Ouvir a última</button></div></div>`,
      )
      .join('') || '<p>Leia um texto em voz alta em Ler e sua evolução aparece aqui.</p>';
}
$('evr').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) hear(b.dataset.r, b.dataset.k, b);
};
