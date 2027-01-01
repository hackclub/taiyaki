# Authentication & Authorization

Session-based authentication via Hack Club Auth (HCA) OAuth, with role-based access control across three roles: `user`, `admin`, `reviewer`.

## Flow Overview

```
Landing Page
  │
  ▼
GET /api/user/auth/login ──► Hack Club Auth (OAuth)
  │                                    │
  │  (signed state token, 10min TTL,   │  (user logs in)
  │   + hca_oauth_nonce cookie)        │
  │                                    ▼
  │                          GET /api/user/auth/callback
  │                            ├─ verify state signature + TTL
  │                            ├─ state nonce must match the cookie
  │                            ├─ exchange code for tokens
  │                            ├─ fetch user info from HCA
  │                            ├─ find or create user in DB
  │                            ├─ create session (21-day expiry)
  │                            ├─ set sessionId cookie
  │                            └─ redirect: new users → /app/onboarding (always);
  │                               otherwise the stored redirect path or /app
  │
  ▼
App Layout (frontend or admin)
  ├─ requireAuth() → GET /api/user/auth/me
  ├─ if not authenticated → redirect to landing
  └─ if onboarding incomplete → redirect to /app/onboarding
```

## OAuth Login

**Provider**: Hack Club Auth (`https://auth.hackclub.com`)

**Scopes requested**: `HACKCLUB_OAUTH_SCOPES` if set (prod trims it to `openid email name profile verification_status slack_id`, so signing up doesn't ask for an address or birthday), otherwise `openid email name profile phone birthdate address verification_status slack_id basic_info`.

**Shipping scopes**: shipping needs the address and birthday, so the ship step's re-auth (`POST /api/user/auth/sync` with `forShipping: true`) adds `birthdate address phone basic_info` to whatever login asks for. Hack Club Auth shows its consent screen for them the first time. Later plain logins ask for less again; the callback only overwrites the birthday and address when the claims are present, so the stored ones stay. All of these scopes have to be enabled on the Taiyaki app in Hack Club Auth. When a ship re-auth comes back without the birthday or address, the backend logs `[Auth] ship re-auth: HCA sent no … (granted scopes: …)`. The shop's "refresh from Hack Club" re-auth doesn't send `forShipping`.

### State Token

The login URL includes a signed state token to prevent CSRF:

- **Signing**: HMAC-SHA256 using `STATE_SECRET` env var, compared in constant time
- **Encoding**: base64url
- **TTL**: 10 minutes
- **Payload**: `{ referralCode, timestamp, redirectPath, utmSource, nonce, shipScopes }` (`shipScopes` marks a ship re-auth, for the missing-claims log)

The callback verifies the signature and checks the timestamp hasn't expired before proceeding.

**Browser binding.** A signed state on its own is replayable from any browser (login CSRF: get a victim to finish *your* login). So `GET /api/user/auth/login` and `POST /api/user/auth/sync` also set a random `hca_oauth_nonce` cookie (httpOnly, Secure, `SameSite=Lax`, path `/api/user/auth/callback`, 10 min, same domain rule as `sessionId`) and put the same nonce in the state. The callback reads and clears the cookie and refuses the state unless they match. Lax rather than Strict because the callback is a top-level redirect from HCA, which is cross-site for staging HCA and localhost.

The Hackatime link flow (`GET /api/hackatime/link` → `GET /api/hackatime/callback`) works the same way with a `hackatime_oauth_nonce` cookie, so only the browser that started linking can finish it. Without that, anyone could send their own link URL to someone else and get that person's Hackatime account (and hours) attached to their Taiyaki user.

`GET /api/user/auth/login` rejects an `email` that isn't a valid address (it's forwarded to Airtable) and is limited to 120 requests/min per client IP — high enough for a classroom behind one school NAT, low enough to bound Airtable writes from one source.

### Post-login Redirect

`GET /api/user/auth/login` accepts an optional `redirect` query param. It rides inside the signed state token as `redirectPath` and the callback redirects there after setting the session cookie. Two safeguards apply:

- **Relative paths only** — the callback rejects anything that doesn't start with `/` (or that starts with `//`), so a tampered state can't leave the origin.
- **New users always land on `/app/onboarding`** — a stored redirect cannot skip onboarding.

The admin login page uses this to return reviewers to the exact admin page they were headed to (e.g. `redirect=/admin/review`).

### Token Exchange

On callback (`GET /api/user/auth/callback?code=...&state=...`):

1. Verify state signature, TTL and the nonce cookie
2. Exchange authorization code for tokens via `POST https://auth.hackclub.com/oauth/token`
3. Fetch user profile via `GET https://auth.hackclub.com/oauth/userinfo`
4. Create or update user record
5. Gate first-time signups: banned users and new users HCA marks `ysws_eligible: false` (for example, 19 or older) are refused. Reviewers, admins, event viewers, superadmins and anyone signing in with a verified `@hackclub.com` email are exempt. `@hackclub.com` accounts also skip the aged-out (19+) limits on starting and shipping projects (`isHackClubEmail` in `backend/src/utils/age.ts`), and `/me` never reports them as `agedOut`.
6. Create session, set cookie, redirect

