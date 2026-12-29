// Decks screen.

/** Draws the decks and the vocabulary path. */
function drawDecks() {
  if (!loaded) return;
  const L = tlv || lvl();
  const g = trail(L);
  $('tl').value = L;
  $('trail').innerHTML = g
    .map((x, i) => {
      const o = isOpen(L, g, i);
      return `<div class="box${o ? '' : ' lock'}"><div><b>${esc(x.name)}</b><br><span class="mut small">${x.done ? 'Grupo fixado' : x.n ? x.k + ' de ' + x.n + ' fixados' : o ? '12 palavras novas' : 'Abre quando o anterior estiver fixado'}</span></div>${o ? `<button data-g="${x.id}"${x.done || x.n ? '' : ' class="main"'}>${x.n ? 'Estudar' : 'Abrir grupo'}</button>` : ''}${x.n ? `<div class="track"><i style="width:${x.pc}%"></i></div>` : ''}</div>`;
    })
    .join('');
  const now = Date.now();
  $('mydecks').innerHTML =
    ids()
      .map((id) => {
        const l = cards.filter((c) => deckOf(c) === id);
        const d = l.filter((c) => c.reps && c.due <= now).length;
        const n = l.filter((c) => !c.reps).length;
        const off = decks[id]?.off;
        return `<div class="box"><b>${esc(nameOf(id))}</b><span class="mut small">${l.length} ${l.length === 1 ? 'cartão' : 'cartões'} · ${off ? 'pausado' : d + ' para rever · ' + n + (n === 1 ? ' novo' : ' novos')}</span><div class="row"><button class="main" data-s="${esc(id)}">Estudar</button><button data-v="${esc(id)}">Cartões</button><button class="ghost" data-o="${esc(id)}">${off ? 'Retomar' : 'Pausar'}</button></div></div>`;
      })
      .join('') || '<p>Nenhum baralho ainda.</p>';
  drawList();
}
$('trail').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) startGroup(b.dataset.g, b);
};
$('tl').onchange = () => {
  tlv = $('tl').value;
  drawDecks();
};
$('mydecks').onclick = (e) => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if (d.s) go('revisar', d.s);
  if (d.v) {
    only = d.v;
    drawList();
    $('lh').scrollIntoView();
  }
  if (d.o) {
    const o = { name: nameOf(d.o), ...decks[d.o], off: !decks[d.o]?.off };
    decks = { ...decks, [d.o]: o };
    save(() => db.doc('decks/' + d.o).set(o));
    cur = null;
    drawDecks();
  }
};
$('themes').innerHTML = THEMES.map((t) => `<button data-t="${t}">${t}</button>`).join('');
const slug = (s) =>
  't-' +
  (s
    .normalize('NFD')
    .replace(/[^\w ]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .slice(0, 50) || Date.now());

// Writes a new deck about any topic.
async function build(btn, t) {
  const n = await newCards(
    btn,
    'Crie 10 cartões para um baralho sobre ' + JSON.stringify(t) + ', do mais simples ao mais difícil.',
    10,
    slug(t),
    t,
  );
  if (n) {
    say('Baralho “' + t + '” com ' + n + ' cartões novos.');
    drawDecks();
  }
  return n;
}
$('themes').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) build(b, b.dataset.t);
};
$('gen').onsubmit = async (e) => {
  e.preventDefault();
  const t = $('topic').value.trim();
  if (!t) return $('topic').focus();
  if (await build($('gbtn'), t)) $('topic').value = '';
};
$('add').onsubmit = async (e) => {
  e.preventDefault();
  if (!db) return;
  try {
    await addCards([{ en: $('fen').value.trim(), pt: $('fpt').value.trim(), note: $('fnote').value.trim() }], 'manual');
    e.target.reset();
    say('Cartão salvo.');
  } catch {
    say('Não consegui salvar. Tente de novo.');
  }
};
const when = (c) =>
  !c.reps
    ? 'novo'
    : c.due <= Date.now()
      ? 'rever agora'
      : c.ivl < 1
        ? 'em minutos'
        : 'volta ' + new Date(c.due).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });
let sure = null;

/** Draws the searchable list of cards. */
function drawList() {
  const q = $('q').value.toLowerCase();
  const l = cards.filter((c) => (!only || deckOf(c) === only) && (c.en + ' ' + c.pt).toLowerCase().includes(q));
  const m = l.slice(0, 150);
  $('lh').textContent = only ? nameOf(only) : 'Todos os cartões';
  $('list').innerHTML =
    (only ? '<div><button data-all="1">Ver todos os cartões</button></div>' : '') +
    (m
      .map(
        (c) =>
          `<div><div><p><b>${esc(c.en)}</b></p><p class="small mut">${esc(c.pt)} · ${when(c)}</p></div><span class="row" style="flex:none"><button data-p="${esc(c.id)}">Ouvir</button><button class="ghost" data-d="${esc(c.id)}">${sure === c.id ? 'Confirmar' : 'Apagar'}</button></span></div>`,
      )
      .join('') || '<p>Nenhum cartão encontrado.</p>') +
    (l.length > 150 ? '<p class="mut">Mostrando 150 de ' + l.length + '. Use a busca para achar os outros.</p>' : '');
}
$('q').oninput = drawList;
$('list').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.all) {
    only = '';
    return drawList();
  }
  if (b.dataset.p) return speak(cards.find((c) => c.id === b.dataset.p).en);
  const id = b.dataset.d;
  if (sure !== id) {
    sure = id;
    return drawList();
  }
  sure = null;
  save(() => db.doc('cards/' + id).delete());
  save(() => db.doc('attempts/' + id).delete());
  if (uid) save(() => db.doc('data/users/' + uid + '/' + id).delete());
};
