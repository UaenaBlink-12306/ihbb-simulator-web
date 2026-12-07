const test = require('node:test');
const assert = require('node:assert/strict');
const { summarize, selectQuestions } = require('../session-review');

const item = (id) => ({ id, question: 'Question ' + id, answer: id, aliases: [] });
const shifted = {
  items: ['right', 'wrong', 'pending', 'unanswered'],
  results: [true, false, null],
  total: 2,
  correct: 1
};

test('summary excludes pending and unsubmitted questions from accuracy and missed counts', () => {
  assert.deepEqual(summarize(shifted), { correct: 1, missed: 1, pending: 1, accuracy: 50 });
  assert.deepEqual(summarize({ results: [null] }), { correct: 0, missed: 0, pending: 1, accuracy: null });
  assert.deepEqual(summarize({ total: 10, correct: 8 }), { correct: 8, missed: 2, pending: 0, accuracy: 80 });
});

test('retry selects precisely the misses in the selected session', () => {
  assert.deepEqual(selectQuestions(shifted, true, item), [item('wrong')]);
  assert.deepEqual(selectQuestions({ ...shifted, results: [true, null] }, true, item), []);
});

test('replays the original details when the set is edited or removed', () => {
  const record = { items: ['changed', 'deleted'], results: [false, false], meta: [
    { question_text: 'Original prompt', expected_answer: 'Original answer', aliases: ['old alias'], instructions: ['prompt on X'] },
    { question_text: 'Deleted prompt', expected_answer: 'Deleted answer', category: 'Europe' }
  ] };
  const rows = selectQuestions(record, true, id => id === 'deleted' ? null : item(id));
  assert.deepEqual(rows.map(r => r.question), ['Original prompt', 'Deleted prompt']);
  assert.deepEqual(rows[0].aliases, ['old alias']);
  assert.deepEqual(rows[0].instructions, ['prompt on X']);
  assert.equal(rows[1].meta.category, 'Europe');
});

test('legacy sessions can resolve bank items without saved snapshots', () => {
  assert.deepEqual(selectQuestions({ items: ['right', 'missing', 'wrong'], results: [true, false, false] },
    true, id => id === 'missing' ? null : item(id)), [item('wrong')]);
});
