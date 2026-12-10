# Embed RecallForge Managed Exam

Managed Exam is an optional browser module for an assigned, server-graded test or a saved result. The host supplies an adapter that acts for the signed-in student. RecallForge's public viewer and downloadable HTML still run independently as an offline study workspace. Pack v2 is unchanged.

## Build and run the demo

From the repository root with Node.js 22.13.0 or newer:

```sh
npm ci
node scripts/build-managed.mjs
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the local Managed Exam demo](http://127.0.0.1:8000/output/managed-exam/demo.html). Open the assigned exam, answer or flag a question, and submit. The fixture saves the result and simulates losing the first response. Retry the submission, then select **Open saved result**. The second review item shows a question with feedback withheld. Reloading resets the fixture's in-memory records.

The demo is self-contained and uses no backend. Its JavaScript contains fixture answers to simulate one; do not ship the demo or fixture adapter with a real exam.

## Minimal host page

Serve `output/managed-exam/managed-exam.js`, `managed-exam.css`, and `LICENSE` together from a versioned static asset directory you control. Use HTTPS in production (localhost works for development). Import the JavaScript as an ES module; it loads the sibling stylesheet into its shadow root. If the host sets a Content Security Policy, allow the module and stylesheet asset origin in the corresponding directives. The module doesn't need a framework or the public RecallForge app.

In this example, `./host-exam-adapter.js` is supplied by the host. The host already has a signed-in session and references from its assignment and result-history screens.

```html
<button type="button" id="take">Take assigned exam</button>
<button type="button" id="review">Open saved result</button>
<button type="button" id="close">Close exam</button>
<div id="exam"></div>

<script type="module">
  import {mountManagedExam} from '/vendor/recallforge/v1/managed-exam.js';
  import {adapter, assignmentRef, resultRef} from './host-exam-adapter.js';

  const container = document.querySelector('#exam');
  let mounted;

  function show(target) {
    mounted?.unmount();
    mounted = mountManagedExam(container, {adapter, ...target});
  }

  document.querySelector('#take').onclick = () => show({assignmentRef});
  document.querySelector('#review').onclick = () => show({resultRef});
  document.querySelector('#close').onclick = () => {
    mounted?.unmount();
    mounted = undefined;
  };
</script>
```

Give the module a connected container and exactly one reference. It appends its own UI without replacing the host's content. The return value is `{unmount(): void}`. Call it before replacing the mount, removing its container, or signing out. It is safe to call twice. Unmount closes the dialog, removes the UI and its listeners, aborts adapter calls via their signal, and ignores late completions. It discards unsent answers for that mount. Hosts should make that consequence clear before navigating away from an active exam.

## Adapter contract v1

`MANAGED_EXAM_ADAPTER_VERSION` is the numeric export `1`. The adapter is a JavaScript object conforming to this interface (TypeScript notation for reference):

```ts
interface ManagedExamAdapterV1 {
  version: 1;
  openAttempt(assignmentRef: string, options: {signal: AbortSignal}): Promise<Attempt>;
  submitAttempt(submission: Submission, options: {signal: AbortSignal}): Promise<Result>;
  getResult(resultRef: string, options: {signal: AbortSignal}): Promise<Result>;
}

type Attempt = {
  attemptId: string;
  testVersion: string;
  title: string;
  rules: {timing: 'untimed'; selection: 'single'; points: 1; negativePoints: 0};
  questions: {id: string; prompt: string; options: {id: string; text: string}[]}[];
};

type Submission = {
  readonly attemptId: string;
  readonly testVersion: string;
  readonly submissionId: string;
  readonly answers: Readonly<Record<string, string>>; // question ID -> option ID
};

