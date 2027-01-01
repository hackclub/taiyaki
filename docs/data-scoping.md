# Data Scoping by Role

Each role sees a different slice of the data. This document covers what's visible, what's hidden, and how the backend enforces it.

## Public (no auth)

A small slice of project data is exposed unauthenticated for sharing via permalinks. Only projects that have been shipped (≥ 1 submission) and have not been flagged as fraud (`joeFraudPassed === false` is hidden) are visible. See `getPublicProject()` in `backend/src/projects/projects.service.ts`.

| Data | Visible | Notes |
|------|---------|-------|
| Project title, type, description | Yes | Author-curated content |
| Screenshot, playable, repo, README, journal URLs | Yes | |
| `createdAt`, `updatedAt` | Yes | |
| Author display name | Yes | The one they set in their profile, else resolved server-side from Slack; no real first/last name, userId, email, or raw Slack ID |
| All submission state | **No** | No approval status, no review hours, no timeline |
| `approvedHours`, `nowHackatimeHours`, hours justification | **No** | Review/work state |
| Devlogs (content, screenshots, clip, date) | Yes | `GET /api/projects/:projectId/devlogs`, same visibility rule as the project. `hackatimeHours` is nulled; no author fields |
| Admin/fraud fields | **No** | Same exclusions as user-facing |

Drafts (no submissions) and fraud-flagged projects return 404, identically — so a public viewer cannot distinguish "not yet shipped" from "fraud rejected".

## Users

Users can only see **their own data**. All project/submission endpoints check `userId === requestingUserId` and throw `ForbiddenException` on mismatch. There are no endpoints for browsing other users' data.

### What users see about themselves

| Data | Visible | Notes |
|------|---------|-------|
| Name, email, birthday | Yes | Returned from `/api/user/auth/me` |
| Address | Checkout only | `/api/user/auth/me` returns only `hasAddress: boolean`. `GET /api/shop/auth/shipping-address` returns the user's own address and address recipient name for the checkout confirm step. No other user endpoint returns address fields |
| Slack ID, verification status | Yes | |
| Role, onboarding status | Yes | |
| Raffle position | Yes | |
| Hackatime account | Yes | Account ID only, not access token |
| Fraud/sus flags | **No** | Stripped via `excludeAdminFields()` |
| Admin comments | **No** | Never included in user responses |

### What users see about their projects

| Data | Visible | Notes |
|------|---------|-------|
| Project fields (title, description, URLs, hours) | Yes | |
| Submissions (status, hours) | Yes | |
| Devlogs (incl. `hackatimeHours` snapshot) | Yes | Owner-only list/post/delete; soft-deleted rows are hidden |
| Project `hoursJustification` | **No** | Stripped via `excludeAdminFields()` |
| Submission `hoursJustification` (reviewer feedback) | Only once finalized | Reviewers save feedback drafts here before issuing a verdict. `scopeSubmissionForUser()` nulls it while the user-visible `approvalStatus` is `pending` (which includes silent-rejects), so users only see feedback on approved or rejected submissions. |
| Fraud review fields (`joeFraudPassed`, `joeReviewResult`, `joeTrustScore`, `joeJustification`, `joeCreditedHours`, `joeDeflateHours`, `joeHackatimeRanges`, etc.) | **No** | Stripped via `excludeAdminFields()` |
| `adminComment` on project | **No** | Never included |
| Submission `reviewPassed` | **No** | Reviewer gate — stripped via `scopeSubmissionForUser()` |
| Submission `finalizedAt`, `pendingSendEmail`, `reviewedBy`, `airtableRecId`, `reviewerAnalysis` | **No** | Stripped via `scopeSubmissionForUser()` |
| Submission `sentToAdminAt`, `sentToAdminById`, `sentToAdminNote` | **No** | Admin-queue escalation is internal — users must not learn their submission was flagged for an admin look. Stripped via `scopeSubmissionForUser()` |
| Submission `reviewerApprovedHours`, `tier2ReviewedAt`, `tier2ReviewedById`, `tier2Note`, `tier2Justification` | **No** | Tier 2 (the last check before payout) is internal. A ship waiting on it is plain `pending` with `verifyingHours`. Stripped via `scopeSubmissionForUser()` and `/me` |
| Submission `claimedById`, `claimedAt`, `claimHeartbeatAt`, `reviewedAt`, `reviewerPayoutId` | **No** | Which reviewer has it open (live) and payout bookkeeping — same reason as `reviewedBy`. Stripped via `scopeSubmissionForUser()` |
| Admin adjustment descriptions | **No** | Stored as `Admin adjustment by user #<id>: <reason>`; `GET /api/shop/auth/transactions` swaps it for a neutral label. Reviewer payout rows keep theirs |
| Silent-reject state (reviewer approved + fraud failed) | **No** | Remapped to `approvalStatus='pending'` for users via `scopeSubmissionForUser()`. `GET /api/projects/auth/:id/ship-check` and submit both report it as the plain `pending` issue ("You have a pending submission."), and a project with `joeFraudPassed === false` gets no issue at all, so neither can be used to probe fraud state |
| Submission `verifyingHours` (reviewer approved; fraud gate pending or silently failed) | Yes (derived) | Computed in `scopeSubmissionForUser()` as `reviewPassed===true && (rawApprovalStatus==='pending' \|\| silentReject===true)`. Drives the "Verifying hours" tracker label. Deliberately **stays `true` for silent-rejected rows** so a fraud-failed submission freezes on "Verifying hours" — it never reverts to "under review" and never signals the rejection. Only exposes that review passed, never the fraud outcome. |

