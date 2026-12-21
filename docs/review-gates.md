# Review gates — three gates, one reconciled outcome

Project approval has three gates, run one after the other:

1. **Reviewer gate** (`Submission.reviewPassed`) — a human reviewer's decision, set by the reviewer dashboard. Comes first.
2. **Fraud gate** (`Project.joeFraudPassed`) — the fraud reviewer's result in Robert (Telescreen's YSWS review desk, which replaced Joe; the `joe*` columns keep their old names), copied in by the fraud polling service. A ship is sent to Robert only once a reviewer approves it, so the fraud team never reviews projects that are rejected for quality anyway. See [Robert integration](#robert-integration) below.
3. **Tier 2** (`Submission.tier2ReviewedAt`) — the last check before payout. A tier 2 reviewer looks over everything about to be paid and synced, and approves (paying at most what Hackatime tracked for the ship, minus fraud deductions) or rejects. Nothing pays out automatically. See [Tier 2](#tier-2--the-last-check-before-payout) below.

A submission's final outcome (`Submission.approvalStatus`) stays `pending` until the gates have resolved. A reviewer rejection finalizes immediately (nothing goes to Robert); an approval waits for the fraud gate (unless the project already has a fraud verdict to reuse) and then for tier 2. The reconciliation is owned by `SubmissionApprovalService.evaluateAndFinalize()`.

## Truth table

| `reviewPassed` | `joeFraudPassed` | `tier2ReviewedAt` | `approvalStatus` | Side effects |
|----------------|------------------|-------------------|------------------|--------------|
| null | any | — | pending | none |
| any | null (fraud enabled) | — | pending | none |
| true | true (or fraud disabled) | null | pending (**waits on tier 2**) | none |
| true | true (or fraud disabled) | set | approved | Airtable sync, project data copy (balance), Slack, conditional email, Robert outcome |
| true | false | any | rejected (**silent reject**) | none |
| false | any | any | rejected | rejection Slack + conditional email |

A tier 2 rejection sets `reviewPassed=false` (and `tier2ReviewedAt`), so it lands on the last row.

`reviewPassed=null` with `joeFraudPassed=false` only happens when a project's earlier fraud failure carries over (see `preDeterminedFraud` below) or for ships sent to fraud review before it moved behind the reviewer.

The helper CAS's on `approvalStatus='pending'` inside a transaction, so concurrent reviewer + fraud-poll triggers produce exactly one transition.

**Fraud-disabled fallback:** when `FraudReviewService.isEnabled()===false` (no `ROBERT_API_KEY`), the helper treats `joeFraudPassed===null` as `true`. Reviewer approvals finalize immediately.

**Silent reject** is identified downstream by `approvalStatus='rejected' AND reviewPassed=true` — no dedicated column.

## Tier 2 — the last check before payout

Once the reviewer approved a ship and Robert let it through, the ship waits on tier 2. It stays `approvalStatus='pending'`, so users still see "verifying hours", reshipping stays blocked, the balance isn't credited and the Robert outcome isn't recorded yet.

**Who:** the `tier2_reviewer` role (assigned on Manage Admins; it also counts as a reviewer, so it opens the review pages), admins and superadmins. The reviewer who approved a ship at tier 1 may do its tier 2 too.

**Where:** the tier 2 page at `/admin/review/tier2` lists the ships waiting (`GET /api/reviewer/tier2-queue`), with each one's payout breakdown and warnings; the review gallery links to it while any are waiting. Clicking a ship opens its review page on the "Tier 2" tab (`GET /api/reviewer/submissions/:id/tier2`), and the back button returns to the tier 2 page. The rest of the review page (readme, demo, lapses, hour breakdown, notes) stays there for spot checks. The tab shows:

- the hours: tracked at ship (and since the last approved ship), reviewer-approved, tracked for this ship, Robert's own count (comparison only), the fraud reviewer's `deflateHours`, already paid, the cap, what it pays, and what isn't paid;
- Robert's result, note and any outcome recorded in Robert;
- warnings, e.g. the Fraud Squad couldn't review the ship, it passed with a deduction but `deflateHours` is empty, or Robert counted far less time than Hackatime;
- the full justification and the Airtable Approved Projects record exactly as they'd be written. Tier 2 reviewers who aren't admins see email, birthday and address as "On file" / "Missing".

**Approve** (`POST .../tier2/approve`): the hours default to the payable figure (below). Anyone may pay less; only an admin (or superadmin) may pay more than the cap, and then only with a note. The note goes into the justification as "Tier 2 note". The justification can be edited before approving (see [Editing the justification](#editing-the-justification)). The service saves the tier 1 figure in `reviewerApprovedHours`, writes the final one to `approvedHours`, stamps `tier2ReviewedAt`/`tier2ReviewedById`/`tier2Note`, writes a `tier2_approve` audit entry with the payout breakdown, then re-runs `evaluateAndFinalize`, which finalizes and fires the usual approval side effects.

**Reject** (`POST .../tier2/reject`): needs feedback for the user. It's a normal rejection: the user is told (email optional) and can reship, and Robert gets a `rejected` outcome. The tier 1 reviewer stays in `reviewedBy`; the audit log has a `tier2_reject` entry.

### What a ship pays: Hackatime's hours, minus fraud deductions

`backend/src/submission-approval/payout.ts`. Hours are cumulative per project, like `approvedHours`:

```
trackedThisShip  = hackatimeHours − hackatimeHours at the last approved ship
verifiedThisShip = max(0, trackedThisShip − deflateHours)
cap              = priorPaid + verifiedThisShip      // priorPaid = last approved ship's approvedHours
payable          = min(reviewerApproved, cap)
heldBack         = reviewerApproved − payable        // not paid
```

Both Hackatime figures are the ones saved when each ship was submitted (`Submission.hackatimeHours`). A ship with none saved has no cap, and tier 2 sees a warning.

**Why not Robert's count?** Robert reads the same heartbeats for the same window but adds them up differently, so its total usually comes out lower:

| Gap between two heartbeats | Hackatime | Robert |
|---|---|---|
| up to 2 min | counts in full | counts in full |
| 2 to 5 min | counts 2 min | counts in full |
| over 5 min | counts 2 min | counts nothing |

Until December 2026 pay was capped at Robert's count, which cost 20 ships about 20 hours. We now pay Hackatime's hours, since that's the number the user sees. Robert's count (`joeCreditedHours`) is still stored and shown to tier 2, with a warning when it's at least 1h and 15% under Hackatime's. It never changes the payout; only the fraud verdict and `deflateHours` do.

`tier2_approve` audit entries from before the change have a payout without `trackedHours`. A justification rebuilt from one keeps the old wording, because that ship really was capped at Robert's count.

## The Airtable justification

Every approved ship's Airtable record (Unified YSWS "Optional - Override Hours Spent Justification") gets a justification built by `buildFullJustification` in `submission-approval.service.ts`, with the required pieces formatted in `submission-approval/justification-format.ts`. Hack Club's payout rules require it to name the Taiyaki reviewer and include their comments, the user's Hackatime ID, and every Hackatime project with the dates its time was tracked; a record without these can be fined. The format:

```
This project was approved for 5h 12min.
<how the hours were reached: tracked, AI reduction, reviewer change,
 fraud deduction, Robert's count if it differs, unpaid hours, tier 2 change and note>

Taiyaki review by Tia Reviewer (@/U0TIA0001) on 2026-12-01:
<the reviewer's comments (reviewerAnalysis)>

Hackatime user ID: 4242
Hackatime projects: pinball (2026-11-24 to 2026-11-27), pinball-api (no time between 2026-10-01 and 2026-11-29)

Project was submitted by @/U0ORPH010 on 2026-11-29.
Project passed fraud review (case <Robert id>) from the Fraud Squad on 2026-12-02.
  (or: The Fraud Squad could not review this project (case <Robert id>, 2026-12-02), so it was checked at tier 2 instead.)
Final check (tier 2) by Toby Tiertwo (@/U0TOBY002) on 2026-12-02.

Project: https://taiyaki.hackclub.com/admin/projects/<id>
Review: https://taiyaki.hackclub.com/admin/review/<id>
```

- **Reviewer:** name and Slack ID of `Submission.reviewedBy`, dated `reviewedAt`. An admin editing an approved ship is named instead, dated the day of the edit. With no comments the line ends "(no comments)".
- **Hackatime user ID:** `User.hackatimeAccount` ("not linked" when empty).
- **Hackatime projects:** every project in `Project.nowHackatimeProjects`. The dates are the first and last heartbeat Robert credited to that project in the ship's window (from Robert's `spans`, stored in `Project.joeHackatimeRanges`). A project Robert saw no time on reads "(no time between <window>)". With no Robert data at all (fraud review off), each project shows the ship's window: the last approved ship (or the user's Hackatime start, `HACKATIME_CUTOFF_DATE` by default) to this ship.

Tier 2's `tier2_approve` audit entry snapshots the payout breakdown and the Hackatime list, and later rebuilds (admin edits, the superadmin override) read them from there, because the project's `joe*` fields move on when it reships. The tier 2 page previews the justification exactly as it will be written.

### Editing the justification

On the Tier 2 tab the justification is an editable text box:

- It starts as the generated text and regenerates as the reviewer changes the hours or note (`POST /api/reviewer/submissions/:id/tier2/preview`), until they edit it by hand. After that it stays as written; "Reset to generated" brings back the current generated text.
- An edited text must keep a line starting with each of `Taiyaki review by`, `Hackatime user ID:` and `Hackatime projects:`, each with something after it (`REQUIRED_JUSTIFICATION_LINES` in `justification-format.ts`). The panel blocks Approve and names what's missing, and the approve endpoint refuses it too.
- On approve, an edited text is saved in `Submission.tier2Justification` and sent to Airtable and the project instead of the generated one; the `tier2_approve` audit entry records `justificationEdited` and the text. The superadmin override reuses it when it re-approves a ship.
- An admin edit to an approved ship that changes its hours or analysis rebuilds the justification from scratch and clears `tier2Justification`, since the edited text no longer matches.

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

Silent rejects (`approvalStatus='rejected' AND reviewPassed=true`) are remapped to `approvalStatus='pending'` for end users via `ProjectsService.scopeSubmissionForUser()` and the `/me` endpoint in `auth.service.ts`. Users never see that their submission was fraud-failed after reviewer approval — the fraud team handles those off-service. Ships waiting on tier 2 are plain `pending` with `verifyingHours=true`; the tier 2 columns (`reviewerApprovedHours`, `tier2*`) and Robert's hours (`joeCreditedHours`, `joeDeflateHours`) are stripped like the other internal fields.

## Reviewer UI

`admin/src/routes/(app)/review/[projectId]/+page.svelte` exposes the fraud status (pending / passed / not cleared / failed) and Robert's result to reviewers. "Not cleared" is a ship the Fraud Squad couldn't review. Since reviewers go first, a fresh ship is always fraud-pending when they review it. `VerdictPanel` shows a blue note that approving sends the ship to Robert and then to tier 2 before payout, and a red warning when approving with fraud already failed (will silent-reject). Ships waiting on tier 2 get the `Tier2Panel` tab (see above).

## Admin metrics

Counts produced by `computeReviewProjects` in `metrics.service.ts`:
- `reviewQueue` — pending submissions the reviewer hasn't decided yet (`approvalStatus='pending' AND reviewPassed IS NULL`).
- `awaitingFraud` — reviewer decided, fraud not passed yet (`approvalStatus='pending' AND reviewPassed IS NOT NULL AND joeFraudPassed IS NOT TRUE`).
- `awaitingTier2` — reviewer and fraud passed, waiting on tier 2 (`approvalStatus='pending' AND reviewPassed AND joeFraudPassed AND tier2ReviewedAt IS NULL`).
- `fraudTeamDeliberation` — silent rejects (`approvalStatus='rejected' AND reviewPassed=true`).
- `fraudQueue`, `fraudChecked` — unchanged (project-level counts).

## Legacy `Project.isFraud`

Removed. Fraud state is driven exclusively by Robert (`joeFraudPassed`). `User.isFraud` and `User.isSus` (user-level manual admin flags) are unchanged.

## Robert integration

`backend/src/fraud-review/` talks to Robert's API (`https://telescreen.hackclub.com/api/v1/ysws`, docs at `/robert/docs` in Telescreen). It is on when `ROBERT_API_KEY` (an event API key from the event's Settings → API keys in Robert) is set; `ROBERT_API_BASE_URL` overrides the host. The key belongs to one event, so there is no event id.

Every request sends `Robert-Version: 2026-12-29` (`ROBERT_API_VERSION`), the API behaviour that becomes the default on December 29, 2026. It has no trust scores, and `awaiting_outcome` and `rejected_fraud` are gone.

**One Robert project per ship, sent on reviewer approval.** `ReviewerService.reviewSubmission` and `quickApproveSubmission` call `submitAndPersist` right after recording an approval (fire-and-forget). It sends the latest submission only while it is `pending` with `reviewPassed=true` (`readyForFraudReview`), and nothing when the project already has a Robert project or verdict. The request carries:

- `externalId` `project-<projectId>-submission-<submissionId>` (plus a `-requeue-<ts>` suffix for an admin reset), so retries are idempotent;
- `hackatimeProjects` from `Project.nowHackatimeProjects` (Robert refuses a Hackatime submission without them);
- `submitter` with both `slackId` and `hackatimeId` when we have them (Robert does not accept email);
- `window` from the last approved ship's `createdAt` (omitted on a first ship, so the event start) to this ship's `createdAt`, so a reship is credited only its new time.

A refusal is written as `fraud_enqueue_failed` with Robert's message and retried at most hourly.

**The verdict.** What the fraud review concluded is `review.result`, stored in `joeReviewResult` (`verdictFrom` in `robert-mapping.ts`):

| Robert | `joeFraudPassed` | What happens |
|---|---|---|
| `pass` | true | goes to tier 2 |
| `pass_with_deduction` | true | goes to tier 2, `deflateHours` comes off |
| `could_not_review` | true | goes to tier 2 with a warning: Robert leaves it to us, and nobody cleared it for fraud. The admin shows "Not cleared" and the justification doesn't say it passed |
| `fraud`, once `state` is `decided` | false | silent reject |
| `awaiting_review` with no review | null | keeps waiting |
| `pending_rejection` (the Fraud Squad opened a case) | null | keeps waiting until the case closes |
| `withdrawn`, or a state or result we don't know | unchanged | nothing, plus a warning in the log. Neither a pass nor a rejection. An admin can reset the fraud review to send it again |

**Reverted decisions.** The Fraud Squad can revert a decision or open a case on a ship it already passed. While that ship is still unpaid, the poll clears the pass (and the other `joe*` verdict fields, but not `joeProjectId`), so it leaves tier 2 and waits for Robert again. This writes a `fraud_reopened` audit entry with the old verdict. Nothing changes for a ship that's already paid.

`joeTrustScore` is history: the 1–10 score of ships reviewed before December 2026. Nothing writes it any more. `joeJustification` is the reviewer's note plus any review fields the event asks for (e.g. `deflateHours: 1.5`), which Taiyaki reviewers see. Robert's note can hold fraud intel, so turn on **Shared justification** in the event settings if Taiyaki reviewers aren't trusted with it.

**The hours.** The poll also copies Robert's `creditedSeconds` (hours it credited for the ship's window) to `joeCreditedHours`, the `deflateHours` review field (a number or numeric string ≥ 0; anything else counts as none) to `joeDeflateHours`, and each Hackatime project's first and last credited heartbeat (from `spans`) to `joeHackatimeRanges` for the justification. They're re-checked on every poll while the ship is pending, so a fraud reviewer can correct `deflateHours` before tier 2. They're cleared with the other `joe*` fields on a fresh reship and on an admin fraud reset. `deflateHours` comes off the ship's Hackatime hours; `joeCreditedHours` is only shown for comparison (see [What a ship pays](#what-a-ship-pays-hackatimes-hours-minus-fraud-deductions)).

**The outcome.** A project that is `awaiting_review` with a review and no outcome waits on the organizer, which is us (`isAwaitingOutcome`). Our event has auto-approval on, so Robert approves passes by itself and this is mainly for `could_not_review`. Once the ship a Robert project was created for is finalized here (after tier 2), the poll records it there: approved → `approved`; rejected by a reviewer or at tier 2 → `rejected` with the user feedback as the reason. This is written as `fraud_outcome_sent` and copied to `joeOutcomeStatus/Reason/RecordedAt`. Record decisions in Taiyaki, not in Robert's UI: Robert's outcome is final and Taiyaki doesn't read an outcome made there as a reviewer verdict.

### Instructions for Robert reviewers

The Taiyaki event in Telescreen needs a **number** review field with the key `deflateHours`. Paste this to the fraud reviewers:

> - Review the project as usual: pass, pass with deduction, fraud, or couldn't review. Fraud rejects it without telling the user. Couldn't review sends it to our final check, so say why in the note.
> - If some of the time shouldn't count (idle time, AI typing, time outside the project), put the number of hours to remove in **deflateHours**. It's taken off the hours Hackatime tracked for this ship. Leave it at 0 (or empty) if nothing should come off.
> - Write the reason in the note, but put the number in deflateHours: Taiyaki only reads the number.
> - Don't record an outcome in Robert. Taiyaki records it after its final check.

**The poll** (every 5 minutes, and from the review gallery's Refresh Queue; overlapping calls share one run):

1. send projects whose pending submission a reviewer approved but that have no Robert project yet (Robert was down when the approval happened, or refused it) — the safety net behind the send on approval;
2. list Robert's undecided projects (`awaiting_review`, `pending_rejection`). Every pending ship that has a review there, or isn't in those lists, is read on its own (lists leave out `spans`), including ships already on tier 2. Copy the verdict or take it back (above), and re-run `onFraudStatusChanged`. A 404 clears `joeProjectId` so the ship is sent again, unless we already have its verdict;
3. record outcomes as above.

No webhook is used: Robert only sends one for final outcomes, and a `could_not_review` ship has to be polled anyway.
