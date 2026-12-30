# Airtable (YSWS) Sync

The backend syncs data from Taiyaki to three tables in the **YSWS - Taiyaki** Airtable base (`appXmdERqNaQhH2Wm`): a **Users** table for lifecycle events, an **Approved Projects** table for approved submissions, and a **Transactions** table mirroring the shop/adjustment ledger. The sync is one-way except for the hours justification cell, which is pulled back (see [Justification reverse-sync](#justification-reverse-sync)).

The same base also holds the pre-launch **RSVPs** and **Slack Members** tables. The RSVP site that writes them is no longer on this branch, but production still serves it from `main`; their fields are in [`airtable/SCHEMA.md`](../airtable/SCHEMA.md#rsvps).

Canonical table field configs (names, types, select options) live in [`airtable/SCHEMA.md`](../airtable/SCHEMA.md) — follow that file when creating tables.

Flow:
1. Someone builds a project and logs hours via Hackatime.
2. They submit the project for review in Taiyaki.
3. A reviewer checks the code, demo, hours, and screenshots, then approves or requests changes.
4. **On approval**, Taiyaki syncs the student's personal info (name, address, birthday) and project details (URLs, hours, screenshots) to the Approved Projects table in Airtable. This is the handoff — Airtable automations downstream handle shipping logistics, grant calculations, and reporting.
5. If a reviewer later edits an already-approved submission (e.g., adjusting hours), the existing Airtable record is updated in place.

The Users table serves a separate purpose: tracking lifecycle milestones (sign-up, first project, first submission, onboarding) for engagement analytics and email automation via Loops. These syncs happen at each milestone, independent of the review flow.

## Configuration

```env
YSWS_AIRTABLE_API_KEY              # Airtable personal access token
YSWS_BASE_ID                       # appXmdERqNaQhH2Wm
YSWS_APPROVED_PROJECTS_TABLE_ID    # Table ID for approved projects
YSWS_USERS_TABLE_ID                # Table ID for user events
YSWS_TRANSACTIONS_TABLE_ID         # Table ID for the transactions mirror
```

The token needs `data.records:read` and `data.records:write` on the base. All are optional. If any are missing, syncs silently return without error.

## Users Table

Tracks user lifecycle events. Each user has one row, found by its stored record ID or, failing that, by email.

### Fields

| Airtable Field | Source | Set When |
|----------------|--------|----------|
| Email | `user.email` | First event |
| Taiyaki User ID | `user.userId` | First event |
| Referral Code | `user.referralCode` | Every event |
| Loops - taiyakiSignUpAt | ISO date | User signs up via OAuth, or enters their email before auth |
| Loops - taiyakiAuthedWithHCA | ISO date | User first completes Hack Club Auth (copies the sign-up date if set) |
| Loops - taiyakiFirstProjectCreatedAt | ISO date | User creates their first project |
| Loops - taiyakiFirstSubmitAt | ISO date | User submits a project for the first time |
| Loops - taiyakiOnboardingCompletedAt | ISO date | User completes onboarding |
| Approved Hours, Hours in Review, Unsubmitted Hours, Country, Slack ID, Slack Username, Birthday | computed stats | Every event, `syncUserStats`, and the hourly sweep |
| Last Synced At | ISO datetime | Every backend write to the record (lifecycle events, stats syncs, hourly sweep) |

### Sync Behavior

- **Lookup**: `syncUserEvent` reads and patches the row at `user.airtableRecId`. If there's no stored ID, or that row is gone (404), it searches by email with `filterByFormula`, ignoring capitals
- **Emails**: trimmed and lowercased (`normaliseEmail()`) before every lookup or write
- **One at a time per email**: `syncPreAuthSignUp` and `syncUserEvent` calls for the same email queue behind each other, so two events can't both create a row. The lock is in memory, so it needs rethinking if the backend ever runs more than one replica
- **Failed lookups**: if Airtable returns an error, the sync stops and logs it rather than creating a row
- **Create**: if no record exists, creates one with Email, Taiyaki User ID, and the event timestamp
- **Update**: if record exists, patches only if the event field is empty (never overwrites a timestamp)
- **Record ID**: stored in `user.airtableRecId` for future syncs

### Trigger Points

| Event | Triggered By | Location |
|-------|-------------|----------|
| `signUp` | New user completes OAuth | `auth.service.ts` → `findOrCreateUser()` |
| `firstProjectCreated` | User creates their first project | `projects.service.ts` → `createProject()` |
| `onboardingCompleted` | First project creation or explicit onboarding endpoint | `projects.service.ts` → `createProject()` / `auth.service.ts` → `completeOnboarding()` |
| `firstSubmit` | User's first submission across all projects | `projects.service.ts` → `createSubmission()` |

All syncs are fire-and-forget — errors are logged but never thrown to the caller.

## Approved Projects Table

Tracks each approved submission as a separate row.

### Fields

| Airtable Field | Source | Notes |
|----------------|--------|-------|
| First Name | `user.firstName` | |
| Last Name | `user.lastName` | |
| Email | `user.email` | |
| Birthday | `user.birthday` | Formatted as YYYY-MM-DD |
| Address (Line 1) | `user.addressLine1` | |
| Address (Line 2) | `user.addressLine2` | Empty string if null |
| City | `user.city` | |
| State / Province | `user.state` | |
| Country | `user.country` | |
| ZIP / Postal Code | `user.zipCode` | |
| Playable URL | `submission.playableUrl` | |
| Code URL | `submission.repoUrl` | |
| Screenshot | `submission.screenshotUrl` | Sent as attachment array: `[{ url, filename: screenshot-{timestamp}.png }]` |
| GitHub Username | Extracted from `repoUrl` | Parsed from GitHub URL path |
| Optional - Override Hours Spent | Delta hours | See Delta Hours below |
| Optional - Override Hours Spent Justification | `hoursJustification` | |
| Description | `submission.description` | Optional |
| Approved At | Today's date | YYYY-MM-DD at time of approval |
| Project Type | `project.projectType` | Raw enum value (e.g. `web_playable`); written with `typecast` so single-select options auto-create |
| Reviewed By | `submission.reviewedBy` | Reviewer's "First Last" name; `User <id>` if the account no longer exists |
| Admin Project Link | `${FRONTEND_URL}/admin/projects/${projectId}` | URL field deep-linking the row to the project in the admin app; written on create and edit |

### Trigger Points

| Action | Triggered By | Location |
|--------|-------------|----------|
| **Create** record | First approval of a submission | `submission-approval.service.ts` → `syncAirtable()` |
| **Update** record | Editing an already-approved submission | `submission-approval.service.ts` → `updateAirtableRecord()` |
| **Delete** record | Superadmin overrides an approval to rejected and asks to delete the record | `submission-approval.service.ts` → `deleteApprovedProject()` |

The returned Airtable record ID is stored in `submission.airtableRecId` for future updates.

### Delta Hours Calculation

Airtable receives **delta hours** (new hours earned), not cumulative totals. This prevents double-counting across resubmissions.

```
deltaHours = max(0, currentApprovedHours - previouslyApprovedHours)
```

The previous hours come from the most recent prior approved submission for the same project:

```typescript
const lastApproved = await prisma.submission.findFirst({
  where: {
    projectId: submission.projectId,
    approvalStatus: 'approved',
    createdAt: { lt: submission.createdAt },  // strictly before current
  },
  orderBy: { createdAt: 'desc' },
  select: { approvedHours: true },
});

const previousHours = lastApproved?.approvedHours || 0;
const delta = Math.max(0, currentApprovedHours - previousHours);
```

**Example:**

| Submission | Approved Hours | Previous | Delta Sent to Airtable |
|------------|---------------|----------|----------------------|
| 1st | 10 | 0 | 10 |
| 2nd (resubmit) | 25 | 10 | 15 |
| 3rd (resubmit) | 30 | 25 | 5 |

`Math.max(0, ...)` ensures delta is never negative (e.g., if an admin reduces hours).

The admin Approved Hours and weighted grants cards sum this column live, so editing or deleting a row in Airtable changes them. See [`admin-stats.md`](admin-stats.md#review-stats--hours).

## Transactions Table

Mirrors every `Transaction` row (both kinds: `ShopItem`, `AdminAdjustment`) — one Airtable record per transaction. Field config in [`airtable/SCHEMA.md`](../airtable/SCHEMA.md#transactions). Identity fields are limited to email, name, and Slack ID — no address PII.

### Sync Behavior

- **Create**: when a transaction has no `airtableRecId`, `syncTransaction()` POSTs a new record and stores the returned record ID on the row (`transaction.airtableRecId`)
- **Update**: when `airtableRecId` is set, the record is PATCHed with the full current row state (explicit `null`s clear fields, so unfulfilling clears `Fulfilled At`)
- **404 healing**: if the Airtable record was deleted, the PATCH 404 nulls out `airtableRecId` and the next sweep recreates it
- **Catch-up sweep**: on startup and every 10 minutes (`AirtableSyncService`), every row with a null `airtableRecId` is batch-created (10 records/request, 250ms pacing). This covers the one-time backfill of pre-feature rows and any live sync that failed

### Trigger Points

| Event | Triggered By | Location |
|-------|-------------|----------|
| Shop purchase (per unit, incl. quantity > 1) | `processPurchase()` after commit | `balance.service.ts` |
| Admin balance adjustment | `adjustUserHours()` after commit | `admin.service.ts` |
| Reviewer payout | after the payout commits | `reviewer-payouts.service.ts` |
| Refund / fulfill / unfulfill | after the status update | `shop.service.ts` |
| Backfill + missed syncs | startup + 10-minute cron | `airtable-sync.service.ts` |

All live syncs are fire-and-forget: failures are logged and healed by the sweep (creates) or retried on the next status change (updates).

`airtableRecId` is an internal pointer and is omitted from user-facing transaction responses (`getUserTransactions`).

## Scheduled Jobs

`AirtableSyncService` runs each job once on startup (fire-and-forget, so boot isn't blocked) and then on a cron:

| Job | Schedule | What it does |
|-----|----------|--------------|
| User stats sweep | hourly | `syncAllUserStats()`: rewrites the stats fields for every user with an `airtableRecId`, 10 records per PATCH. Catches drift from paths that don't fire a live sync (Hackatime recalc, manual project edits). Superadmins can also trigger it with `POST /api/admin/airtable/sync-hours`. |
| Transactions sweep | every 10 minutes | `syncAllTransactions()`: creates records for transactions with no `airtableRecId` |
| Justification reverse-sync | every 30 minutes | see below |

### Justification reverse-sync

Reviewers edit **Optional - Override Hours Spent Justification** directly in Airtable. Taiyaki writes the DB and Airtable together, so when the cell differs from `Project.hoursJustification`, the cell was edited in Airtable. The job pulls the Airtable text into the project and logs a system-actor audit entry (`airtable_justification_pull`).

- Only the project's latest approved submission is reconciled; older approved rows are left alone.
- A row edited in Taiyaki in the last 10 minutes is skipped, so a forward write that's in flight or just failed isn't reverted.
- Editing an approved submission in the admin app runs the same check for that one record first (`reconcileJustificationFromAirtable`), so an Airtable edit is captured before the regenerate-and-overwrite.

## Error Handling

- **User events**: fire-and-forget with `.catch()` — errors logged, never thrown. Stats drift is fixed by the hourly sweep, but a missed lifecycle date stays empty.
- **Approved projects**: errors caught in the approval service and logged, but don't block the review action. A failed create is not retried; re-approve or create the row by hand.
- **Transactions**: healed by the 10-minute sweep (see above).
- **Missing config**: if API key or table IDs are unset, methods return early without error