The legacy `Project.isFraud` admin flag has been removed. Fraud state is driven exclusively by Robert, Telescreen's review desk (`joeFraudPassed`).

### What users see about their crewmates

Crews (`docs/crew.md`) are the one place a user sees another user's hours. Everyone in a crew agrees to share them first: the start and join buttons sit next to a line saying what the crew sees, and the request must send `agreeToShare: true`.

| Data | Visible | Notes |
|---|---|---|
| Display name, Slack profile picture | Yes | Same name rule as explore (profile name, else Slack, else first name) |
| Tracked, shipped and approved hours; status (`in_progress` / `awaiting_review` / `approved` / `missed`) | Yes | After the crew's date, these only count ships made by it |
| Whether they have a Taiyaki Ticket | **No** | `GET /api/crew/me` only says it about you (`you.hasTicket`) |
| When they bought it, their balance, other purchases, refunds | **No** | `ticketBoughtAt` is only in `GET /api/admin/crews`. `approved` means the hours they shipped by the date have been approved, or that their discount has been given |
| Whether they owe the crew fine, or it's been taken | **No** | `GET /api/crew/me` only says it about you, on your past crews. It can be worked out for crewmates, since everyone in a crew that missed owes it |
| Coded today, days coded this week | Yes | Yes/no and a count, never the minutes |
| Email, Slack ID, user ID, real name | **No** | `memberId` (the crew membership row) is the only ID. The picture's URL does contain their Slack ID, as in explore |
| Fraud/sus flags | **No** | |
| Silent-reject state | **No** | A silently rejected ship counts as still in review, as it does for its owner, so their crew can stay `in_review` for good. Only `GET /api/admin/crews` flags it (`hiddenReject`) and counts it as rejected. The crew sees that it missed only once an organizer marks a fine taken |
| An invite link's crew (before joining) | Name, tier, crew status, members' display names and pictures | No hours or member statuses until you join. `in_review` does say everyone in it has shipped the tier's hours, and `made_it` that they're approved |

### Enforcement

`projects.service.ts` uses `excludeAdminFields()` for Project-level scoping and `scopeSubmissionForUser()` for Submission-level scoping. Both are applied to all user-facing responses (including the `/me` endpoint in `auth.service.ts`).

## Reviewers

Reviewers see submission and project data for the review queue, but **user PII is stripped**. They cannot see other users' email, address, or raw birthday.

Tier 2 reviewers (`tier2_reviewer`) are reviewers too. The tier 2 page previews the Airtable record a ship would get; for anyone who isn't an admin its email, birthday and address fields show only "On file" or "Missing" (`Tier2Service.getDetail`).

### What reviewers see about submission authors

