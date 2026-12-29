// Reading screen: the list of texts, and reading aloud by the app.

const text = () => texts.find((t) => t.id === tid);

/** Draws the list of texts. */
function drawLer() {
  const t = text();
  $('lib').hidden = !!t;
  $('reader').hidden = !t;
  if (t) return;
  $('tgen').hidden = !sample;
  $('tlist').innerHTML =
    LV.map((L) => {
      const l = texts.filter((x) => (x.level || 'B1') === L).sort((a, b) => (b.created || 0) - (a.created || 0));
      return l.length ? [L, l] : null;
    })
      .filter(Boolean)
      .sort((a, b) => (b[0] === lvl()) - (a[0] === lvl()))
      .map(
        ([L, l]) =>
          `<h3>${L}, ${LN[L].toLowerCase()}${L === lvl() && S.level ? ' · seu nível' : ''}</h3><div class="grid">${l.map((x) => `<div class="box"><b>${esc(x.title)}</b><span class="mut small">${words(x.body).length} palavras${x.read ? ' · lido' : ''}</span><div class="row"><button data-t="${esc(x.id)}"${x.read ? '' : ' class="main"'}>${x.read ? 'Ler de novo' : 'Ler'}</button></div></div>`).join('')}</div>`,
      )
      .join('') || '<p>Nenhum texto ainda.</p>';
}

/** Opens a text. */
function openText(id) {
  tid = id;
  marks.clear();
  const t = text();
  drawLer();
  if (!t) return;
  $('tt').textContent = t.title;
  $('tm').textContent = (t.level || 'B1') + ' · ' + words(t.body).length + ' palavras';
  drawBody(t);
  gloss(t).catch(() => {});
  scrollTo(0, 0);
}
$('tlist').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) openText(b.dataset.t);
};
$('back').onclick = () => {
  hush();
  tid = '';
  drawLer();
};
$('read').onclick = () => {
  const id = tid;
  const at = Date.now();
  hush();
  save(() => db.doc('texts/' + id).update({ read: at }));
  say('Leitura registrada.');
  tid = '';
  drawLer();
  scrollTo(0, 0);
};
$('tgen').onsubmit = async (e) => {
  e.preventDefault();
  if (working || !sample) return;
  const b = $('tbtn');
  working = true;
  b.disabled = true;
  b.textContent = 'Escrevendo…';
  const L = lvl();
  const n = { A1: 60, A2: 90, B1: 140, B2: 200, C1: 260, C2: 300 }[L];
  const topic = $('ttopic').value.trim();
  try {
    const known = cards
      .filter((c) => c.reps)
      .slice(-25)
      .map((c) => c.en);
    const v = await sample.json(
      'Escreva um texto original de leitura em inglês, nível ' +
        L +
        ', com cerca de ' +
        n +
        ' palavras, parágrafos separados por \\n\\n. ' +
        (topic
          ? 'Tema: ' + JSON.stringify(topic) + '.'
          : 'Escolha um tema interessante ligado ao objetivo do aluno, diferente destes: ' +
            JSON.stringify(texts.map((t) => t.title)) +
            '.') +
        ' ' +
        who() +
        ' Cerca de 95% das palavras devem ser do nível dele ou mais fáceis, com algumas novas que dê para entender pelo contexto. Quando couber, reaproveite palavras destas frases que ele estuda: ' +
        JSON.stringify(known) +
        '. Responda só com JSON {"title":"...","body":"..."}',
      { cache: false, modelTier: 'default' },
    );
    if (!v?.title || !v?.body) throw {};
    const id = 't' + Date.now();
    const doc = {
      title: String(v.title).slice(0, 120),
      body: String(v.body).slice(0, 9000),
      level: L,
      created: Date.now(),
    };
    await db.doc('texts/' + id).set(doc);
    if (!texts.some((t) => t.id === id)) texts.push({ id, ...doc });
    $('ttopic').value = '';
    if (view === 'ler') openText(id);
  } catch (e) {
    say(aiErr(e));
  } finally {
    working = false;
    b.disabled = false;
    b.textContent = 'Criar texto no meu nível';
  }
};

