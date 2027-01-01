# Admin Stats Dashboard

The admin home page (`/admin/home`) displays a comprehensive stats dashboard. All data is served by `GET /api/admin/stats` (defined in `backend/src/admin/admin.service.ts`).

Time-series charts pull from the `historical_metrics` table, populated by a daily cron job (`backend/src/admin/metrics-snapshot.service.ts`) and a manual backfill endpoint (`POST /api/admin/stats/backfill`).

## Data Sources

**Live queries** (computed on each request from current DB state):
- User funnel, user growth, review stats, review projects, total signups, UTM sources

**Historical metrics** (pre-computed daily snapshots from `historical_metrics` table):
- DAU over time, daily hours logged, new signups, submissions created, reviews completed, median review time

---

## User Funnel

Each stage counts distinct **users** who meet the criteria. A user only needs one qualifying project to count.

| Stage | Query | SQL/Prisma Logic |
|-------|-------|-----------------|
| Total Users | `User.count()` | All users in the system |
| Has Hackatime Account | `User.count({ hackatimeAccount: not null })` | Users who linked a Hackatime account |
| Created Project | `User.count({ projects: { some: {} } })` | Users with at least 1 project |
| 10+ Hackatime Hours | `User.count({ projects: { some: { nowHackatimeHours >= 10 } } })` | Users with any project that has 10+ tracked hours |
| At Least 1 Submission | `User.count({ projects: { some: { submissions: { some: {} } } } })` | Users with any project that has been shipped (submitted) |
| At Least 1 Approved Hour | `User.count({ projects: { some: { approvedHours >= 1 } } })` | Users with any project that has approved hours |
| 10+ Approved Hours | Raw SQL: `SUM(p.approved_hours) >= 10 GROUP BY user_id` | Users whose **total** approved hours across all projects >= 10 |
| 30+ Approved Hours | Same as above with threshold 30 | |
| 60+ Approved Hours | Same as above with threshold 60 | |

**Note:** The 10+/30+/60+ approved hours stages use raw SQL because they require summing `approved_hours` across all of a user's projects (Prisma's `some` filter checks individual projects, not sums).

---

## User Growth

| Metric | Calculation |
|--------|-------------|
| Total Users | `User.count()` |
| New users in the past 7 days | `User.count({ createdAt >= 7 days ago })` |
| New users in the past 30 days | `User.count({ createdAt >= 30 days ago })` |
| % User growth (7d) | `newLast7Days / (totalUsers - newLast7Days) * 100` — percentage of the pre-existing user base that the new 7-day signups represent |

**Chart:** New Users (30d) — daily new signups from `historical_metrics` where `metric = 'new_signups'`.

---

## Daily Active Users (DAU)

DAU is determined by the **Hackatime API**, not from our database. The daily cron job queries each linked user's Hackatime stats for that day.

| Metric | Calculation |
|--------|-------------|
| DAUs today | Most recent value from `historical_metrics` where `metric = 'dau'` |
| Avg. DAU (7d) | Mean of last 7 daily DAU values |
| Avg. DAU (30d) | Mean of last 30 daily DAU values |
| % DAU growth (7d) | `(avg_last_7_days - avg_previous_7_days) / avg_previous_7_days * 100` — compares this week's average DAU to last week's |

**How DAU is computed (cron job):**
1. Query all users with a non-null `hackatimeAccount` and at least one project with linked Hackatime projects (`nowHackatimeProjects`)
2. For each user, call `GET /api/v1/users/{account}/stats?features=projects&start_date={date}&end_date={date+1}`
3. Sum `total_seconds` across only the Hackatime projects linked to that user's projects
4. If that sum is over 600 seconds (10 minutes, `DAU_MIN_SECONDS`), the user was active that day
5. DAU = count of active users

The threshold was `> 0` seconds until 2026-11-24. That day every stored `dau` row (2026-10-19 to 2026-11-23) was recalculated under the 10-minute rule, using each user's linked projects as of that day, so the whole chart uses one rule. Only `dau` rows were rewritten; the backfill endpoint wasn't used because it also rewrites the other metrics using current data. Comparing both rules over Nov 10–23 showed the 10-minute cutoff gives about 15% fewer daily actives, with the same week-over-week growth.

**Chart:** DAU over time (30d) — from `historical_metrics` where `metric = 'dau'`.

**Daily Hours Logged chart:** From `historical_metrics` where `metric = 'total_tracked_hours'`. This is the cumulative `SUM(now_hackatime_hours)` across all projects as of each snapshot date.

---

## Review Stats — Hours

Computed live from current project state, except Approved Hours, which is read from Airtable.

| Metric | Calculation |
|--------|-------------|
| Tracked Hours | `SUM(project.nowHackatimeHours)` across all projects |
| Unshipped Hours | `SUM(project.nowHackatimeHours)` for projects with **no** submissions |
| Shipped Hours | `SUM(project.nowHackatimeHours)` for projects with **at least 1** submission |
| Hours in Review | `SUM(project.now_hackatime_hours)` for projects whose **latest** submission has `approval_status = 'pending'` (raw SQL with correlated subquery to find the max `created_at` submission) |
| Approved Hours | Sum of `Optional - Override Hours Spent` across the Airtable **Approved Projects** table (`AirtableService.fetchApprovedProjectHours()`) |
| Weighted Grants | `approvedHours / 10` |

**Approved Hours and Unified:** each Approved Projects row holds only the hours that ship added, so the sum is the total ever approved. It matches Taiyaki's weighted total in Unified, apart from rows that haven't been submitted there yet. A project keeps its approved hours while an update to it is pending or after one is rejected, so it can count under Approved Hours and under Hours in Review or Rejected Hours at once. If Airtable isn't configured or the read fails, the card uses `SUM(project.approvedHours)` from the database. Daily snapshots only count rows whose `Approved At` is on or before the snapshot day.

