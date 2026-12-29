// Shared state, constants and small helpers. Every other file in js/app uses what is declared here.
// The scripts share one scope, so a name declared here is visible in all of them.

const $ = (i) => document.getElementById(i);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const LV = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const LN = {
  A1: 'Iniciante',
  A2: 'Básico',
  B1: 'Intermediário',
  B2: 'Intermediário avançado',
  C1: 'Avançado',
  C2: 'Proficiente',
};
const TRAIL = {
  A1: ['Eu e as pessoas', 'Casa e objetos', 'Comida e compras', 'Rotina e horas', 'Lugares e direções'],
  A2: ['Trabalho e colegas', 'Viagem e transporte', 'O que aconteceu ontem', 'Planos e convites', 'Saúde e corpo'],
  B1: [
    'Falar de experiência',
    'Explicar um problema',
    'Opiniões e motivos',
    'Reuniões e e-mails',
    'Tecnologia no dia a dia',
  ],
  B2: [
    'Negociar e convencer',
    'Apresentar um projeto',
    'Phrasal verbs úteis',
    'Hipóteses e condições',
    'Incidentes e riscos',
  ],
  C1: ['Nuance e ênfase', 'Liderança e feedback', 'Debate e argumentação', 'Escrita formal', 'Expressões idiomáticas'],
  C2: ['Ironia e subtexto', 'Retórica', 'Vocabulário raro', 'Estilo e registro', 'Precisão técnica'],
};
const THEMES = [
  'Entrevista de emprego',
  'Daily e reuniões',
  'Suporte e chamados',
  'Infraestrutura e redes',
  'Agentes de IA',
  'E-mails de trabalho',
  'Conversa do dia a dia',
  'Phrasal verbs',
  'Sons difíceis para brasileiros',
  'Viagem',
  'Restaurante e compras',
  'Morar no exterior',
];
const OLD = {
  entrevista: 'Entrevista',
  trabalho: 'Meu trabalho',
  leitura: 'Palavras dos textos',
  claude: 'Pedidos ao Claude',
  manual: 'Meus cartões',
  reforco: 'Reforço dos meus erros',
  conversa: 'Erros das conversas',
};
const BANK = [
  ['She ___ from Brazil.', 'is', 'are', 'am'],
  ['I ___ coffee every morning.', 'drink', 'drinks', 'drinking'],
  ['There ___ two books on the table.', 'are', 'is', 'be'],
  ['Yesterday I ___ to the office by bus.', 'went', 'go', 'gone'],
  ['This server is ___ than the old one.', 'faster', 'more fast', 'fastest'],
  ['We ___ meet the client tomorrow.', 'are going to', 'going to', 'are go to'],
  ['I ___ here since 2020.', 'have worked', 'work', 'am working'],
  ['If it rains, we ___ at home.', 'will stay', 'would stay', 'stayed'],
  ['She asked me where ___.', 'I lived', 'did I live', 'do I live'],
  ['If I had known, I ___ you.', 'would have told', 'would tell', 'had told'],
  ['The report ___ by the time you arrive.', 'will have been finished', 'will finish', 'has finished'],
  ['He is used to ___ under pressure.', 'working', 'work', 'worked'],
  ['Not only ___ late, but he also forgot the files.', 'was he', 'he was', 'he is'],
  ["I'd rather you ___ anyone yet.", "didn't tell", "don't tell", "won't tell"],
  ['The deal fell ___ at the last minute.', 'through', 'over', 'out'],
  ['Little ___ that the system had already failed.', 'did they know', 'they knew', 'they did know'],
  ['His answer was a thinly ___ threat.', 'veiled', 'covered', 'wrapped'],
  ['___ it not for the backup, we would have lost everything.', 'Were', 'Had', 'Should'],
];

// db, sample, dic, tts: storage, AI, speech recognition and voice, filled in by main.js when each one is ready
// cards, texts, decks, tries, days, reads, talks: live copies of the stored collections
// cur, open, mode, heard: the current card, whether its answer shows, the study mode and what was heard
// busy: the microphone is open or the result is being prepared
// study, only, tid, tlv: selected deck, deck filter, open text and level filter of the texts
let db;
let sample;
let dic;
let tts;
let uid;
let cards = [];
let texts = [];
let decks = {};
let tries = {};
let days = {};
let coach = null;
let reads = {};
let talks = [];
let marks = new Set();
let S = { limit: 10 };
let loaded = false;
let cur = null;
let open = false;
let mode = 'ent';
let heard = '';
let last = null;
let busy = false;
let recOn = false;
let recorder;
let stream;
let clips = {};
let view = 'hoje';
let micBad = false;
let chain = Promise.resolve();
let timer;
let study = '';
let only = '';
let tid = '';
let tlv = '';
let T = null;
let working = false;
const AZ = self.claude?.local?.azure;
const canTalk = () => !!dic && dic.ready !== false;
const noRec = () => micBad && !AZ?.on;
let heardAz = null;
try {
  mode = localStorage.modo || 'ent';
  recOn = localStorage.recOn === '1';
} catch {}
const keep = (k, v) => {
  try {
    localStorage[k] = v;
  } catch {}
};
let mt;
const say = (t, ms = 6000) => {
  $('msg').textContent = t;
  $('msg').hidden = !t;
  clearTimeout(mt);
  if (t && ms) mt = setTimeout(() => ($('msg').hidden = true), ms);
};

// Writes run one at a time, in order.
const save = (f) =>
  (chain = chain
    .then(f)
    .catch((e) =>
      say(
        e.code === 'quota_exceeded'
          ? 'O espaço do app encheu. Apague cartões antigos.'
          : 'Não consegui salvar. Confira a internet e tente de novo.',
      ),
    ));
const saveS = () => {
  const o = { ...S };
  save(() => db.doc('settings/main').set(o));
};

// The level of the learner, A1 until the test says otherwise.
const lvl = () => (LV.includes(S.level) ? S.level : 'A1');
const deckOf = (c) => c.deck || c.tag || 'manual';

// The name of a deck, from its id.
const nameOf = (id) => {
  const m = /^([ABC][12])-([1-5])$/.exec(id);
  return decks[id]?.name || OLD[id] || (m ? TRAIL[m[1]][m[2] - 1] : 'Baralho');
};
const pool = () => cards.filter((c) => (study ? deckOf(c) === study : !decks[deckOf(c)]?.off));
let extra = 0;
const newLeft = () => S.limit + extra - (days[key(Date.now())]?.novo || 0);
const Q = () => queue(pool(), Date.now(), newLeft());

// What to tell the learner when the AI fails.
const aiErr = (e) =>
  e?.code === 'no_key'
    ? 'Conecte uma IA em Ajustes para usar o professor.'
    : e?.code === 'no_credit'
      ? 'Sua conta nesse provedor está sem crédito.'
      : e?.code === 'bad_model'
        ? 'Esse modelo não está disponível para a sua chave. Escolha outro em Ajustes.'
        : e?.code === 'bad_key'
          ? 'A chave de API não foi aceita. Confira em Ajustes.'
          : e?.code === 'rate_limited'
            ? 'Muitos pedidos seguidos. Tente daqui a pouco.'
            : e?.code === 'not_granted'
              ? 'A IA está desligada para este app. Libere em Permissões.'
              : 'A IA não respondeu agora. Tente de novo.';

// One line about the learner, sent in every prompt.
const who = () =>
  'O aluno é brasileiro e está no nível ' +
  lvl() +
  ' do quadro europeu.' +
  (S.goal ? ' Objetivo dele: ' + JSON.stringify(S.goal) + '.' : ' Trabalha com TI.');