type Result = {
  resultId: string;
  attemptId: string;
  testVersion: string;
  title: string;
  score?: {earned: number; total: number};
  review?: {
    questionId: string;
    prompt: string;
    selectedAnswer?: string;
    correctAnswer?: string;
    explanation?: string;
    outcome?: 'correct' | 'incorrect' | 'unanswered';
  }[];
};
```

Return plain JSON-shaped objects with exactly the documented fields. Omit optional fields when withheld; do not return `null`. Strings must contain a non-whitespace character. IDs and references are opaque, case-sensitive strings. Plain-text display fields are rendered as text, including any HTML-like content. Pass the supplied `signal` to network requests and release adapter resources on abort. Cancelling a request does not undo a server commit.

### `openAttempt(assignmentRef, {signal})`

Resolve the assignment for the signed-in student and return the authorised attempt, pinned to an immutable test version. The server decides whether the student can start or re-enter; repeated opens and lost responses must obey the same attempt policy. Questions must be non-empty, with unique question IDs and at least two options per question. Option IDs are unique within each question. Keep IDs stable within the pinned version even if delivery order changes.

```json
{
  "attemptId": "attempt-184", "testVersion": "cells-v3", "title": "Plant cells",
  "rules": {"timing": "untimed", "selection": "single", "points": 1, "negativePoints": 0},
  "questions": [{
    "id": "q-photosynthesis", "prompt": "Where does photosynthesis occur?",
    "options": [{"id": "o-nucleus", "text": "Nucleus"}, {"id": "o-chloroplast", "text": "Chloroplast"}]
  }]
}
```

Reject timed tests, multi-select items, weighted marks, and negative marks when preparing an assignment or opening it. Never relabel them to fit v1. The browser also rejects unsupported rule values. Build the student payload from an allowlist on the server. The full Pack v2 JSON, answer keys, indices, correctness flags and explanations must never be sent before submission, even in unused fields or assets. The client-side shape check can catch integration mistakes, but any key received by a browser is already disclosed.

### `submitAttempt(submission, {signal})`

```json
{
  "attemptId": "attempt-184", "testVersion": "cells-v3",
  "submissionId": "934498037-3959082138-2164289360-2439707424",
  "answers": {"q-photosynthesis": "o-chloroplast"}
}
```

Missing question IDs are unanswered; an all-unanswered submission has `answers: {}`. Flags and navigation state are local to the mount. Authorise the student against the attempt again, verify the pinned version and permitted question/option IDs, then grade on the server against the private key. Return only after the result is durably recorded. The viewer does not run the offline scorer or calculate missing feedback.

Use `submissionId` as the idempotency key scoped to the authorised attempt. Persist the submission, canonical payload and result atomically, including under concurrent requests. An identical retry must return the same stored `resultId` and authorised result rather than create a new attempt/result. Reject a reused key with different contents as `conflict`. Also enforce the host's attempt limits against a different submission ID for the same attempt. Check for an authorised identical retry before rejecting an attempt as closed. On a timeout or other ambiguous failure, return `unavailable`; don't tell the student the submission failed to save unless the server can establish that. The viewer locks the confirmed answers and reuses the same payload, including its IDs, until a result is confirmed or the mount is closed.

### `getResult(resultRef, {signal})`

Authorise the student's read of a saved result. This operation is read-only: it must never call `openAttempt`, create or restart an attempt, or regrade one. Both result operations use the same shape. A host can accept the returned `resultId` as a result reference or supply its own opaque reference from result history.

```json
{
  "resultId": "result-184", "attemptId": "attempt-184", "testVersion": "cells-v3", "title": "Plant cells",
  "score": {"earned": 1, "total": 1},
  "review": [{
    "questionId": "q-photosynthesis", "prompt": "Where does photosynthesis occur?",
    "selectedAnswer": "Chloroplast", "outcome": "correct"
  }]
}
```

`earned` and `total` are integers (`0 <= earned <= total`, `total >= 1`). On submit, `total` must match the attempt's question count if supplied, and the result IDs for attempt and version must match. Review items may be omitted, partial, or empty. Include each reviewed question at most once, and only questions from that attempt. An item can contain just its ID and prompt; include `correctAnswer` or `explanation` only when release policy permits. Results without a score or review still show that the host confirmed the save. Reopened results use only the data from `getResult`.

### Errors and ownership

Reject an operation with an `Error` carrying a `code`. The module shows its own messages; raw adapter messages are not rendered.

| Code | Meaning and UI behavior |
| --- | --- |
| `access-denied` | Session, assignment or result is inaccessible. Shows access denied and allows a retry if the host restores access on the same page. |
| `unavailable` | Temporary failure or unknown save outcome. Offers a retry; a submission retry resends the original payload. Unknown errors use the same retry behavior. |
| `unsupported` | Exam is outside v1 rules. No attempt is rendered and opening is not retried. Return this at open time. |
| `conflict` | Attempt cannot proceed (e.g. closed attempt or mismatched idempotency payload). Shows a terminal message directing the student to host result history/support. |

The client reports malformed responses as `invalid-response` and lets the student retry. Invalid mount arguments or an incompatible adapter version throw `TypeError` synchronously. The module ignores any completion after unmount.

The host owns credentials, staff upload and validation, roster/cohort permissions, assignment and attempt policy, pinned test versions, grading, result history, and feedback release. Do not place credentials or submitted answers in URLs. The module keeps managed data in page memory and calls only the supplied adapter for exam data. It does not write to RecallForge's IndexedDB or localStorage, backups, revision, or analytics. After a reload or unmount, use the host's normal assignment and result history to recover a confirmed result; unsent answers cannot be recovered.

See [the Embeddskills handoff](EMBEDDSKILLS_HANDOFF.md) for the first host's mapping.
