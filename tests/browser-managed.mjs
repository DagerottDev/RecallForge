import assert from 'node:assert/strict';

export async function checkManaged(browser, base, output) {
  const context = await browser.newContext({viewport: {width: 390, height: 844}});
  try {
    const page = await context.newPage();
    const errors = [];
    const external = [];
    const dataRequests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (!request.url().startsWith(`${base}/`)) external.push(request.url());
      if (['xhr', 'fetch', 'beacon'].includes(request.resourceType())) dataRequests.push(request.url());
    });
    await page.addInitScript(() => {
      localStorage.setItem('exam-engine:v2:resume', 'personal data sentinel');
      window.storageCalls = [];
      for (const [prototype, methods] of [[Storage.prototype, ['getItem', 'setItem', 'removeItem', 'clear']], [IDBFactory.prototype, ['open', 'deleteDatabase']]]) {
        for (const method of methods) {
          const original = prototype[method];
          prototype[method] = function (...args) {
            window.storageCalls.push(method);
            return original.apply(this, args);
          };
        }
      }
    });
    await page.goto(`${base}/output/managed-exam/demo.html`);
    const button = name => page.getByRole('button', {name, exact: true});
    const start = button('Open assigned exam');
    await page.keyboard.press('Tab');
    assert.equal(await start.evaluate(el => el.matches(':focus-visible')), true);
    await page.keyboard.press('Enter');
    const question = page.getByRole('heading', {name: 'What is 2 + 2?'});
    await question.waitFor();
    await page.locator('recallforge-managed link').evaluate(link => {
      if (link.sheet) return;
      return new Promise((resolve, reject) => {
        link.addEventListener('load', resolve, {once: true});
        link.addEventListener('error', reject, {once: true});
      });
    });
    assert.deepEqual(await page.locator('recallforge-managed [role="alert"]').evaluateAll(nodes => nodes.map(node => node.offsetHeight)), [0, 0]);
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({width, height: 844});
      const columns = await page.locator('recallforge-managed .exam-layout').evaluate(el => getComputedStyle(el).gridTemplateColumns);
      assert.equal(columns.split(' ').length, width === 390 ? 1 : 2);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), true);
    }
    await page.setViewportSize({width: 390, height: 844});
    const firstOption = page.getByRole('radio', {name: '3', exact: true});
    const radio = await firstOption.boundingBox();
    assert.ok(radio.width <= 24 && radio.height <= 24, 'Radio should not inherit full-width text field styles');
    assert.ok(await firstOption.evaluate(input => input.parentElement.offsetHeight >= 44), 'Option label is the full tap target');
    await firstOption.focus();
    await page.keyboard.press('Space');
    assert.equal(await firstOption.isChecked(), true);
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.getByRole('radio', {name: '4', exact: true}).isChecked(), true);
    const flag = button('Flag for review');
    await flag.focus();
    await page.keyboard.press('Space');
    assert.equal(await flag.getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', {name: '1: Answered, flagged', exact: true}).waitFor();
    await button('Next').focus();
    await page.keyboard.press('Enter');
    await page.getByText('Question 2 of 2', {exact: true}).waitFor();
    await button('Previous').click();
    assert.equal(await page.getByRole('radio', {name: '4', exact: true}).isChecked(), true);
    await page.getByRole('button', {name: '2: Unanswered', exact: true}).click();
    const submit = button('Submit exam');
    await submit.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', {name: 'Submit this exam?'});
    await dialog.getByText('1 unanswered question', {exact: false}).waitFor();
    const cancel = button('Keep reviewing');
    assert.equal(await cancel.evaluate(el => el.matches(':focus')), true);
    await page.keyboard.press('Escape');
    await dialog.waitFor({state: 'hidden'});
    assert.equal(await submit.evaluate(el => el.matches(':focus')), true);
    await page.keyboard.press('Enter');
    await dialog.getByRole('button', {name: 'Submit answers'}).click();
    await page.getByRole('alert').filter({hasText: 'could not confirm'}).waitFor();
    assert.equal(await page.getByText('Result saved', {exact: true}).count(), 0);
    await page.getByRole('button', {name: '1: Answered, flagged', exact: true}).click();
    assert.equal(await page.getByRole('radio', {name: '4', exact: true}).isChecked(), true);
    assert.equal(await page.getByRole('radio', {name: '4', exact: true}).isDisabled(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), true);
    await page.screenshot({path: `${output}/managed-retry-390.png`, fullPage: true});
    await button('Retry submission').click();
    await page.getByText('Result saved', {exact: true}).waitFor();
    await page.getByText('1 / 2', {exact: true}).waitFor();
    await page.getByText('Correct answer: 4', {exact: true}).waitFor();
    assert.equal(await page.getByText('Correct answer:', {exact: false}).count(), 1);
    await button('Open saved result').click();
    await page.getByText('Result saved', {exact: true}).waitFor();
    assert.equal(await page.getByRole('radio').count(), 0);
    await button('Unmount exam').click();
    assert.equal(await page.locator('recallforge-managed').count(), 0);

    await checkAdapterCalls(page, base);
    assert.deepEqual(await page.evaluate(() => window.storageCalls), []);
    assert.equal(await page.evaluate(() => localStorage['exam-engine:v2:resume']), 'personal data sentinel');
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    assert.deepEqual(dataRequests, []);
    console.log('managed: 390/768/1440 px layout, keyboard/navigation/confirmation, fixture lost response and saved result, stable retry, adapter errors, abort, and isolated data');
  } finally {
    await context.close();
  }
}

