import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';

const sample = JSON.parse(readFileSync(new URL('../mcq-exam-website/sample-mcq-pack.json', import.meta.url)));

test('pack links round-trip UTF-8 data without local attachments', async () => {
  const { createPackLink, readPackLink } = await import('../src/core/pack-link.js');
  const pack = structuredClone(sample);
  pack.exam.title = 'VaR — 日本語';
  const expected = structuredClone(pack);
  pack.questions[0].sourceBindings = [{ sourceId: 'local-file' }];
  const link = new URL(await createPackLink(pack, 'https://example.test/RecallForge/#old'));
  assert.match(link.hash, /^#exam=v1\.[A-Za-z0-9_-]+$/);
  assert.deepEqual(await readPackLink(link.hash), expected);
  assert.deepEqual(pack.questions[0].sourceBindings, [{ sourceId: 'local-file' }]);
});

test('pack links reject corrupt, unsupported and oversized payloads', async () => {
  const { readPackLink } = await import('../src/core/pack-link.js');
  assert.equal(await readPackLink('#about'), null);
  await assert.rejects(readPackLink('#exam=v2.AAAA'), /version/i);
  await assert.rejects(readPackLink('#exam=v1.AAAA'), /invalid/i);
  await assert.rejects(readPackLink(`#exam=v1.${'A'.repeat(256 * 1024 + 1)}`), /large/i);
  const compressed = gzipSync(' '.repeat(5 * 1024 * 1024 + 1)).toString('base64url');
  await assert.rejects(readPackLink(`#exam=v1.${compressed}`), /large/i);
});
