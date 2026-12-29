// Creating cards with the AI, and the vocabulary path (30 groups, five per level).

/** Asks the AI for n cards and adds them to a deck. Returns how many entered. */
async function newCards(btn, ask, n, deck, name) {
  if (!sample) {
    say('A IA não está disponível aqui.');
    return 0;
  }
  if (working || !loaded) return 0;
  working = true;
  const t = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Montando…';
  try {
    const v = await sample.json(
      ask +
        '\n' +
        who() +
        ' Use palavras frequentes desse nível e frases naturais, no máximo ' +
        ({ A1: 7, A2: 10, B1: 14 }[lvl()] || 18) +
        ' palavras. Responda só com um array JSON de ' +
        n +
        ' objetos {"en":"frase em inglês","pt":"tradução natural em português do Brasil","note":"dica curta em português sobre a palavra ou som difícil"}. Não repita estas: ' +
        JSON.stringify(cards.slice(-120).map((c) => c.en)),
      { cache: false },
    );
    const have = new Set(cards.map((c) => words(c.en).join(' ')));
    const ok = (Array.isArray(v) ? v : [v])
      .filter((c) => c && c.en && c.pt && !have.has(words(c.en).join(' ')))
      .slice(0, n);
    if (!ok.length) throw {};
    if (name && !decks[deck])
      await db.doc('decks/' + deck).set({ name: name.slice(0, 60), level: lvl(), created: Date.now() });
    await addCards(ok, deck);
    return ok.length;
  } catch (e) {
    say(aiErr(e));
    return 0;
  } finally {
    working = false;
    btn.disabled = false;
    btn.textContent = t;
  }
}
async function addCards(list, deck) {
  const now = Date.now();
  for (const [i, c] of list.entries())
    await db.collection('cards').add({
      en: String(c.en).slice(0, 300),
      pt: String(c.pt).slice(0, 300),
      note: String(c.note || '').slice(0, 300),
      deck,
      created: now + i,
      reps: 0,
    });
}

// Goes to a screen, optionally with one deck selected.
const go = (v, d) => {
  if (d !== undefined) {
    study = d;
    cur = null;
    last = null;
  }
  location.hash === `#${v}` ? route() : (location.hash = v);
};

// Azure almost never gives 100, so only a low score counts as a mistake.
const wrongTry = (t) => !!t && (t.az ? t.score < 80 : t.score < 100);

// Scores of different kinds (words understood, sounds) are never compared with each other.
const same = (l) => {
  const k = !!l.at(-1)?.az;
  return l.filter((x) => !!x.az === k);
};

/* ---------- vocabulary path ---------- */

// Progress of a word group. It is done when 80% of at least 8 cards stick.
const group = (id) => {
  const l = cards.filter((c) => deckOf(c) === id);
  const k = l.filter((c) => c.reps && c.ivl >= 3).length;
  return {
    n: l.length,
    k,
    pc: l.length ? Math.round((100 * k) / l.length) : 0,
    done: l.length >= 8 && k / l.length >= 0.8,
  };
};
const trail = (L) => TRAIL[L].map((name, i) => ({ id: L + '-' + (i + 1), name, ...group(L + '-' + (i + 1)) }));
const isOpen = (L, g, i) =>
  LV.indexOf(L) <= LV.indexOf(lvl()) && (i === 0 || g[i - 1].done || g[i].n > 0 || L !== lvl());
const nowGroup = () => {
  const g = trail(lvl());
  return g.find((x) => !x.done);
};

/** Opens a word group of the path. The first time, the AI writes its cards. */
async function startGroup(id, btn) {
  const L = id.slice(0, 2);
  if (group(id).n) return go('revisar', id);
  if (
    await newCards(
      btn,
      'Crie 12 cartões do grupo de vocabulário ' +
        JSON.stringify(nameOf(id)) +
        ', nível ' +
        L +
        ', cada um ensinando uma palavra nova e muito usada desse grupo.',
      12,
      id,
      nameOf(id),
    )
  ) {
    say('Grupo novo aberto: ' + nameOf(id));
    go('revisar', id);
  }
}
