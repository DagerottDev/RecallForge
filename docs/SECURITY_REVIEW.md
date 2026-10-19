# Security review — RecallForge 2.1.1

Reviewed on October 19, 2026. The Standard source scan covered the current first-party application, generator validator, tests, schemas, samples, documentation, build and CI configuration. Two low-severity local availability findings were reproduced and addressed.

## Changes

- Imported packs now reject malformed optional display text and shuffle seeds before saving. JavaScript and Python validators follow the existing schema's string/integer contracts.
- Backup validation rejects malformed attempt, notebook and draft display metadata, including draft timing/scoring values. Empty drafts and sparse historical attempt records remain supported; the progress UI requires snapshots before presenting detailed contexts.
- Topic analytics uses a dictionary without inherited properties. Names such as `constructor`, `toString` and `__proto__` now aggregate normally, including result submission and saved-attempt reopening.

The import failures required a learner to select an attacker-supplied file. No script execution, exfiltration, administrative credential exposure or destruction of stored data was established. The fixes preserve storage keys, schema 2.0, backup version 1, the `examengine-backup` envelope and consent-based analytics.

## Verification

- `npm run verify`: 44 Node tests, 9 Python tests and sample validation passed.
- `npm run build`, `npm run build:check` and `git diff --check`: passed.
- `npm run test:browser`: four offline samples, intercepted production analytics, 9 storage checks, 17 workflow checks, file startup, encrypted backup restore, PDF pages and expired-session resume passed. The security regressions exercise malformed pack/backup rejection, sparse-history restore/reload, and inherited topic submission/reopening.
- Independent patch review identified draft numeric metadata and shuffle-seed variants; both were corrected and covered by focused regressions.
- `npm audit --json`: zero known vulnerabilities across the locked dependency graph on October 19, 2026. Dependency names/versions were sent to npm with explicit approval.

The source scan examined revision `2563755f6d0520529915357f7fbd89fc88f316c4`; the fixes are included in the 2.1.1 release. Browser tests used isolated Chromium contexts and disposable data. Third-party PDF.js/worker implementation, font/image binaries and native codec internals were not exhaustively audited. Firefox, Safari and physical-device acceptance were not run. See [E2E_REPORT](E2E_REPORT.md) for existing platform limits.