async function checkAdapterCalls(page, base) {
  await page.evaluate(async url => {
    const {mountManagedExam} = await import(url);
    const container = document.createElement('div');
    document.body.append(container);
    const rules = {timing: 'untimed', selection: 'single', points: 1, negativePoints: 0};
    const attempt = {attemptId: 'a', testVersion: 'v', title: 'Adapter test', rules, questions: [
      {id: '__proto__', prompt: '<b>Question</b>', options: [{id: 'o0', text: 'Zero'}, {id: 'o1', text: 'One'}]},
    ]};
    const calls = {open: [], submit: [], result: [], aborted: false, submitAborted: false};
    const result = {resultId: 'r', attemptId: 'a', testVersion: 'v', title: 'Adapter test'};
    const adapter = {
      version: 1,
      async openAttempt(ref, {signal}) {
        calls.open.push(ref);
        if (ref === 'blocked') throw Object.assign(new Error('Private details'), {code: 'access-denied'});
        if (ref === 'temporary' && calls.open.filter(ref => ref === 'temporary').length === 1) {
          throw Object.assign(new Error('Try later'), {code: 'unavailable'});
        }
        if (ref === 'timed') return {...attempt, rules: {...rules, timing: 'exam'}};
        if (ref === 'loading') {
          await new Promise(resolve => signal.addEventListener('abort', () => { calls.aborted = true; resolve(); }, {once: true}));
        }
        return attempt;
      },
      async submitAttempt(payload, {signal}) {
        calls.submit.push(JSON.stringify(payload));
        if (calls.submit.length === 1) {
          await new Promise(resolve => { window.failSubmit = resolve; });
          throw Object.assign(new Error('Response lost'), {code: 'unavailable'});
        }
        if (window.waitToAbortSubmit) {
          await new Promise(resolve => signal.addEventListener('abort', () => { calls.submitAborted = true; resolve(); }, {once: true}));
        }
        return result;
      },
      async getResult(ref) { calls.result.push(ref); return result; },
    };
    let handle;
    window.showManaged = target => {
      handle?.unmount();
      handle = mountManagedExam(container, {adapter, ...target});
    };
    window.hideManaged = () => handle.unmount();
    window.managedCalls = calls;
    window.showManaged({assignmentRef: 'opaque-ref'});
  }, `${base}/output/managed-exam/managed-exam.js`);
  const embedded = page.locator('recallforge-managed');
  await embedded.getByRole('heading', {name: '<b>Question</b>'}).waitFor();
  await embedded.getByRole('radio', {name: 'One'}).check();
  await embedded.getByRole('button', {name: 'Submit exam'}).click();
  const confirm = embedded.getByRole('button', {name: 'Submit answers'});
  await confirm.evaluate(button => { button.click(); button.click(); });
  await page.waitForFunction(() => typeof window.failSubmit === 'function');
  assert.equal(await page.evaluate(() => window.managedCalls.submit.length), 1);
  await page.evaluate(() => window.failSubmit());
  await embedded.getByRole('button', {name: 'Retry submission'}).evaluate(button => { button.click(); button.click(); });
  await embedded.getByText('Result saved', {exact: true}).waitFor();
  assert.equal(await embedded.getByText('Score', {exact: true}).count(), 0);
  assert.equal(await embedded.getByRole('heading', {name: 'Answer review'}).count(), 0);
  await page.evaluate(() => window.showManaged({resultRef: 'opaque-result'}));
  await embedded.getByText('Result saved', {exact: true}).waitFor();
  const calls = await page.evaluate(() => window.managedCalls);
  assert.deepEqual(calls.open, ['opaque-ref']);
  assert.deepEqual(calls.result, ['opaque-result']);
  assert.equal(calls.submit.length, 2);
  assert.equal(calls.submit[0], calls.submit[1]);
  const payload = JSON.parse(calls.submit[0]);
  assert.ok(payload.submissionId.length > 0);
  assert.deepEqual(payload, {attemptId: 'a', testVersion: 'v', submissionId: payload.submissionId, answers: {['__proto__']: 'o1'}});
  await page.evaluate(() => window.showManaged({assignmentRef: 'blocked'}));
  await embedded.getByRole('alert').filter({hasText: 'Access denied'}).waitFor();
  assert.equal(await embedded.getByText('Private details').count(), 0);
  await page.evaluate(() => window.showManaged({assignmentRef: 'temporary'}));
  await embedded.getByRole('alert').filter({hasText: 'exam is unavailable'}).waitFor();
  await embedded.getByRole('button', {name: 'Retry', exact: true}).click();
  await embedded.getByRole('heading', {name: '<b>Question</b>'}).waitFor();
  await page.evaluate(() => window.showManaged({assignmentRef: 'timed'}));
  await embedded.getByRole('alert').filter({hasText: 'only supports untimed'}).waitFor();
  await page.evaluate(() => window.showManaged({assignmentRef: 'loading'}));
  await embedded.getByText('Loading exam').waitFor();
  await page.evaluate(() => { window.hideManaged(); window.hideManaged(); });
  assert.equal(await page.evaluate(() => window.managedCalls.aborted), true);
  assert.equal(await embedded.count(), 0);
  await page.evaluate(() => {
    window.waitToAbortSubmit = true;
    window.showManaged({assignmentRef: 'opaque-ref'});
  });
  await embedded.getByRole('button', {name: 'Submit exam'}).click();
  await confirm.click();
  await embedded.getByText('Submitting answers').waitFor();
  await page.evaluate(() => window.hideManaged());
  assert.equal(await page.evaluate(() => window.managedCalls.submitAborted), true);
  assert.equal(await embedded.count(), 0);
}