/** Splits a text into sentences, so the voice reads one at a time and the circle keeps up. */
function lines(body) {
  const out = [];
  let from = 0;
  const push = (to) => {
    const raw = body.slice(from, to);
    const t = raw.trim();
    if (t) out.push({ at: from + raw.indexOf(t), text: t.slice(0, 1900) });
    from = to;
  };
  for (const m of body.matchAll(/\n+|(?<!\b(?:Mr|Mrs|Ms|Dr|St)\.)(?<=[.!?]["”’']?)\s+(?=["“‘']?\p{Lu})/gu))
    push(m.index + m[0].length);
  push(body.length);
  if (out.length <= 95) return out;
  return body
    .split(/(?<=\n)/)
    .reduce(
      (l, p) => {
        const a = l.pos;
        l.pos += p.length;
        if (p.trim()) l.push({ at: a + p.indexOf(p.trim()), text: p.trim().slice(0, 1900) });
        return l;
      },
      Object.assign([], { pos: 0 }),
    )
    .slice(0, 95);
}

/** Moves the circle to a word, and scrolls when it leaves the comfortable area. */
function circle(n) {
  const old = document.querySelector('#text .now');
  const b = n < 0 ? null : $('text').children[n];
  if (old === b) return;
  old?.classList.remove('now');
  if (!b) return;
  b.classList.add('now');
  const y = b.getBoundingClientRect();
  if (y.top < 90 || y.bottom > innerHeight - 210)
    scrollBy({
      top: y.top - innerHeight * 0.35,
      behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth',
    });
}

// The word at character position c of the text.
const tokAt = (c) => {
  let n = -1;
  for (let i = 0; i < toks.length && toks[i].i <= c; i++) n = i;
  return n;
};

/** Reads the open text aloud, circling each word as it is spoken. */
async function readAll(r) {
  if (busy) return;
  hush();
  const me = (reading = Date.now() + Math.random());
  const L = lines(text().body);
  const on = () => reading === me;
  const word = (l, c) => {
    if (on() && L[l]) circle(Math.max(tokAt(L[l].at), tokAt(L[l].at + c)));
  };
  if (azureVoiceOn()) {
    const solta = AZ.voice.onWord((e) => word(e.line, e.start));
    let ok = true;
    try {
      circle(0);
      await AZ.voice.speak(L, azureVoiceOptions(r));
    } catch (e) {
      ok = false;
      if (on()) azureVoiceFailed(e);
    }
    solta();
    if (!on()) return;
    if (ok) {
      reading = 0;
      circle(-1);
      return;
    }
  }
  const off = [];
  let per = 62 / r;
  let last = 0;
  if (tts) {
    if (tts.onWord) off.push(tts.onWord((e) => word(e.line, e.start)));
    else if (tts.onPosition) {
      // Claude's voice does not report words: estimate from the time, and correct it at each sentence
      const size = (t) => [...t].reduce((n, c) => n + (/[,;:.!?]/.test(c) ? 5 : 1), 0);
      off.push(
        tts.onPosition(({ ms, line, id }) => {
          const l = id === undefined ? line : +id;
          const t = L[l]?.text;
          if (!on() || !t) return;
          if (ms === 0 && l > 0 && last > 400) {
            const p = last / size(L[l - 1].text);
            per = per * 0.4 + Math.min(p, 200) * 0.6;
          }
          last = ms;
          let c = 0;
          let w = ms / per;
          while (c < t.length - 1 && (w -= /[,;:.!?]/.test(t[c]) ? 5 : 1) > 0) c++;
          word(l, c);
        }),
      );
    }
    try {
      await tts.speak(L.map((x, i) => ({ text: x.text, language: 'en', rate: r, id: String(i), ...claudeVoice() })));
    } catch (e) {
      if (on())
        say(
          e.code === 'not_granted'
            ? 'A leitura em voz alta está desligada para este app. Libere em Permissões.'
            : e.code === 'rate_limited'
              ? 'Muitos áudios seguidos. Espere um pouco.'
              : e.code === 'stopped' || e.code === 'busy'
                ? ''
                : self.claude?.local?.app
                  ? 'O celular não tem voz em inglês instalada.'
                  : 'Não consegui ler agora. Tente de novo.',
        );
    }
    off.forEach((f) => f?.());
    if (on()) {
      reading = 0;
      circle(-1);
    }
    return;
  }
  if (!self.speechSynthesis) return say('Este navegador não tem voz em inglês.');
  L.forEach((x, i) => {
    const u = new SpeechSynthesisUtterance(x.text);
    u.lang = 'en-US';
    u.rate = r;
    browserVoice(u);
    u.onstart = () => word(i, 0);
    u.onboundary = (e) => {
      if (e.name !== 'sentence') word(i, e.charIndex);
    };
    if (i === L.length - 1)
      u.onend = () => {
        if (on()) {
          reading = 0;
          circle(-1);
        }
      };
    speechSynthesis.speak(u);
  });
}
$('tplay').onclick = () => readAll(1);
$('tslow').onclick = () => readAll(0.75);
$('tstop').onclick = hush;
