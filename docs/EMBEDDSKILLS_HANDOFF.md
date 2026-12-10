# Embeddskills integration handoff

Use the [Managed Exam v1 contract](MANAGED_EXAM.md) behind Embeddskills' existing student sign-in. The adapter and backend changes belong in Embeddskills. The RecallForge demo uses an in-memory fixture and does not connect to Embeddskills.

1. **Open an assigned test.** Mount the built module after student sign-in and pass the assignment reference from Embeddskills. Implement `openAttempt` using the current student session. Enforce roster and assignment access and return a pinned attempt and student-safe question list with stable question and option IDs.
2. **Prepare the staff upload.** Keep the existing admin upload as the intake point. Validate and version the pack server-side, retain the answer key privately, derive the student view, and reject timed, multi-select, weighted or negative-mark tests for Managed Exam v1. The original uploaded Pack v2 need not change.
3. **Grade and save.** Implement `submitAttempt` using server-side grading for the pinned version and persist one authorised result per accepted submission. Enforce the documented idempotency rules: the same submission ID with the same payload returns the already-saved result, even if the initial response was lost.
4. **Open history.** Pass a reference from the student's existing result history to `getResult`. Recheck result ownership and the release policy. Return only permitted score and review fields. Do not create an attempt in the history path. Unmount on host navigation or sign-out.

Before rollout, verify the mapping against real Embeddskills sessions, roster access, staff uploads, concurrent retries, and result/feedback permissions. No endpoint or live integration is assumed here.
