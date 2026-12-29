// Spaced repetition and word comparison. Pure functions: no page, no storage.

const DAY = 864e5;
const NUM = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const TEN = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const num = (w) => {
  const n = +w;
  if (!/^\d{1,2}$/.test(w)) return [w];
  if (n < 20) return [NUM[n]];
  return n % 10 ? [TEN[(n / 10) | 0], NUM[n % 10]] : [TEN[n / 10]];
};

// Normalizes a sentence for comparison: no accents, contractions opened, numbers written out.
const words = (s) =>
  String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\bcan't\b|\bcannot\b/g, 'can not')
    .replace(/\bwon't\b/g, 'will not')
    .replace(/n't\b/g, ' not')
    .replace(/'m\b/g, ' am')
    .replace(/'re\b/g, ' are')
    .replace(/'ve\b/g, ' have')
    .replace(/'ll\b/g, ' will')
    .replace(/\b(he|she|it|that|there|here|what|who|where)'s\b/g, '$1 is')
    .replace(/[^a-z0-9']+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .flatMap(num);

/** Aligns what was said with the expected sentence (longest common subsequence of words). */
function compare(want, said) {
  const a = words(want);
  const b = words(said);
  const L = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ok = a.map(() => false);
  let i = 0;
  let j = 0;
  let hit = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      ok[i] = true;
      hit++;
      i++;
      j++;
    } else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  return { ok, extra: b.length - hit, score: Math.round((100 * hit) / Math.max(a.length, b.length, 1)) };
}

// A study day starts at 4 a.m., so a late-night review still counts for the same day.
const dayStart = (t) => {
  const d = new Date(t - 4 * 36e5);
  d.setHours(4, 0, 0, 0);
  return +d;
};

// The start of the study day, n days after t.
const plus = (t, n) => {
  const d = new Date(dayStart(t));
  d.setDate(d.getDate() + n);
  return +d;
};

// The study day of a moment, as YYYY-MM-DD.
const key = (t) => {
  const d = new Date(t - 4 * 36e5);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

/** Next state of a card after a grade: 0 wrong, 1 hard, 2 good, 3 easy. A variation of SM-2. */
function next(c, g, now) {
  const iv = c.ivl || 0;
  const e = c.ease || 2.5;
  const o = { reps: (c.reps || 0) + 1, lapses: c.lapses || 0, ease: e, ivl: iv, last: now };
  if (g === 0) {
    if (iv >= 1) o.lapses++;
    o.ivl = 0;
    o.ease = Math.max(1.3, e - 0.2);
    o.due = now + 6e4;
    return o;
  }
  if (g === 1 && iv < 1) {
    o.due = now + 10 * 6e4;
    return o;
  }
  const hard = Math.max(iv + 1, Math.round(iv * 1.2));
  const good = iv < 1 ? 1 : Math.max(hard + 1, Math.round(iv * e));
  const easy = iv < 1 ? 4 : Math.max(good + 1, Math.round(iv * e * 1.3));
  o.ivl = [0, hard, good, easy][g];
  if (g === 1) o.ease = Math.max(1.3, e - 0.15);
  if (g === 3) o.ease = e + 0.15;
  o.due = plus(now, o.ivl);
  return o;
}

/** Cards to study now: overdue first, then the new ones of the day, then the ones that come back in minutes. */
function queue(cards, now, newLeft) {
  const seen = cards.filter((c) => c.reps);
  const due = seen.filter((c) => c.due <= now).sort((a, b) => a.due - b.due);
  const fresh = cards
    .filter((c) => !c.reps)
    .sort((a, b) => (a.order ?? 1e15) - (b.order ?? 1e15) || (a.created || 0) - (b.created || 0))
    .slice(0, Math.max(0, newLeft));
  const soon = seen.filter((c) => c.due > now && c.ivl < 1).sort((a, b) => a.due - b.due);
  return [...due, ...fresh, ...soon];
}
