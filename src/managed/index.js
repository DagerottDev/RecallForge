import {MANAGED_EXAM_ADAPTER_VERSION, readAttempt, readResult} from './contract.js';

export {MANAGED_EXAM_ADAPTER_VERSION};

const markup = `
  <section class="managed card" lang="en" aria-labelledby="title">
    <header><h2 id="title" tabindex="-1">Managed exam</h2></header>
    <p id="status" class="message" role="status"></p>
    <p id="error" class="message error" role="alert"></p>
    <button id="retry-open" type="button" hidden>Retry</button>
    <div id="exam" hidden>
      <p class="muted">Unsent answers are held on this page. Closing or reloading it can lose them.</p>
      <div class="exam-layout">
        <div class="question-panel">
          <p class="muted" id="question-number"></p>
          <h3 id="question-text" tabindex="-1" aria-describedby="question-number"></h3>
          <fieldset class="options"><legend class="sr-only">Choose one answer</legend><div id="choices" class="options"></div></fieldset>
          <div class="row wrap question-actions">
            <button id="previous" type="button">Previous</button>
            <button id="flag" type="button" aria-pressed="false">Flag for review</button>
            <button id="next" type="button">Next</button>
          </div>
        </div>
        <nav class="palette" aria-labelledby="palette-title">
          <h3 id="palette-title">Questions</h3>
          <p id="progress" class="muted"></p>
          <div id="palette" class="palette-grid"></div>
          <p class="legend">✓ Answered &nbsp; ⚑ Flagged</p>
        </nav>
      </div>
      <footer class="submit-actions">
        <p id="submit-status" class="message" role="status"></p>
        <p id="submit-error" class="message error" role="alert"></p>
        <div class="row wrap">
          <button id="submit" type="button" class="primary">Submit exam</button>
          <button id="retry-submit" type="button" class="primary" hidden>Retry submission</button>
        </div>
      </footer>
    </div>
    <div id="result" hidden></div>
    <dialog aria-labelledby="confirm-title" aria-describedby="confirm-message">
      <h1 id="confirm-title">Submit this exam?</h1>
      <p id="confirm-message"></p>
      <form method="dialog" class="row wrap">
        <button value="cancel" autofocus>Keep reviewing</button>
        <button value="submit" class="primary">Submit answers</button>
      </form>
    </dialog>
  </section>`;

const outcomes = {correct: 'Correct', incorrect: 'Incorrect', unanswered: 'Unanswered'};