**Hours in Review SQL:**
```sql
SELECT COALESCE(SUM(p.now_hackatime_hours), 0)
FROM projects p
WHERE EXISTS (
  SELECT 1 FROM submissions s
  WHERE s.project_id = p.project_id
    AND s.approval_status = 'pending'
    AND s.created_at = (
      SELECT MAX(s2.created_at) FROM submissions s2
      WHERE s2.project_id = p.project_id
    )
)
```

**Chart:** Median Review Time (30d) — from `historical_metrics` where `metric = 'median_review_time_hours'`. The cron computes this via:
```sql
SELECT PERCENTILE_CONT(0.5) WITHIN GROUP (
  ORDER BY EXTRACT(EPOCH FROM (reviewed_at - created_at)) / 3600.0
) AS median_hours
FROM submissions
WHERE reviewed_at BETWEEN day_start AND day_end
```

---

## Review Stats — Projects

Project funnel showing the review pipeline. All computed live.

| Metric | Calculation |
|--------|-------------|
| Shipped | Projects with >= 1 submission (`submissions: { some: {} }`) |
| Fraud Checked | Projects with `joeFraudPassed = true` AND at least 1 submission. **Includes** already-reviewed projects. |
| In Queue | Projects with `joeFraudPassed = true` AND a pending submission, but **no** approved or rejected submissions. These are truly waiting for human review. |
| Reviewed | Projects with at least 1 submission that is approved or rejected |
| Approved | Projects with at least 1 approved submission |

**In Queue** uses a `NOT` clause to exclude projects that have any approved/rejected submission:
```
where: {
  joeFraudPassed: true,
  submissions: { some: { approvalStatus: 'pending' } },
  NOT: { submissions: { some: { approvalStatus: { in: ['approved', 'rejected'] } } } }
}
```

**Chart:** Projects Reviewed (30d) — from `historical_metrics` where `metric = 'reviews_completed'` (count of submissions reviewed per day).

---

## Signups

| Metric | Calculation |
|--------|-------------|
| Total Signups | `User.count()` |

**Chart:** Signups (30d) — from `historical_metrics` where `metric = 'new_signups'`.

---

## Referral Sources (UTM)

| Metric | Calculation |
|--------|-------------|
| Sources | `User.groupBy({ by: ['utmSource'] })` where `utmSource IS NOT NULL`, ordered by count descending |

UTM source is captured during signup: the landing page's `utm_source` (or `source`) query parameter goes to the login URL, through the OAuth state, and onto `User.utmSource` when the user is created. Landing links can also use `?ref=` (or the short `?r=`, which works the same):
- a player's referral code credits that player and records the source as `referral` (or `<utm_source>+referral`);
- anything else (a campaign link like `?ref=haven`) is recorded as the source itself, lowercased and cleaned to letters, numbers, `-` and `_`.

Only sign-ups after a source started being recorded show up here; it can't be filled in for people who already signed up.

---

## Historical Metrics (Cron Job)

**Schedule:** Daily at midnight UTC (`@Cron('0 0 * * *')`)
**Service:** `MetricsSnapshotService` in `backend/src/admin/metrics-snapshot.service.ts`

The cron computes all metrics for the **previous day** and upserts them into `historical_metrics` as individual rows (one per metric per day).

| Metric key | Value |
|-----------|-------|
| `dau` | Count of users with more than 10 minutes on linked Hackatime projects that day (via API) |
| `new_signups` | Users created that day |
| `submissions_created` | Submissions created that day |
| `reviews_completed` | Submissions reviewed that day |
| `median_review_time_hours` | Median hours between submission creation and review |
| `total_users` | Cumulative user count as of that day |
| `total_projects` | Cumulative project count as of that day |
| `total_tracked_hours` | Cumulative `SUM(nowHackatimeHours)` as of that day |
| `total_approved_hours` | Cumulative `SUM(approvedHours)` as of that day |
| `funnel` | JSON object with every funnel value as of that day |
| `review_hours` | JSON object with tracked/unshipped/shipped/inReview/approved/weightedGrants |
| `review_projects` | JSON object with shipped/fraudChecked/inQueue/reviewed/approved |
| `utm_sources` | JSON array of `{ source, count }` |

**Backfill:** `POST /api/admin/stats/backfill?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD[&overwrite=true]` runs the daily snapshot for each date in the range. Without `overwrite`, it skips any date that already has metrics saved; with `overwrite=true`, it replaces every metric for every date.

How accurate a backfilled day is depends on the metric:
- **Counted by date (accurate):** `new_signups`, `submissions_created`, `reviews_completed`, median review and fraud-check times, `total_users`, `utm_sources`.
- **Pulled again from Hackatime:** `dau` and `daily_hours_logged` are fetched for that day, filtered to each user's *currently* linked projects. Users who linked projects later now count toward earlier days.
- **Uses today's values (overstated for past days):** `total_tracked_hours`, `total_approved_hours`, the hours-based funnel steps, and `review_hours` all sum each project's current hours, so past days read higher than they really were.

To fix a single metric's history without touching the others, update just those `historical_metrics` rows rather than running the backfill with `overwrite`.

### Database Schema

```prisma
model HistoricalMetric {
  id        Int      @id @default(autoincrement())
  date      DateTime @db.Date
  metric    String   @db.VarChar(100)
  value     Json
  createdAt DateTime @default(now())

  @@unique([date, metric])
  @@index([metric])
  @@map("historical_metrics")
}
```
