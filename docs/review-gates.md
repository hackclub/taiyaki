# Review gates — two independent gates, one reconciled outcome

Project approval has two independent gates that run in parallel:

1. **Reviewer gate** (`Submission.reviewPassed`) — a human reviewer's decision, set by the reviewer dashboard.
2. **Fraud gate** (`Project.joeFraudPassed`) — the fraud reviewer's score in Robert (Telescreen's YSWS review desk, which replaced Joe; the `joe*` columns keep their old names), copied in by the fraud polling service. See [Robert integration](#robert-integration) below.

A submission's final outcome (`Submission.approvalStatus`) stays `pending` until both gates have resolved. The reconciliation is owned by `SubmissionApprovalService.evaluateAndFinalize()`.

## Truth table

| `reviewPassed` | `joeFraudPassed` | `approvalStatus` | Side effects |
|----------------|------------------|------------------|--------------|
| null | any | pending | none |
| any | null (fraud enabled) | pending | none |
| true | true (or fraud disabled) | approved | Airtable sync, project data copy, Slack, conditional email |
| true | false | rejected (**silent reject**) | none |
| false | any | rejected | rejection Slack + conditional email |

The helper CAS's on `approvalStatus='pending'` inside a transaction, so concurrent reviewer + fraud-poll triggers produce exactly one transition.

**Fraud-disabled fallback:** when `FraudReviewService.isEnabled()===false` (no `ROBERT_API_KEY`), the helper treats `joeFraudPassed===null` as `true`. Reviewer approvals finalize immediately.

**Silent reject** is identified downstream by `approvalStatus='rejected' AND reviewPassed=true` — no dedicated column.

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

| Most recent prior | joe\* fields | Submit to Robert? |
|-------------------|--------------|----------------|
| none | n/a | yes |
| `approved` | cleared | yes (new hours to re-check) |
| `rejected` with `reviewPassed` not `true` | **untouched** | **no** — prior fraud outcome is reused |

## User-visible status mapping

Silent rejects (`approvalStatus='rejected' AND reviewPassed=true`) are remapped to `approvalStatus='pending'` for end users via `ProjectsService.scopeSubmissionForUser()` and the `/me` endpoint in `auth.service.ts`. Users never see that their submission was fraud-failed after reviewer approval — the fraud team handles those off-service.

## Reviewer UI

`admin/src/routes/(app)/review/[projectId]/+page.svelte` exposes the fraud status (pending / passed / failed) + `joeTrustScore` to reviewers. `VerdictPanel` shows a yellow warning when approving with fraud pending (finalization will be deferred) and a red warning when approving with fraud failed (will silent-reject).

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

**One Robert project per ship.** `submitAndPersist` sends the latest submission with:

- `externalId` `project-<projectId>-submission-<submissionId>` (plus a `-requeue-<ts>` suffix for an admin reset), so retries are idempotent;
- `hackatimeProjects` from `Project.nowHackatimeProjects` (Robert refuses a Hackatime submission without them);
- `submitter` with both `slackId` and `hackatimeId` when we have them (Robert does not accept email);
- `window` from the last approved ship's `createdAt` (omitted on a first ship, so the event start) to this ship's `createdAt`, so a reship is credited only its new time.

A refusal is written as `fraud_enqueue_failed` with Robert's message and retried at most hourly.

**The verdict.** A fraud reviewer scores the project 1–10 in Telescreen. 4 or below is `rejected_fraud` (final) and sets `joeFraudPassed=false`; above 4 moves it to `awaiting_outcome` and sets `joeFraudPassed=true`. `joeTrustScore` is the score; `joeJustification` is the reviewer's note plus any review fields the event asks for (e.g. `deflateHours: 1.5`), which Taiyaki reviewers see. Robert's note can hold fraud intel, so turn on **Shared justification** in the event settings if Taiyaki reviewers aren't trusted with it.

**The outcome.** `awaiting_outcome` waits on the organizer, which is us. Once the ship a Robert project was created for is finalized here, the poll records it there: approved → `approved`; reviewer-rejected → `rejected` with the user feedback as the reason. This is written as `fraud_outcome_sent` and copied to `joeOutcomeStatus/Reason/RecordedAt`. Record decisions in Taiyaki, not in Robert's UI: Robert's outcome is final and Taiyaki doesn't read an outcome made there as a reviewer verdict.

**The poll** (every 5 minutes, and from the review gallery's Refresh Queue; overlapping calls share one run):

1. send projects that have a pending submission but no Robert project — so switching Robert on sends the current queue, not every project ever shipped;
2. list Robert's open projects (`awaiting_review`, `awaiting_outcome`, `rejected_fraud`), copy verdicts onto projects that are still waiting, and re-run `onFraudStatusChanged`. A project missing from those lists is read on its own; a 404 clears `joeProjectId` so it is sent again;
3. record outcomes as above.

No webhook is used: Robert only sends one for final outcomes, and the pass (`awaiting_outcome`) has to be polled anyway.