If any of that fails but the request already has a valid session (someone pressed the browser's back button out of onboarding and came back through a used nonce, code or state), the callback redirects to `/app` instead of returning the error. It never sets a session on that path, so the nonce check still blocks login CSRF. The app layout picks onboarding back up from there. Bans and YSWS-eligibility errors (`403`) still show.

## Session Management

### Cookie Configuration

```
Name:     sessionId
HttpOnly: true
Secure:   true (browsers allow it on http://localhost too)
SameSite: strict (production) / lax (development)
Path:     /
MaxAge:   21 days
Domain:   COOKIE_DOMAIN env var (optional)
```

A secondary `email` cookie is set for new users only (10-minute expiry, used by the landing page).

### Session Storage

Sessions live in the `UserSession` database table with fields: `id`, `userId`, `expiresAt`. The `sessionId` cookie value is the session's primary key.

### Validation

On every request, the global `AuthGuard` (unless `@Public()`):

1. Reads `sessionId` from cookies
2. Looks up the session in the database
3. Checks `expiresAt > now`
4. Injects `request.user` with the full user object
5. Throws `401 Unauthorized` if invalid or expired

### Logout

`POST /api/user/auth/logout` clears both cookies and deletes the session from the database.

## User Creation & Lookup

`findOrCreateUser()` handles both new signups and returning users:

**Lookup order**:
1. By `hcaId` (Hack Club Auth subject ID) — primary identifier
2. By `email` — secondary, catches users who existed before HCA linking. Only adopts a row with no `hcaId` (or the `import-…` placeholder the admin CSV import writes), and refuses when HCA says `email_verified: false`. A row already tied to a different HCA account is never logged into by email.

**New user defaults**:
- `role: 'user'`
- `firstName` / `lastName` from HCA claims (falls back to `'Temporary'` / `'User'`)
- `birthday`, `address`, `slackUserId`, `verificationStatus` from HCA claims
- `hackatimeAccount` looked up by email if available
- `rafflePos` calculated as max existing + 1
- Triggers Airtable `signUp` event sync

**Existing user updates**:
- `firstName`, `lastName`, `slackUserId`, `verificationStatus`, `birthday` updated if changed
- Address replaced as a unit from the HCA claim (all six fields, including clearing a dropped line 2); skipped when the claim has no street address so a transiently empty claim never wipes a stored address
- `hcaId`, `referralCode` set only if previously missing (an `import-…` placeholder `hcaId` counts as missing)

**Address recipient name** (`syncAddressName`, every login): the OIDC address claim has no name, so the callback also calls HCA's REST `GET /api/v1/me` with the access token (5s timeout) and stores the primary address's `first_name`/`last_name` in `addressFirstName`/`addressLastName`. Shipping uses these over the account name, so users can ship under a name other than their preferred one. Both are set to null when the `address` scope is granted but no primary address exists (HCA omits an empty `addresses` array). A failed request keeps the stored values and never blocks login. HCA tokens aren't stored, so the name only refreshes on the next login (or `POST /api/user/auth/sync`).

## Roles & Guards

### Role Enum

```typescript
enum Role {
  User = 'user',
  Admin = 'admin',
  Reviewer = 'reviewer',
}
```

### Guards

| Guard | Scope | Behavior |
|-------|-------|----------|
| `AuthGuard` | Global (all routes) | Validates session cookie, injects `request.user`. Bypassed by `@Public()`. |
| `RolesGuard` | Per-controller/route | Checks `request.user.role` against `@Roles()` metadata. Returns 403 if no match. |

### Decorators

| Decorator | Purpose | Example |
|-----------|---------|---------|
| `@Public()` | Skip auth entirely | Login and callback endpoints |
| `@Roles(Role.Admin)` | Restrict to admin | Admin dashboard endpoints |
| `@Roles(Role.Reviewer, Role.Admin)` | Restrict to reviewer or admin | Review queue, submission review |
| `@CurrentUser()` | Inject user from request | Parameter decorator for controller methods |

### Access Patterns

| Area | Required Role | Guard |
|------|--------------|-------|
| Public endpoints (login, callback, health) | None | `@Public()` |
| User endpoints (projects, shop, hackatime) | `user` (any authenticated) | `AuthGuard` only |
| Reviewer endpoints (`/api/reviewer/*`) | `reviewer` or `admin` | `AuthGuard` + `RolesGuard` |
| Admin endpoints (`/api/admin/*`) | `admin` | `AuthGuard` + `RolesGuard` |

## Onboarding

### Status Check

`GET /api/user/auth/onboarding-status` returns:

```typescript
{
  onboardComplete: boolean,     // user.onboardComplete flag
  needsBirthday: boolean,       // birthday is default (2000-01-01)
  isTemporaryUser: boolean,     // firstName is 'Temporary'
  hasPrefilledData: boolean,    // !isTemporaryUser && !needsBirthday
}
```

### Completion Triggers

Onboarding is marked complete (`onboardComplete: true`) in two places:

1. **Explicit**: `POST /api/user/auth/complete-onboarding` — user finishes the onboarding flow
2. **Implicit**: user creates their first project — `createProject()` auto-completes onboarding

Both sync an `onboardingCompleted` event to Airtable.

### Frontend Enforcement

The app layout (`/app/+layout.svelte`) checks onboarding status on mount. If `PUBLIC_ENABLE_ONBOARDING=true` and `onboardComplete` is false, the user is redirected to `/app/onboarding`. The onboarding page is a multi-step flow: an experience question (first-timers go to `/app/onboarding/tutorial`), Hackatime account linking, project setup, then linking the new project to its Hackatime project(s) (`LinkHackatimeStep`). That last step can be skipped. Creating the project already completes onboarding, so someone who skips it or leaves at that step isn't sent back. Instead the dashboard shows a "link Hackatime" note until every project is linked.

## Frontend Auth

### requireAuth() (`frontend/src/lib/auth.ts`)

```typescript
export async function requireAuth() {
  const response = await api.GET('/api/user/auth/me');
  if (!response.data || !response.data.hcaId) {
    window.location.href = '/';
    return false;
  }
  return true;
}
```

Called in the app layout's `onMount()`. Redirects unauthenticated users to the landing page.

### Landing Page

The landing page (`(platform)/+page.svelte`, served at `/`) checks auth twice:

- **On the server** (`(platform)/+page.server.ts`): if the request has a `sessionId` cookie, it calls `GET /api/user/auth/me` with that cookie and, when signed in, redirects to `/app` (307) before anything renders. `/app` then handles onboarding. A backend that's slow (2s timeout) or down just renders the landing.
- **On mount**: the session cookie is `SameSite=Strict` in production, so it isn't sent when someone follows a link from another site, and the server check sees no cookie. The page checks `/me` itself, and a signed-in visitor gets a "welcome back" box with a go button (to `/app/onboarding` if onboarding is incomplete, otherwise `/app`) in place of the sign-up form.
- If not authenticated → show landing page with login

## Admin Auth

### Admin Panel

The admin app is self-contained for auth — reviewers and admins never need the participant frontend:

- **Login page** (`admin/src/routes/login/+page.svelte`, public): "Sign in with Hack Club" button that calls `GET /api/user/auth/login?redirect=<intended admin path>` and forwards to the OAuth URL. If the visitor is signed in but lacks a privileged role, it shows an "no reviewer/admin access" state with a sign-out-and-switch-account action and a link to the main site.
- **Layout gate** (`(app)/+layout.svelte`): resolves the user once via the shared `#lib/auth.ts` store (`ensureUser()`); unauthenticated visitors are sent to `/admin/login?next=<current path>` so login returns them to where they were headed. Non-privileged users are sent to the login page's unauthorized state.
- **Global 401 handling** (`#lib/api/client.ts` middleware): any 401 mid-session redirects to `/admin/login?next=<current path>` (skipped on the login page itself, which probes `/me` while signed out).
- **Sign out**: the sidebar's sign-out button calls `POST /api/user/auth/logout`, clears the store, and lands on `/admin/login`.

Privileged roles for the admin app: `admin`, `superadmin`, `reviewer`, `event_viewer`, `faq_editor`. A `faq_editor` with no other role (an FAQ collaborator, added from the FAQ page) sees only the FAQ and guides pages: the sidebar lists just those, and the layout sends every other admin path to `/admin/faq` without rendering it.

## Security Summary

| Measure | Implementation |
|---------|---------------|
| XSS protection | `httpOnly` cookies (JS can't read session) |
| CSRF protection | `sameSite: strict` in production + HMAC-signed state tokens |
| HTTPS enforcement | `secure: true` cookie flag everywhere |
| Session expiry | 21-day TTL, validated against database on every request |
| State replay | 10-minute TTL on OAuth state tokens, plus a per-browser nonce cookie (HCA login and Hackatime link) |
| Rate limiting | 600 req/min per signed-in user, or per client IP when signed out; tighter on login, uploads, purchases and gift codes. The gateway resolves the IP and forwards it as `X-Client-IP`: `CF-Connecting-IP` only on Cloudflare-fronted hosts (`CLOUDFLARE_HOSTS`, default `taiyaki.hackclub.com`), the last `X-Forwarded-For` hop everywhere else, since on the preview and per-service `*.k.hackclub.dev` hosts the Cloudflare header is client-supplied |
| Role enforcement | Global `AuthGuard` + per-route `RolesGuard` |
| PII scoping | Reviewer endpoints strip email, address, birthday |
