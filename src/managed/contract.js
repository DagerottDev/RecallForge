export const MANAGED_EXAM_ADAPTER_VERSION = 1;

function invalid() {
  throw Object.assign(new Error('Invalid managed exam response'), {code: 'invalid-response'});
}

function snapshot(response) {
  try { return structuredClone(response); }
  catch { invalid(); }
}

const text = value => typeof value === 'string' && value.trim().length > 0;
const list = (value, minimum) => Array.isArray(value) && value.length >= minimum;

function fields(value, required, optional = []) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || !required.every(key => Object.hasOwn(value, key))
      || Object.keys(value).some(key => !required.includes(key) && !optional.includes(key))) invalid();
}

export function readAttempt(response) {
  const attempt = snapshot(response);
  fields(attempt, ['attemptId', 'testVersion', 'title', 'rules', 'questions']);
  const {attemptId, testVersion, title, rules, questions} = attempt;
  fields(rules, ['timing', 'selection', 'points', 'negativePoints']);
  if (rules.timing !== 'untimed' || rules.selection !== 'single' || rules.points !== 1 || rules.negativePoints !== 0) {
    throw Object.assign(new Error('Unsupported managed exam rules'), {code: 'unsupported'});
  }
  if (![attemptId, testVersion, title].every(text) || !list(questions, 1)) invalid();
  const questionIds = new Set();
  for (const question of questions) {
    fields(question, ['id', 'prompt', 'options']);
    const {id, prompt, options} = question;
    if (!text(id) || questionIds.has(id) || !text(prompt) || !list(options, 2)) invalid();
    questionIds.add(id);
    const optionIds = new Set();
    for (const option of options) {
      fields(option, ['id', 'text']);
      if (!text(option.id) || optionIds.has(option.id) || !text(option.text)) invalid();
      optionIds.add(option.id);
    }
  }
  return attempt;
}

export function readResult(response, attempt) {
  const result = snapshot(response);
  fields(result, ['resultId', 'attemptId', 'testVersion', 'title'], ['score', 'review']);
  const {resultId, attemptId, testVersion, title, score, review} = result;
  if (![resultId, attemptId, testVersion, title].every(text)) invalid();
  if (attempt && (attemptId !== attempt.attemptId || testVersion !== attempt.testVersion)) invalid();
  if (Object.hasOwn(result, 'score')) {
    fields(score, ['earned', 'total']);
    if (![score.earned, score.total].every(Number.isSafeInteger)
        || score.earned < 0 || score.total < 1 || score.earned > score.total
        || (attempt && score.total !== attempt.questions.length)) invalid();
  }
  if (Object.hasOwn(result, 'review')) {
    if (!list(review, 0)) invalid();
    const questionIds = attempt && new Set(attempt.questions.map(question => question.id));
    const seen = new Set();
    for (const item of review) {
      fields(item, ['questionId', 'prompt'], ['selectedAnswer', 'correctAnswer', 'explanation', 'outcome']);
      if (!text(item.questionId) || seen.has(item.questionId) || (questionIds && !questionIds.has(item.questionId)) || !text(item.prompt)) invalid();
      for (const key of ['selectedAnswer', 'correctAnswer', 'explanation']) {
        if (Object.hasOwn(item, key) && !text(item[key])) invalid();
      }
      if (Object.hasOwn(item, 'outcome') && !['correct', 'incorrect', 'unanswered'].includes(item.outcome)) invalid();
      seen.add(item.questionId);
    }
  }
  return result;
}
