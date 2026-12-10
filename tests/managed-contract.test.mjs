import test from 'node:test';
import assert from 'node:assert/strict';

const contract = import('../src/managed/contract.js');

const attempt = {
  attemptId: 'attempt-1', testVersion: 'revision-1', title: 'Plant cells',
  rules: {timing: 'untimed', selection: 'single', points: 1, negativePoints: 0},
  questions: [{id: 'q1', prompt: 'Where does photosynthesis happen?', options: [
    {id: 'o1', text: 'Chloroplast'}, {id: 'o2', text: 'Nucleus'},
  ]}],
};

test('the student contract accepts stable IDs and rejects duplicate IDs and pre-submission feedback', async () => {
  const {readAttempt} = await contract;
  assert.deepEqual(readAttempt(attempt), attempt);
  assert.throws(() => readAttempt({...attempt, title() {}}), {code: 'invalid-response'});
  for (const leak of [{answerIndex: 0}, {answerIndices: [0]}, {correctOptionId: 'o1'}, {explanation: 'Key'}]) {
    assert.throws(() => readAttempt({...attempt, questions: [{...attempt.questions[0], ...leak}]}), {code: 'invalid-response'});
  }
  assert.throws(() => readAttempt({...attempt, questions: [attempt.questions[0], attempt.questions[0]]}), {code: 'invalid-response'});
  const [question] = attempt.questions;
  assert.throws(() => readAttempt({...attempt, questions: [{...question, options: [question.options[0], question.options[0]]}]}), {code: 'invalid-response'});
  assert.throws(() => readAttempt({...attempt, questions: [{...question, options: [{...question.options[0], correct: true}, question.options[1]]}]}), {code: 'invalid-response'});
});

test('timed, multiselect, weighted and negative-mark exams are explicitly unsupported', async () => {
  const {readAttempt} = await contract;
  for (const rule of [{timing: 'exam'}, {selection: 'multiple'}, {points: 2}, {negativePoints: 0.25}]) {
    assert.throws(() => readAttempt({...attempt, rules: {...attempt.rules, ...rule}}), {code: 'unsupported'});
  }
});

test('saved results can withhold all feedback and must match the active attempt on submit', async () => {
  const {readResult} = await contract;
  const result = {resultId: 'result-1', attemptId: attempt.attemptId, testVersion: attempt.testVersion, title: attempt.title};
  assert.deepEqual(readResult(result, attempt), result);
  const released = {...result, score: {earned: 0, total: 1}, review: [{questionId: 'q1', prompt: 'Where?', outcome: 'unanswered'}]};
  assert.deepEqual(readResult(released), released);
  assert.throws(() => readResult({...result, testVersion: 'revision-2'}, attempt), {code: 'invalid-response'});
  assert.throws(() => readResult({...result, score: {earned: 2, total: 1}}), {code: 'invalid-response'});
  assert.throws(() => readResult({...result, review: [{questionId: 'q3', prompt: 'Unknown question'}]}, attempt), {code: 'invalid-response'});
});
