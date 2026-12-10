import {MANAGED_EXAM_ADAPTER_VERSION} from './managed-exam.js';

const attempt = {
  attemptId: 'fixture-attempt',
  testVersion: 'fixture-v1',
  title: 'Arithmetic check',
  rules: {timing: 'untimed', selection: 'single', points: 1, negativePoints: 0},
  questions: [
    {id: 'sum', prompt: 'What is 2 + 2?', options: [{id: 'three', text: '3'}, {id: 'four', text: '4'}]},
    {id: 'product', prompt: 'What is 3 × 2?', options: [{id: 'five', text: '5'}, {id: 'six', text: '6'}]},
  ],
};

const failure = code => Object.assign(new Error(code), {code});

// The fixture simulates a backend in memory. Its key must never be bundled into a real host page.
export function createFixtureAdapter(onConfirmed) {
  let saved;
  const keys = {sum: 'four', product: 'six'};
  return {
    version: MANAGED_EXAM_ADAPTER_VERSION,
    async openAttempt(ref, {signal}) {
      signal.throwIfAborted();
      if (ref !== 'fixture-assignment') throw failure('access-denied');
      if (saved) throw failure('conflict');
      return structuredClone(attempt);
    },
    async submitAttempt(payload, {signal}) {
      signal.throwIfAborted();
      const {attemptId, testVersion, submissionId, answers} = payload;
      if (attemptId !== attempt.attemptId || testVersion !== attempt.testVersion) throw failure('conflict');
      const encoded = JSON.stringify(payload);
      if (saved) {
        if (encoded !== saved.encoded) throw failure('conflict');
        onConfirmed(saved.result.resultId);
        return structuredClone(saved.result);
      }
      const [sum] = attempt.questions;
      const selectedAnswer = sum.options.find(option => option.id === answers.sum)?.text;
      const result = {
        resultId: `fixture-result-${submissionId}`,
        attemptId, testVersion, title: attempt.title,
        score: {earned: attempt.questions.filter(question => keys[question.id] === answers[question.id]).length, total: attempt.questions.length},
        review: [
          {questionId: sum.id, prompt: sum.prompt, ...(selectedAnswer ? {selectedAnswer} : {}), correctAnswer: '4', explanation: 'Adding two pairs gives four.', outcome: !selectedAnswer ? 'unanswered' : answers.sum === keys.sum ? 'correct' : 'incorrect'},
          {questionId: 'product', prompt: attempt.questions[1].prompt},
        ],
      };
      saved = {encoded, result};
      throw failure('unavailable');
    },
    async getResult(ref, {signal}) {
      signal.throwIfAborted();
      if (ref !== saved?.result.resultId) throw failure('access-denied');
      return structuredClone(saved.result);
    },
  };
}