| Data | Visible | Notes |
|------|---------|-------|
| First name, last name | Yes | |
| Slack user ID | Yes | For contacting via Slack |
| Age | Yes | **Computed** from birthday, raw date never returned |
| Hackatime start date | Yes | Per-user cutoff override (non-PII, operational — helps explain pre-default-cutoff hours) |
| Country | Yes | Coarse only — for shipping/regional context. No street, city, state, or zip. |
| Email | **No** | |
| Birthday (raw) | **No** | Only age is exposed |
| Address (street, city, state, zip) | **No** | |
| Fraud/sus flags | **No** | |

### What reviewers see about submissions

| Data | Visible | Notes |
|------|---------|-------|
| Submission status, hours, description, URLs | Yes | |
| Hackatime hours breakdown | Yes | |
| Project title, type, repo URL, playable URL | Yes | |
| Full submission timeline (all submissions on the project) | Yes | |
| Reviewer names on prior reviews | Yes | First/last name only |
| Audit log details (who changed what) | **No** | Admin-only |

### What reviewers can write

| Data | Writable | Notes |
|------|----------|-------|
| Approval status | Yes | `approved` or `rejected` |
| Approved hours | Yes | |
| User feedback / hours justification | Yes | |
| Reviewer notes (per-project, per-user) | Yes | Shared `adminComment` field |
| Review checklist | Yes | 7-item checklist per submission |

### Enforcement

`reviewer.service.ts` uses two mechanisms:

**1. `SCOPED_USER_SELECT`** — a Prisma select clause that only fetches safe fields:

```typescript
const SCOPED_USER_SELECT = {
  userId: true,
  slackUserId: true,
  birthday: true,  // fetched but not returned directly
  hackatimeStartDate: true,
  country: true,
};
```

**2. `scopeUserData()`** — transforms the fetched data, replacing birthday with computed age:

```typescript
private scopeUserData(user) {
  let age = null;
  if (user.birthday) {
    const today = new Date();
    const birth = new Date(user.birthday);
    age = today.getFullYear() - birth.getFullYear();
    // adjust if birthday hasn't occurred this year
  }
  return { userId, displayName, slackUserId, age, hackatimeStartDate, country };
}
```

Birthday is fetched from the database to compute age, but the raw date is never included in the response.

## Admins

Admins have **full access** to all data.

### What admins see beyond reviewers

| Data | Notes |
|------|-------|
| User emails | Full email addresses |
| User birthdays | Raw dates, not just age |
| User addresses | Complete: line 1, line 2, city, state, country, zip, plus the address recipient name (`addressFirstName`/`addressLastName`) |
| Fraud signals | `User.isFraud`, `User.isSus` (manual admin flags) and `Project.joeFraudPassed` / `joeReviewResult` / `joeJustification` (Robert-driven) |
| Ban state | `User.banned`, `User.bannedReason`, `User.bannedAt` |
| Admin comments | Read/write on users and projects |
| Submission audit logs | Full history: who reviewed, what changed, before/after values |
| Devlogs | Every devlog, soft-deleted ones and those on deleted projects included, with tracked hours and the author's name, email and Slack ID (`/api/admin/devlogs`, Admin only) |
| Hackatime access tokens | Stored but not returned in API responses |

### Admin-specific Prisma include

```typescript
const projectAdminInclude = {
  user: {
    select: {
      userId, firstName, lastName, email,
      birthday,
      addressLine1, addressLine2, city, state, country, zipCode,
      hackatimeAccount,
      isFraud, isSus, // user-level manual flags
      banned, bannedReason, bannedAt, // ban state (admin-only)
      createdAt, updatedAt,
    },
  },
  submissions: true,
};
```

### What admins can write

