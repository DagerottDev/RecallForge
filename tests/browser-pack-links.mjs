import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createPackLink } from '../src/core/pack-link.js';

export async function checkPackLinks(browser, base) {
  const url = `${base}/mcq-exam-website/index.html`;
  const sample = JSON.parse(await readFile(new URL('../mcq-exam-website/sample-mcq-pack.json', import.meta.url), 'utf8'));
  const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  try {
    const author = await context.newPage();
    await author.goto(url);
    await author.getByRole('button', { name: 'Library', exact: true }).click();
    await author.locator('#file-input').setInputFiles({ name: 'fixture.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(sample)) });
    await author.getByRole('button', { name: 'Copy exam link' }).click();
    await author.getByText(/Exam link copied/).waitFor();
    const link = await author.evaluate(() => navigator.clipboard.readText());
    assert.match(link, /#exam=v1\./);

    const recipient = await browser.newContext();
    try {
      const page = await recipient.newPage();
      const requests = [];
      page.on('request', request => requests.push(request.url()));
      await page.goto(link);
      const start = page.getByRole('dialog').getByRole('button', { name: 'Start exam' });
      await start.waitFor();
      assert.equal(await page.locator('#exam-view').isVisible(), false);
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
      await page.getByRole('button', { name: 'Library', exact: true }).click();
      await page.getByText(/Your library starts with one pack/).waitFor();
      await page.goto(link);
      await start.click();
      await page.locator('#exam-view').waitFor();
      assert.match(await page.locator('#exam-timer').innerText(), /^(14|15):\d\d$/);
      assert.equal(requests.some(request => request.includes('#exam=') || !request.startsWith(base)), false);

      const secondPage = await recipient.newPage();
      await secondPage.goto(link);
      await secondPage.getByRole('dialog').getByRole('button', { name: 'Start exam' }).click();
      await secondPage.getByText('Discard the saved session and start a new one?').waitFor();
      await secondPage.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
      assert.equal(await secondPage.locator('#exam-view').isVisible(), false);
    } finally {
      await recipient.close();
    }

    const invalid = await context.newPage();
    await invalid.goto(`${url}#exam=v1.AAAA`);
    await invalid.getByText('Invalid or incomplete exam link.').waitFor();
    await invalid.goto(await createPackLink({ ...sample, questions: [] }, url));
    await invalid.getByText(/Pack validation failed/).waitFor();
    assert.equal(await invalid.getByRole('dialog').count(), 0);

    const offline = await browser.newContext({ offline: true });
    try {
      const halfExam = structuredClone(sample);
      halfExam.questions = Array.from({ length: 40 }, (_, index) => ({
        ...sample.questions[index % sample.questions.length], id: index + 1,
      }));
      halfExam.exam.totalMarks = halfExam.questions.reduce((total, question) => total + question.marks, 0);
      halfExam.timing = { mode: 'exam', examDurationSeconds: 7200 };
      const fileUrl = new URL('../mcq-exam-website/index.html', import.meta.url).href;
      const page = await offline.newPage();
      await page.goto(await createPackLink(halfExam, fileUrl));
      await page.getByText(/40 questions\)\?/).waitFor();
      await page.getByRole('dialog').getByRole('button', { name: 'Start exam' }).click();
      await page.locator('#exam-view').waitFor();
      assert.match(await page.locator('#exam-timer').innerText(), /^(1:59:\d\d|2:00:00|119:\d\d|120:00)$/);
    } finally {
      await offline.close();
    }
    console.log('pack links: clipboard, local decode, explicit start, saved-session guard, invalid link and pack rejection');
  } finally {
    await context.close();
  }
}
