// Review screen: one card at a time, in three modes.

// Chooses the next card.
function pickNext() {
  const q = Q();
  const c = q.find((x) => x.id !== last?.id) || q[0];
  cur = c ? c.id : null;
  open = false;
  heard = '';
  $('why').hidden = true;
}
const card = () => cards.find((c) => c.id === cur);
const gap = (c, g) => {
  const n = next(c, g, Date.now());
  return n.ivl ? (n.ivl === 1 ? '1 dia' : n.ivl + ' dias') : g ? '10 min' : '1 min';
};
const ids = () => [...new Set(cards.map(deckOf))];
function drawSel() {
  const o =
    '<option value="">Todos os baralhos</option>' +
    ids()
      .map((i) => `<option value="${esc(i)}">${esc(nameOf(i))}</option>`)
      .join('');
  if ($('sd')._h !== o) {
    $('sd').innerHTML = o;
    $('sd')._h = o;
  }
  $('sd').value = study;
}
$('sd').onchange = () => {
  study = $('sd').value;
  cur = null;
  drawCard();
};

/** Draws the current card in one of three modes: understand, speak or repeat. */
function drawCard() {
  if (!loaded) return;
  drawSel();
  if (!cur || !card()) pickNext();
  const c = card();
  const novo = c && !c.reps;
  const ent = mode === 'ent';
  const rep = !ent && (mode === 'rep' || novo);
  const see = open || rep || ent;
  const q = Q();
  const done = days[key(Date.now())]?.n || 0;
  $('mEnt').setAttribute('aria-pressed', ent);
  $('mRec').setAttribute('aria-pressed', mode === 'rec');
  $('card').className = ent && c ? 'ent' + (open ? ' open' : '') : '';
  if (!busy) $('talk').textContent = ent ? 'Ler em voz alta' : 'Falar em inglês';
  $('mRep').setAttribute('aria-pressed', mode === 'rep');
  $('left').textContent = q.length
    ? done + ' feitos hoje, ' + q.length + (q.length === 1 ? ' restante' : ' restantes')
    : done + ' feitos hoje';
  $('prog').style.width = (q.length || done ? (100 * done) / (done + q.length) : 0) + '%';
  $('undo').disabled = !last;
  $('acts').hidden = !c;
  $('grades').hidden = !c || !open;
  $('kind').hidden = !c;
  const wait = !c && pool().some((x) => !x.reps);
  $('more').hidden = !!c || (!wait && (!study || !sample));
  if (!working) $('more').textContent = wait ? 'Ver mais 10 novos hoje' : 'Montar mais cartões';
  if (!c) {
    $('pt').textContent = '';
    $('en').textContent = cards.length ? 'Acabou por agora.' : 'Seu baralho está vazio.';
    $('note').textContent = cards.length
      ? newLeft() <= 0
        ? 'Você já viu os cartões novos de hoje. Dá para aumentar em Ajustes, ou praticar em Ler.'
        : 'Os cartões voltam no dia certo. Aproveite para ler um texto.'
      : 'Abra o primeiro grupo da trilha em Baralhos.';
    $('res').hidden = $('why').hidden = true;
    return;
  }
  $('kind').textContent = nameOf(deckOf(c)) + (novo ? (ent ? ' · novo' : ' · novo, ouça e repita') : '');
  // A card made without AI: a sentence of the text with one word hidden.
  const lac = c.pt.startsWith('Complete: ') && /“(.+?)”(?:, que aqui quer dizer: (.+)\.$)?/.exec(c.note || '');
  $('pt').textContent = !ent
    ? c.pt
    : lac
      ? open
        ? lac[1] + ' = ' + (lac[2] || 'ainda sem tradução')
        : 'O que quer dizer “' + lac[1] + '” nesta frase?'
      : open
        ? c.pt
        : 'O que quer dizer em português?';
  $('note').textContent = (open || (rep && novo)) && !(ent && lac) ? c.note || '' : '';
  const J = heard && heardAz ? judge(tokens(c.en), heard, heardAz) : null;
  const cmp = J ? { score: J.pron } : heard ? compare(c.en, heard) : null;
  if (see && J) {
    const bad = new Set(J.miss.map((m) => m.n));
    let o = '';
    let p = 0;
    tokens(c.en).forEach((x, n) => {
      o += esc(c.en.slice(p, x.i)) + (bad.has(n) ? `<span class="bad">${esc(x.w)}</span>` : esc(x.w));
      p = x.i + x.w.length;
    });
    $('en').innerHTML = o + esc(c.en.slice(p));
  } else if (see) {
    let n = 0;
    $('en').innerHTML = c.en
      .split(/\s+/)
      .map((w) => {
        const k = words(w).length;
        const bad = cmp && k && cmp.ok.slice(n, n + k).includes(false);
        n += k;
        return bad ? `<span class="bad">${esc(w)}</span>` : esc(w);
      })
      .join(' ');
  } else $('en').textContent = 'Como se diz em inglês?';
  $('res').hidden = !heard;
  if (J)
    $('heard').textContent =
      'Pronúncia: ' +
      J.pron +
      '%' +
      (J.miss.length
        ? ' · ' +
          J.miss
            .slice(0, 4)
            .map((m) => m.w + ': ' + (m.txt || 'faltou'))
            .join(' · ')
        : J.pron >= 90
          ? ' · muito bom'
          : ' · tudo dentro do esperado');
  else if (cmp)
    $('heard').textContent =
      'Ouvi: “' + heard + '” · ' + (cmp.score === 100 ? 'todas as palavras certas' : cmp.score + '% de acerto');
  $('show').hidden = open;
  $('show').classList.toggle('main', ent);
  $('talk').classList.toggle('main', !ent);
  $('show').textContent = rep ? 'Dar nota' : 'Mostrar resposta';
  $('play').hidden = $('slow').hidden = !see;
  $('talk').hidden = !canTalk();
  $('ask').hidden = !(sample && cmp && (J ? J.miss.length || J.pron < 85 : cmp.score < 100));
  $('mine').hidden = !clips[c.id]?.length;
  if (open)
    $('grades').innerHTML = ['Errei', 'Difícil', 'Bom', 'Fácil']
      .map((t, g) => `<button data-g="${g}"${g === 2 ? ' class="main"' : ''}>${t}<span>${gap(c, g)}</span></button>`)
      .join('');
  $('enrec').hidden = recOn || !canTalk() || noRec() || !uid;
}