| Data | Notes |
|------|-------|
| Fraud flag on users | `PUT /api/admin/users/:id/fraud-flag` (project-level fraud is read-only, driven by Robert) |
| Sus flag on users | `PUT /api/admin/users/:id/sus-flag` |
| IDV bypass on users | `PUT /api/admin/users/:id/bypass-idv` — sets `bypassIdv`, which skips the HCA identity-verification check in `createSubmission`. Admin-dashboard-only: `/api/user/auth/me` uses an explicit select, so it is never returned to the user |
| Ban users | `PUT /api/admin/users/:id/ban` — sets `banned` (+ admin-only `bannedReason`); enforced in `AuthGuard`. `banned`/`bannedReason` are admin-only and never returned to users or reviewers |
| Reviewer payout flags | `PUT /api/admin/reviewer-payouts/:userId/flags` (superadmin) — sets `reviewerPayoutsEnabled`/`reviewerBoostedRateEnabled`. Both flags are admin-dashboard-only: `/api/user/auth/me` uses an explicit select, so they are never returned to the user |
| Slack ID on users | `PUT /api/admin/users/:id/slack` |
| Unlock projects | `PUT /api/admin/projects/:id/unlock` |
| Delete projects | `DELETE /api/admin/projects/:id` |
| Submissions freeze | `PUT /api/admin/settings/submissions-frozen` (+ superadmin-managed `submission-whitelist`) |
| Shop disable | `PUT /api/admin/settings/shop-disabled` (+ superadmin-managed `shop-whitelist`). Blocks shop purchases. Users only learn their own `{ open }` via `GET /api/shop/auth/access`; the whitelist itself is never exposed to users |
| Recalculate hours | Single or bulk recalculation |

## Summary Table

| Data | Public | User | Reviewer | Admin |
|------|--------|------|----------|-------|
| Own profile (name, email) | — | Yes | — | — |
| Own address | — | `hasAddress`; full address only at checkout (`/api/shop/auth/shipping-address`) | — | — |
| Other user's name | Display name only (the one they set, else Slack), on shipped projects | Display name in explore (anyone with a devlog, and approved projects) and referrals: the one they set, else Slack, else first name. Never their last name | Yes | Yes |
| Other user's profile picture | No | Explore only: `author.avatarUrl`, their Slack picture via Cachet (`backend/src/user/avatar.ts`). The URL contains their Slack ID, which is why it stays off the public project page | — | — |
| Other user's email | No | No | No | Yes |
| Other user's age | No | No | Yes (computed) | Yes (raw birthday) |
| Other user's country | No | No | Yes | Yes |
| Other user's address (street/city/state/zip) | No | No | No | Yes |
| Fraud/sus flags | No | No | No | Yes |
| Admin comments | No | No | Read/write | Read/write |
| Hours justification | No | No | Read/write | Read/write |
| Audit logs | No | No | No | Yes |
| Own projects/submissions | — | Yes | — | — |
| Devlogs | Content/screenshots/clip/date on shipped projects (no hours) | Own, with hours; others' in explore (every project that isn't deleted, fraud-failed or a banned user's, shipped or not; no hours) | — | All, including deleted, with hours and author email (`/api/admin/devlogs`) |
| Devlog reactions and comments | — | Reaction counts per kind (not who reacted) and whether they added each; comments with the commenter's display name and Slack picture only. They can delete their own comments | Same, and can delete any comment | Same, and can delete any comment (soft delete, `deletedBy` recorded) |
| Game jam entries | — | Gallery: entered projects' public fields, author display name and Slack picture, and only their own stars on each. Never totals, averages or who voted | — | Leaderboard with real names, vote counts and averages (`/api/admin/jam/leaderboard`) |
| Other projects (shipped, not fraud) | Title/desc/links/screenshot only | No | Queue only | Yes |
| All projects/submissions | No | No | Queue only | Yes |

## Guidelines for New Endpoints

When adding new endpoints, follow these rules:

- **User endpoints**: always filter by `userId`. Use `excludeAdminFields()` on any project/submission data. Never return address fields (the checkout shipping-address endpoint is the one exception), fraud flags, or admin comments.
- **Reviewer endpoints**: use `SCOPED_USER_SELECT` when fetching user data. Always pass through `scopeUserData()` before returning. Never expose email or raw birthday.
- **Admin endpoints**: use `projectAdminInclude` for full data access. No scoping needed. Hour recalculation loads `projectRecalcInclude` (same thing plus the owner's token) and must not return it.
- **Links users type** (demo, repo, README, journal): validate with `@IsHttpUrl()` (`backend/src/utils/http-url.validator.ts`), not a bare `@IsUrl()`. They end up in `href`s and in the review page's demo iframe, and `@IsUrl()` alone accepts a `javascript:` URL behind a leading control character.
- **Never return** `hackatimeAccessToken` to any role — it's an internal credential. If you spread a full `User` row into a response, add `omit: { hackatimeAccessToken: true }` to the query.
