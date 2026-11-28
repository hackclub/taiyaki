# Review gates — two independent gates, one reconciled outcome

Project approval has two independent gates that run in parallel:

1. **Reviewer gate** (`Submission.reviewPassed`) — a human reviewer's decision, set by the reviewer dashboard.
2. **Fraud gate** (`Project.joeFraudPassed`) — the external fraud-review platform ("Joe") decision, set by the fraud polling service.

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

**Fraud-disabled fallback:** when `FraudReviewService.isEnabled()===false` (no `JOE_*` env vars), the helper treats `joeFraudPassed===null` as `true`. Reviewer approvals finalize immediately.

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

| Most recent prior | joe\* fields | Submit to Joe? |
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

Removed. Fraud state is driven exclusively by Joe (`joeFraudPassed`). `User.isFraud` and `User.isSus` (user-level manual admin flags) are unchanged.