/** Saves the grade of the current card and moves on. */
function grade(g) {
  const c = card();
  if (!c || !open || busy) return;
  hush();
  const now = Date.now();
  const k = key(now);
  const old = {
    reps: c.reps || 0,
    lapses: c.lapses || 0,
    ease: c.ease || 2.5,
    ivl: c.ivl || 0,
    due: c.due || 0,
    last: c.last || 0,
  };
  const n = next(c, g, now);
  const d = days[k] || { n: 0, again: 0, novo: 0 };
  last = { id: c.id, old, k, day: { ...d } };
  Object.assign(c, n);
  days[k] = { n: d.n + 1, again: d.again + (g ? 0 : 1), novo: d.novo + (old.reps ? 0 : 1) };
  const D = { ...days[k] };
  save(() => db.doc('cards/' + c.id).update(n));
  save(() => db.doc('days/' + k).set(D));
  pickNext();
  drawCard();
  if (!cur && D.n >= 5 && coach?.day !== k) teach($('cbtn'), true);
}

/** Takes back the last grade. */
function undo() {
  if (!last) return;
  const l = last;
  const c = cards.find((x) => x.id === l.id);
  last = null;
  if (!c) return;
  Object.assign(c, l.old);
  days[l.k] = l.day;
  save(() => db.doc('cards/' + l.id).update(l.old));
  save(() => db.doc('days/' + l.k).set(l.day));
  cur = l.id;
  open = true;
  heard = '';
  drawCard();
}
$('grades').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) grade(+b.dataset.g);
};
$('undo').onclick = undo;
$('show').onclick = () => {
  open = true;
  drawCard();
};
$('play').onclick = () => speak(card().en);
$('slow').onclick = () => speak(card().en, 0.75);
$('more').onclick = async () => {
  if (pool().some((x) => !x.reps)) {
    extra += 10 - Math.min(0, newLeft());
    return drawCard();
  }
  if (
    await newCards(
      $('more'),
      'Crie mais 8 cartões para o baralho ' + JSON.stringify(nameOf(study)) + ', um pouco mais difíceis que os atuais.',
      8,
      study,
    )
  )
    drawCard();
};
const setMode = (m) => {
  mode = m;
  keep('modo', m);
  open = false;
  drawCard();
};
$('mEnt').onclick = () => setMode('ent');
$('mRec').onclick = () => setMode('rec');
$('mRep').onclick = () => setMode('rep');
