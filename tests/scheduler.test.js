// Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

// The app uses classic scripts, so the file is evaluated and its functions are returned.
const source = readFileSync(join(__dirname, '../js/app/scheduler.js'), 'utf8');
const { words, compare, next, queue, DAY } = new Function(source + '\nreturn { words, compare, next, queue, DAY };')();
const now = new Date(2026, 0, 15, 12).getTime();

test('a sentence compares the same with contractions, accents and digits', () => {
  assert.deepEqual(words("I can't, she's 25"), words('i can not she is twenty five'));
  assert.equal(compare("I've got 3 cards.", 'i have got three cards').score, 100);
});

test('compare points at the word that was missed', () => {
  const { ok, score } = compare('She works at home', 'she work at home');
  assert.deepEqual(ok, [true, false, true, true]);
  assert.equal(score, 75);
});

test('a wrong answer comes back in one minute and lowers the ease', () => {
  const card = next({ reps: 3, ivl: 10, ease: 2.5, lapses: 0 }, 0, now);
  assert.equal(card.due, now + 60000);
  assert.equal(card.lapses, 1);
  assert.ok(card.ease < 2.5);
});

test('better grades give longer intervals', () => {
  const [hard, good, easy] = [1, 2, 3].map((g) => next({ reps: 3, ivl: 10, ease: 2.5 }, g, now).ivl);
  assert.ok(10 < hard && hard < good && good < easy);
});

test('the queue brings overdue cards first and respects the limit of new cards', () => {
  const cards = [
    { id: 'new1', order: 1 },
    { id: 'new2', order: 2 },
    { id: 'late', reps: 1, ivl: 1, due: now - DAY },
    { id: 'future', reps: 1, ivl: 5, due: now + DAY },
  ];
  assert.deepEqual(
    queue(cards, now, 1).map((c) => c.id),
    ['late', 'new1'],
  );
});