export function mountManagedExam(container, {adapter, assignmentRef, resultRef} = {}) {
  if (container?.nodeType !== 1 || !container.isConnected) throw new TypeError('Pass a connected container element');
  const openingResult = resultRef !== undefined;
  const reference = openingResult ? resultRef : assignmentRef;
  if ((openingResult && assignmentRef !== undefined) || typeof reference !== 'string' || !reference.trim()) {
    throw new TypeError('Pass exactly one non-empty assignmentRef or resultRef');
  }
  if (adapter?.version !== MANAGED_EXAM_ADAPTER_VERSION
      || !['openAttempt', 'submitAttempt', 'getResult'].every(method => typeof adapter[method] === 'function')) {
    throw new TypeError('Pass a Managed Exam v1 adapter');
  }

  const doc = container.ownerDocument;
  const initialFocus = doc.activeElement;
  const host = doc.createElement('recallforge-managed');
  const root = host.attachShadow({mode: 'open'});
  root.innerHTML = markup;
  const style = doc.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('./managed-exam.css', import.meta.url);
  root.prepend(style);
  container.append(host);

  const $ = id => root.getElementById(id);
  const dialog = root.querySelector('dialog');
  const controller = new AbortController();
  const {signal} = controller;
  const answers = new Map();
  const flags = new Set();
  let attempt;
  let submission;
  let submitting = false;
  let index = 0;

  function listen(element, event, callback) {
    element.addEventListener(event, callback, {signal});
  }

  function showError(code, operation) {
    const messages = {
      'access-denied': 'Access denied. Check with the organisation that assigned this exam.',
      unsupported: 'This exam is unsupported. Managed Exam only supports untimed, single-answer questions worth one point with no penalty.',
      conflict: 'This attempt is no longer available for submission. Check your host’s result history or contact your exam provider.',
      'invalid-response': 'The exam provider returned a response this viewer could not read.',
    };
    if (operation === 'submission') {
      $('submit-status').textContent = '';
      $('submit-error').textContent = code === 'conflict' ? messages.conflict
        : `${Object.hasOwn(messages, code) ? `${messages[code]} ` : ''}We could not confirm your submission. Your answers are still on this page. Retry to send the same answers.`;
    } else {
      $('status').textContent = '';
      $('error').textContent = Object.hasOwn(messages, code) ? messages[code] : `The ${operation} is unavailable. Try again.`;
    }
  }

  async function open() {
    const retry = $('retry-open');
    const focusOnReady = doc.activeElement === initialFocus || root.activeElement === retry;
    retry.hidden = true;
    $('error').textContent = '';
    $('status').textContent = openingResult ? 'Loading result' : 'Loading exam';
    try {
      const response = openingResult
        ? await adapter.getResult(reference, {signal})
        : await adapter.openAttempt(reference, {signal});
      if (signal.aborted) return;
      if (openingResult) renderResult(readResult(response));
      else {
        attempt = readAttempt(response);
        $('title').textContent = attempt.title;
        $('exam').hidden = false;
        renderQuestion();
      }
      $('status').textContent = '';
      if (focusOnReady && (doc.activeElement === initialFocus || doc.activeElement === doc.body)) $('title').focus();
    } catch (error) {
      if (signal.aborted) return;
      showError(error?.code, openingResult ? 'result' : 'exam');
      retry.hidden = ['unsupported', 'conflict'].includes(error?.code);
      if (focusOnReady && !retry.hidden && doc.activeElement === doc.body) retry.focus();
    }
  }

  function renderPalette() {
    $('progress').textContent = `${answers.size} of ${attempt.questions.length} answered`;
    $('flag').setAttribute('aria-pressed', String(flags.has(attempt.questions[index].id)));
    const palette = $('palette');
    attempt.questions.forEach(({id}, position) => {
      let button = palette.children[position];
      if (!button) {
        button = doc.createElement('button');
        button.type = 'button';
        button.append(String(position + 1));
        const indicator = doc.createElement('span');
        indicator.setAttribute('aria-hidden', 'true');
        button.append(indicator);
        button.dataset.position = String(position);
        palette.append(button);
      }
      const answered = answers.has(id);
      const flagged = flags.has(id);
      button.classList.toggle('current', position === index);
      button.classList.toggle('answered', answered);
      button.classList.toggle('flagged', flagged);
      button.setAttribute('aria-current', String(position === index));
      button.setAttribute('aria-label', `${position + 1}: ${answered ? 'Answered' : 'Unanswered'}${flagged ? ', flagged' : ''}`);
      button.lastElementChild.textContent = `${answered ? '✓' : ''}${flagged ? '⚑' : ''}`;
    });
  }

  function renderQuestion() {
    const question = attempt.questions[index];
    $('question-number').textContent = `Question ${index + 1} of ${attempt.questions.length}`;
    $('question-text').textContent = question.prompt;
    $('previous').disabled = index === 0;
    $('next').disabled = index === attempt.questions.length - 1;
    $('choices').replaceChildren(...question.options.map((option, i) => {
      const label = doc.createElement('label');
      label.className = 'option';
      const input = doc.createElement('input');
      input.type = 'radio';
      input.name = 'answer';
      input.value = String(i);
      input.checked = answers.get(question.id) === option.id;
      const text = doc.createElement('span');
      text.textContent = option.text;
      label.append(input, text);
      return label;
    }));
    renderPalette();
  }

  function navigate(position) {
    if (position < 0 || position >= attempt.questions.length) return;
    index = position;
    renderQuestion();
    $('question-text').focus();
  }

  function renderResult(result) {
    $('exam').hidden = true;
    $('title').textContent = `${result.title}: Result`;
    const panel = $('result');
    panel.hidden = false;
    function append(parent, tag, text, className = '') {
      const node = doc.createElement(tag);
      node.textContent = text;
      if (className) node.className = className;
      parent.append(node);
      return node;
    }
    append(panel, 'p', 'Result saved', 'muted');
    if (result.score) {
      append(panel, 'h3', 'Score');
      append(panel, 'p', `${result.score.earned} / ${result.score.total}`, 'big-score');
    }
    if (result.review?.length) {
      append(panel, 'h3', 'Answer review');
      for (const item of result.review) {
        const card = append(panel, 'article', '', 'review');
        append(card, 'h4', item.prompt);
        if (item.outcome) {
          append(card, 'p', outcomes[item.outcome]);
          if (item.outcome !== 'unanswered') card.classList.add(item.outcome === 'correct' ? 'correct' : 'wrong');
        }
        if (item.selectedAnswer) append(card, 'p', `Your answer: ${item.selectedAnswer}`);
        if (item.correctAnswer) append(card, 'p', `Correct answer: ${item.correctAnswer}`);
        if (item.explanation) append(card, 'p', item.explanation);
      }
    }
    if (!result.score && !result.review?.length) append(panel, 'p', 'No score or answer review was provided.');
  }

  async function submit() {
    if (!attempt || submitting || signal.aborted) return;
    submission ??= Object.freeze({
      attemptId: attempt.attemptId,
      testVersion: attempt.testVersion,
      submissionId: crypto.getRandomValues(new Uint32Array(4)).join('-'),
      answers: Object.freeze(Object.fromEntries(answers)),
    });
    submitting = true;
    $('choices').closest('fieldset').disabled = true;
    $('flag').disabled = true;
    $('submit').hidden = true;
    $('retry-submit').hidden = true;
    $('submit-error').textContent = '';
    $('submit-status').textContent = 'Submitting answers';
    try {
      const response = await adapter.submitAttempt(submission, {signal});
      if (signal.aborted) return;
      const result = readResult(response, attempt);
      renderResult(result);
      $('submit-status').textContent = '';
      clearAttempt();
      $('title').focus();
    } catch (error) {
      if (signal.aborted) return;
      showError(error?.code, 'submission');
      $('retry-submit').hidden = error?.code === 'conflict';
      if (!$('retry-submit').hidden && doc.activeElement === doc.body) $('retry-submit').focus();
    } finally {
      submitting = false;
    }
  }

  function clearAttempt() {
    attempt = submission = undefined;
    answers.clear();
    flags.clear();
    $('choices').replaceChildren();
    $('palette').replaceChildren();
    $('question-text').textContent = '';
  }

  listen($('choices'), 'change', event => {
    if (submission) return;
    const question = attempt.questions[index];
    answers.set(question.id, question.options[Number(event.target.value)].id);
    renderPalette();
  });
  listen($('flag'), 'click', () => {
    const id = attempt.questions[index].id;
    if (flags.has(id)) flags.delete(id);
    else flags.add(id);
    renderPalette();
  });
  listen($('previous'), 'click', () => navigate(index - 1));
  listen($('next'), 'click', () => navigate(index + 1));
  listen($('palette'), 'click', event => {
    const button = event.target.closest('button');
    if (button) navigate(Number(button.dataset.position));
  });
  listen($('submit'), 'click', () => {
    if (dialog.open || submission) return;
    const unanswered = attempt.questions.length - answers.size;
    $('confirm-message').textContent = unanswered
      ? `You have ${unanswered} unanswered ${unanswered === 1 ? 'question' : 'questions'}. You can review them now or submit as is.`
      : 'All questions are answered. You cannot change your answers after submitting.';
    dialog.returnValue = '';
    dialog.showModal();
  });
  listen(dialog, 'close', () => { if (dialog.returnValue === 'submit') void submit(); });
  listen($('retry-submit'), 'click', () => { if (submission) void submit(); });
  listen($('retry-open'), 'click', () => { if (!$('retry-open').hidden) void open(); });
  void open();

  return {
    unmount() {
      if (signal.aborted) return;
      controller.abort();
      if (dialog.open) dialog.close();
      clearAttempt();
      root.replaceChildren();
      host.remove();
    },
  };
}
