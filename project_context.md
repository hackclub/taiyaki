# Horizons — Hack Club Spring Event

A platform for Hack Club's Horizons event where high school students submit projects, earn hours via Hackatime, and receive approval/feedback from reviewers.

## Architecture

- **Frontend + Admin**: Next.js App Router, plain JavaScript, React 19 — currently plain-text placeholder pages with no CSS
- **Backend**: NestJS + Prisma (PostgreSQL)
- **Package manager**: pnpm
- **API communication**: relative `/api/*` calls through the gateway (not wired up yet)

## Codebase Structure

```
spring-event/
├── backend/
│   ├── prisma/
│   │   └── schema.prisma              # DB models (User, Project, Submission, ReviewerNote, etc.)
│   └── src/
│       ├── app.module.ts              # Root module — registers all feature modules
│       ├── auth/                      # Auth guard (global), roles guard, Role enum (user/admin/reviewer)
│       ├── admin/                     # Admin endpoints — full PII access, all CRUD
│       ├── reviewer/                  # Reviewer endpoints — scoped PII, review queue, approve/reject
│       │   ├── reviewer.controller.ts # GET /api/reviewer/queue, PUT .../review, notes, checklist
│       │   ├── reviewer.service.ts    # Scoped data queries, timeline builder, approval flow
│       │   └── dto/                   # ReviewSubmissionDto, SaveNoteDto, SaveChecklistDto
│       ├── projects/                  # User-facing project CRUD, submissions
│       ├── hackatime/                 # Hackatime hours integration
│       ├── mail/                      # Email service (templates, job queue)
│       ├── airtable/                  # Airtable sync for approved projects
│       ├── slack/                     # Slack notifications
│       ├── shop/                      # Shop items and transactions
│       ├── gift-codes/                # Gift code generation and claiming
│       ├── uploads/                   # File upload handling
│       └── user/                      # User profile management
│
├── frontend/                          # User-facing Next.js app (see frontend/FRONTEND.md)
│   └── app/
│       ├── layout.js                  # Root layout
│       ├── page.js                    # Landing page
│       ├── [eventname]/               # Per-event landing pages
│       ├── app/                       # Signed-in user routes (home, projects, ship flow, shop, events)
│       ├── faq/ …                     # FAQ pages
│       └── projects/[id]/             # Public project page
│
├── admin/                             # Admin/reviewer Next.js app at /admin (see admin/ADMIN.md)
│   └── app/
│       ├── login/                     # Sign-in page
│       └── (app)/                     # Signed-in pages: review, projects, users, shop, events, …
│
└── .claude/
    └── CLAUDE.md                      # Coding standards and conventions
```

## Key Patterns

- **Roles**: `user`, `admin`, `reviewer` — defined in `auth/enums/role.enum.ts`
- **Auth**: Global `AuthGuard` validates session cookies; `RolesGuard` + `@Roles()` decorator for per-route access
- **Reviewer scoping**: Reviewer endpoints strip PII (no email, address, birthday) — only expose name, Slack ID, computed age
- **Pages**: Next.js App Router `page.js` files in plain JavaScript; server components unless a page needs state
