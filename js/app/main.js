// Navigation and startup.

const V = ['hoje', 'revisar', 'conversa', 'ler', 'baralho', 'evolucao', 'teste', 'ajustes'];

// Draws the current screen.
function draw() {
  ({
    hoje: drawHoje,
    revisar: drawCard,
    conversa: drawTalk,
    ler: drawLer,
    baralho: drawDecks,
    evolucao() {
      drawEvo();
      drawLadder();
      drawReads();
    },
    teste() {},
    ajustes: drawSet,
  })[view]();
}

/** Shows the screen in the address (#hoje, #revisar…). */
function route() {
  const h = location.hash.slice(1);
  if (busy) dic.stop().catch(() => {});
  view = V.includes(h) ? h : 'hoje';
  hush();
  if (view !== 'ler') tid = '';
  document.body.classList.toggle('sun', view === 'revisar');
  for (const v of V) $('v-' + v).hidden = v !== view;
  followView();
  drawCall();
  document
    .querySelectorAll('nav a,#gear')
    .forEach((a) =>
      a.hash === '#' + view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'),
    );
  if (view === 'teste') drawTest();
  draw();
  scrollTo(0, 0);
}
addEventListener('hashchange', route);
addEventListener('keydown', (e) => {
  if (
    view !== 'revisar' ||
    (e.target.closest('button,input,textarea,select,a,summary') && e.key === ' ') ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.target.closest('input,textarea,select')
  )
    return;
  if (e.key === ' ' && !open && cur) {
    e.preventDefault();
    open = true;
    drawCard();
  } else if (open && /^[1-4]$/.test(e.key)) grade(+e.key - 1);
});
const F = ['topic', 'fen', 'fpt', 'fnote', 'q', 'ttopic', 'goal', 'ptxt', 'ctema'];
self.claude?.hot?.snapshot?.(() => ({ f: F.map((i) => $(i).value), T, study }));
const boot = (d) => {
  if (Array.isArray(d?.f))
    d.f.forEach((v, i) => {
      if (v && F[i]) $(F[i]).value = v;
    });
  if (d?.T) T = d.T;
  if (d?.study) study = d.study;
  route();
};
self.claude?.hot?.ready ? self.claude.hot.ready(boot) : boot(self.claude?.hot?.data);

/* ---------- messages from the Android app ---------- */
if (self.claude?.local?.rec === false) {
  micBad = true;
  if (!AZ?.on) recOn = false;
}
self.onNoRecording = () => {
  micBad = true;
  recOn = false;
  keep('recOn', '0');
  say('Este celular não deixa gravar e corrigir ao mesmo tempo. A correção continua funcionando.');
  drawRecording();
};
self.onListenFail = (c) =>
  say(
    c === 1 || c === 2
      ? 'O reconhecimento de voz precisa de internet.'
      : c === 12 || c === 13
        ? 'Falta o inglês no reconhecimento de voz do celular. Baixe o idioma nas configurações do app do Google.'
        : 'O reconhecimento de voz do celular falhou. Tente de novo.',
  );

/* ---------- connection with the platform: storage, AI, speech and voice ---------- */
const use = async (n) => {
  try {
    return await self.claude?.use(n);
  } catch {
    return null;
  }
};
use('tts').then((t) => {
  tts = t;
  self.onVoices();
});
use('sample').then((s) => {
  sample = s;
  $('gen').hidden = $('themes').hidden = !s;
  draw();
});
use('dictation').then((d) => {
  dic = d;
  if (d) wireDic();
  drawRecording();
  if (view === 'teste') $('ptalk').hidden = !canTalk();
  draw();
});
use('user').then(async (u) => {
  uid = u ? await u.id().catch(() => null) : null;
  drawRecording();
  draw();
});
(async () => {
  const slow = setTimeout(() => say('Está demorando para carregar seus cartões. Confira a internet.', 0), 10000);
  db = await use('db');
  if (!db) {
    clearTimeout(slow);
    $('due').textContent = '';
    $('dueT').textContent = 'Entre na sua conta do Claude para abrir o baralho.';
    return;
  }
  const bad = () => {
    clearTimeout(slow);
    say('A conexão com o baralho caiu. Recarregue a página.', 0);
  };
  try {
    const s = await db.doc('settings/main').get();
    if (s.exists) S = { ...S, ...s.data() };
    const c = await db.doc('settings/coach').get();
    if (c.exists) coach = c.data();
  } catch {}
  const on = (c, f) =>
    db.collection(c).onSnapshot((s) => {
      f(s);
      if (!busy && view !== 'revisar') draw();
    }, bad);
  on('days', (s) => {
    const o = {};
    s.docs.forEach((d) => (o[d.id] = d.data()));
    days = o;
  });
  on('attempts', (s) => s.docs.forEach((d) => (tries[d.id] = d.data().list || [])));
  on('readings', (s) => {
    const o = {};
    s.docs.forEach((d) => (o[d.id] = d.data().list || []));
    reads = o;
    okReads();
  });
  on('texts', (s) => {
    texts = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    okReads();
  });
  on('talks', (s) => {
    talks = s.docs.map((d) => d.data()).sort((a, b) => b.at - a.at);
  });
  on('decks', (s) => {
    const o = {};
    s.docs.forEach((d) => (o[d.id] = d.data()));
    decks = o;
  });
  db.collection('cards').onSnapshot((s) => {
    if (s.metadata.fromCache && s.empty) return;
    clearTimeout(slow);
    if ($('msg').textContent.startsWith('Está demorando')) say('');
    cards = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    loaded = true;
    if (!busy) draw();
  }, bad);
})();
setInterval(() => {
  if (!busy && loaded && (view === 'hoje' || (view === 'revisar' && !cur))) draw();
}, 30000);
