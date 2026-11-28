# Review gates — two gates, one reconciled outcome

Project approval has two gates, run one after the other:

1. **Reviewer gate** (`Submission.reviewPassed`) — a human reviewer's decision, set by the reviewer dashboard. Comes first.
2. **Fraud gate** (`Project.joeFraudPassed`) — the fraud reviewer's score in Robert (Telescreen's YSWS review desk, which replaced Joe; the `joe*` columns keep their old names), copied in by the fraud polling service. A ship is sent to Robert only once a reviewer approves it, so the fraud team never reviews projects that are rejected for quality anyway. See [Robert integration](#robert-integration) below.

A submission's final outcome (`Submission.approvalStatus`) stays `pending` until both gates have resolved. A reviewer rejection finalizes immediately (nothing goes to Robert); an approval waits for the fraud gate unless the project already has a fraud verdict to reuse. The reconciliation is owned by `SubmissionApprovalService.evaluateAndFinalize()`.

## Truth table

| `reviewPassed` | `joeFraudPassed` | `approvalStatus` | Side effects |
|----------------|------------------|------------------|--------------|
| null | any | pending | none |
| any | null (fraud enabled) | pending | none |
| true | true (or fraud disabled) | approved | Airtable sync, project data copy, Slack, conditional email |
| true | false | rejected (**silent reject**) | none |
| false | any | rejected | rejection Slack + conditional email |

`reviewPassed=null` with `joeFraudPassed=false` only happens when a project's earlier fraud failure carries over (see `preDeterminedFraud` below) or for ships sent to fraud review before it moved behind the reviewer.

The helper CAS's on `approvalStatus='pending'` inside a transaction, so concurrent reviewer + fraud-poll triggers produce exactly one transition.

**Fraud-disabled fallback:** when `FraudReviewService.isEnabled()===false` (no `ROBERT_API_KEY`), the helper treats `joeFraudPassed===null` as `true`. Reviewer approvals finalize immediately.

**Silent reject** is identified downstream by `approvalStatus='rejected' AND reviewPassed=true` — no dedicated column.

## Recording the reviewer verdict

`ReviewerService.reviewSubmission` (`PUT /api/reviewer/submissions/{id}/review`) and `quickApproveSubmission` feed the reviewer gate through `SubmissionApprovalService.recordReviewerDecision()`.

- **`approvalStatus: 'pending'` is not a verdict.** The DTO accepts it so editors can restate a pending row's status, but the service drops it and handles the request as a field-only edit (audit action `update`). Without that, `passed = approvalStatus === 'approved'` recorded it as a rejection.
- **One reviewer verdict per pending submission.** While a submission waits on fraud it is still `approvalStatus='pending'` with `reviewPassed` set. A second verdict on such a row gets `409 Conflict` ("This submission already has a reviewer verdict and is waiting on fraud review"). The review service checks before writing any fields; `recordReviewerDecision` repeats it atomically (`updateMany` where `approvalStatus='pending' AND reviewPassed IS NULL`) so two simultaneous verdicts can't both land. **Admins** pass `allowOverride` and may replace a recorded verdict until fraud resolves; finalized rows still go through the edit / superadmin-override paths. The reviewer UI grays out the submit buttons for non-admins in this state.
- **AI-hours backstop** (server measures `aiHours` when an approval arrives without one) runs only for a verdict on a pending row, never for admin edits of finalized submissions, so their snapshot and `aiReductionApplied` aren't overwritten.
- **Internal notes** (`adminComment`, sent by the perm-reject flow) are appended to `Project.adminComment` — the shared project note behind `/api/reviewer/projects/{id}/notes` — as a dated `[Perm reject, <ISO date>] <note>` entry, with a `note_update` audit entry holding the previous and new text.

## Review claims

A reviewer opening a submission claims it (`POST .../claim`); the page heartbeats every 30s and a claim with no heartbeat for 90s is stale. `POST .../heartbeat` from someone who no longer holds the claim returns `claimed: false` and, when another reviewer holds an active claim, their `claim` info — the review page then shows the takeover modal. With no active holder (released, e.g. the same reviewer closed a second tab, or stale) `claim` is null and the page re-claims without force. Each project page remounts on navigation (`review/[projectId]/+layout.svelte`), releasing the previous project's claim.

## On submission / resubmission

Resubmit eligibility (checked in `projects.service.ts` `createSubmission`):

| Most recent prior submission | Can resubmit? |
|------------------------------|---------------|
| none (first submission) | yes |
| `approvalStatus='approved'` | yes |
| `approvalStatus='rejected'` AND `reviewPassed=false` (reviewer-rejected) | yes |
| `approvalStatus='rejected'` AND `reviewPassed IS NULL` (fraud-auto-rejected) | yes |
| `approvalStatus='pending'` | **no** — `BadRequestException('You have a pending submission.')` |
| `approvalStatus='rejected'` AND `reviewPassed=true` (silent reject) | **no** (user sees it as pending) |

When a resubmit is allowed:

| Most recent prior | joe\* fields | Fraud review |
|-------------------|--------------|--------------|
| none | n/a | sent to Robert when a reviewer approves |
| `approved` | cleared | sent to Robert when a reviewer approves (new hours to re-check) |
| `rejected` (reviewer), new hours | cleared | sent to Robert when a reviewer approves |
| `rejected` (reviewer), no new hours | **untouched** | prior verdict reused if there is one (a `fraud_reused` audit entry), so the approval finalizes at once; otherwise sent when a reviewer approves |

Shipping itself never contacts Robert (`createSubmission` doesn't), and a reviewer rejection never reaches it.

## User-visible status mapping

Silent rejects (`approvalStatus='rejected' AND reviewPassed=true`) are remapped to `approvalStatus='pending'` for end users via `ProjectsService.scopeSubmissionForUser()` and the `/me` endpoint in `auth.service.ts`. Users never see that their submission was fraud-failed after reviewer approval — the fraud team handles those off-service.

## Reviewer UI

`admin/src/routes/(app)/review/[projectId]/+page.svelte` exposes the fraud status (pending / passed / failed) + `joeTrustScore` to reviewers. Since reviewers go first, a fresh ship is always fraud-pending when they review it. `VerdictPanel` shows a blue note that approving sends the ship to Robert and the user hears back once it passes, and a red warning when approving with fraud already failed (will silent-reject).

## Admin metrics

Counts produced by `computeReviewProjects` in `admin.service.ts`:
- `reviewQueue` — pending submissions the reviewer hasn't decided yet (`approvalStatus='pending' AND reviewPassed IS NULL`).
- `awaitingFraud` — reviewer decided, state machine waiting on fraud (`approvalStatus='pending' AND reviewPassed IS NOT NULL`).
- `fraudTeamDeliberation` — silent rejects (`approvalStatus='rejected' AND reviewPassed=true`).
- `fraudQueue`, `fraudChecked` — unchanged (project-level counts).

## Legacy `Project.isFraud`

Removed. Fraud state is driven exclusively by Robert (`joeFraudPassed`). `User.isFraud` and `User.isSus` (user-level manual admin flags) are unchanged.

## Robert integration

`backend/src/fraud-review/` talks to Robert's API (`https://telescreen.hackclub.com/api/v1/ysws`, docs at `/robert/docs` in Telescreen). It is on when `ROBERT_API_KEY` (an event API key from the event's Settings → API keys in Robert) is set; `ROBERT_API_BASE_URL` overrides the host. The key belongs to one event, so there is no event id.

**One Robert project per ship, sent on reviewer approval.** `ReviewerService.reviewSubmission` and `quickApproveSubmission` call `submitAndPersist` right after recording an approval (fire-and-forget). It sends the latest submission only while it is `pending` with `reviewPassed=true` (`readyForFraudReview`), and nothing when the project already has a Robert project or verdict. The request carries:

- `externalId` `project-<projectId>-submission-<submissionId>` (plus a `-requeue-<ts>` suffix for an admin reset), so retries are idempotent;
- `hackatimeProjects` from `Project.nowHackatimeProjects` (Robert refuses a Hackatime submission without them);
- `submitter` with both `slackId` and `hackatimeId` when we have them (Robert does not accept email);
- `window` from the last approved ship's `createdAt` (omitted on a first ship, so the event start) to this ship's `createdAt`, so a reship is credited only its new time.

A refusal is written as `fraud_enqueue_failed` with Robert's message and retried at most hourly.

**The verdict.** A fraud reviewer scores the project 1–10 in Telescreen. 4 or below is `rejected_fraud` (final) and sets `joeFraudPassed=false`; above 4 moves it to `awaiting_outcome` and sets `joeFraudPassed=true`. `joeTrustScore` is the score; `joeJustification` is the reviewer's note plus any review fields the event asks for (e.g. `deflateHours: 1.5`), which Taiyaki reviewers see. Robert's note can hold fraud intel, so turn on **Shared justification** in the event settings if Taiyaki reviewers aren't trusted with it.

**The outcome.** `awaiting_outcome` waits on the organizer, which is us. Once the ship a Robert project was created for is finalized here, the poll records it there: approved → `approved` (the usual case, since only approved ships are sent); rejected by a reviewer (an admin changed the verdict while it waited on fraud) → `rejected` with the user feedback as the reason. This is written as `fraud_outcome_sent` and copied to `joeOutcomeStatus/Reason/RecordedAt`. Record decisions in Taiyaki, not in Robert's UI: Robert's outcome is final and Taiyaki doesn't read an outcome made there as a reviewer verdict.

**The poll** (every 5 minutes, and from the review gallery's Refresh Queue; overlapping calls share one run):

1. send projects whose pending submission a reviewer approved but that have no Robert project yet (Robert was down when the approval happened, or refused it) — the safety net behind the send on approval;
2. list Robert's open projects (`awaiting_review`, `awaiting_outcome`, `rejected_fraud`), copy verdicts onto projects that are still waiting, and re-run `onFraudStatusChanged`. A project missing from those lists is read on its own; a 404 clears `joeProjectId` so it is sent again;
3. record outcomes as above.

No webhook is used: Robert only sends one for final outcomes, and the pass (`awaiting_outcome`) has to be polled anyway.
