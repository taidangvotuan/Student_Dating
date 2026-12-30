# Project Progress

_Last updated 2026-12-30 (Vietnam time)_

## Pilot release status

The local stack passed the checks below. Public staging has not been provisioned or verified. Before inviting real students, verify public HTTPS and WebSocket traffic, SMTP delivery and recovery, the Render deployment and shutdown cycle, and a staffed support URL. See the [staging runbook](staging-runbook.md).

The prepared [main ruleset](../.github/rulesets/main.json) still needs activation by a repository administrator. The file alone does not protect the branch.

---

## Module Implementation Status

| Module | Status | Scope |
|--------|--------|-------|
| Profile (`src/modules/profile/`) | ✅ Complete | Own profile, interests, and preferences |
| Discovery (`src/modules/discovery/`) | ✅ Complete | Eligible profile feed |
| Interaction (`src/modules/interaction/`) | ✅ Complete | Like, skip, and block actions |
| Matching (`src/modules/matching/`) | ✅ Complete | Match lifecycle and conversation coordination |
| Chat (`src/modules/chat/`) | ✅ Complete | Conversations, messages, and realtime events |
| Notification (`src/modules/notification/`) | ✅ Complete | Notification inbox and event-driven notifications |
| Account (`src/modules/account/`) | ✅ Complete | Email-based student verification status and account lifecycle |
| User (`src/modules/user/`) | ✅ Complete | Participant information, staff role assignment, and account restoration |
| Report (`src/modules/report/`) | ✅ Complete | Report tickets, evidence, moderation workflow, and processing history |
| CI/CD (`.github/workflows/`) | Checks configured | Four PR jobs, conditional GHCR publishing and optional Render deployment hook |

---

## Authentication

### JWT Middleware (`src/shared/middleware/authenticate.ts`)
- **Status: ✅ Complete**
- Extracts Bearer token from `Authorization` header.
- Verifies Supabase JWT claims and checks current pilot eligibility in PostgreSQL.
- Attaches the account ID and database role to `req.user` and `req.userRole`.
- Returns `401` on missing, invalid or expired tokens and `403` for ineligible accounts.
- Covered by `test/authenticate.test.ts` — valid token, missing header, invalid token, malformed header.

### Supabase Admin Client (`src/supabase/supabase.ts`)
- **Status: ✅ Complete**
- Single `supabaseAdmin` instance using `SUPABASE_SERVICE_ROLE_KEY`.
- Used by server-side authentication, account and media services. The service key never goes to the browser.

---

## Profile Module

### Implementation (`src/modules/profile/`)
- **Status: ✅ Complete**

| File | Status |
|------|--------|
| `profile.schemas.ts` | ✅ Zod schemas for all request bodies |
| `profile.service.ts` | ✅ Prisma queries with ownership enforcement (`student_id`) |
| `profile.controller.ts` | ✅ Request parsing, Zod validation, response shaping |
| `profile.router.ts` | ✅ Routes declared, `authenticate` middleware applied |

### Endpoints implemented

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/profile` | Get own profile, identity, interests and preferences |
| `PATCH` | `/api/profile` | Update own profile fields |
| `PUT` | `/api/profile/interests` | Replace own interest selections |
| `PUT` | `/api/profile/preferences` | Upsert own search preferences |
| `GET` | `/api/profile/interests` | List all active global interest tags |

---

## Discovery Module

### Implementation (`src/modules/discovery/`)
- **Status: ✅ Complete**
- Returns eligible, published profiles with the verified `.edu.vn` email badge. The CR-08 criteria use age, gender, faculty, cohort and interests.
- Filters compare public values only. Known faculty abbreviations such as CNTT match the full faculty name. Numeric cohorts match K2022, Khóa 2022 and 2022 without guessing a year from a class number.
- The student can see the domain of their verified school address. Public display is opt-in and excludes the email address.
- Excludes profiles that are unavailable, already interacted with, blocked, or already matched.
- Uses bounded pagination and a single feed query for the discovery results.

---

## Interaction Module

### Implementation (`src/modules/interaction/`)
- **Status: ✅ Complete**
- Provides separate authenticated actions for like, skip, and block, with `targetId` in the URL.
- Records matching work in PostgreSQL. The HTTP response acknowledges the like without waiting for the matching worker.
- Blocks clear interactions between the users and delegate match cancellation to Matching; Matching delegates conversation deactivation to Chat.

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/interactions/:targetId/like` | Like a profile |
| `POST` | `/api/interactions/:targetId/skip` | Skip a profile |
| `POST` | `/api/interactions/:targetId/block` | Block a profile |

---

## Account, User & RBAC Modules

### Implementation (`src/modules/user/`)
- **Status: ✅ Complete**
- Assigns ADMIN/MODERATOR roles behind authenticated ADMIN-only authorization.
- Supabase Auth confirms ownership of a `.edu.vn` student email via OTP; that confirmation is the student verification. Signup is open, with no roster or MSSV step.
- Staff use their own role. Admins see masked emails and no names in the account list; looking up one account by email or ID is audited.

| Method | Path | Authorization | Description |
|--------|------|---------------|-------------|
| `GET` | `/api/account/status` | Authenticated identity | Get email verification, role and lifecycle state |
| `GET` | `/api/users/me`, `/api/users/verification` | Eligible pilot account | Get own ID, role and Auth email confirmation |
| `PUT` | `/api/users/:userId/role` | ADMIN | Assign ADMIN or MODERATOR role |
| `POST` | `/api/users/:userId/restore-account` | ADMIN | Restore a temporarily suspended account |

---

## Matching Module

### Implementation (`src/modules/matching/`)
- **Status: ✅ Complete**
- The matching worker processes the durable pair queue and retries failed jobs.
- Creates or reactivates a match only when both accounts are active, there is no block in either direction, and a reciprocal like exists.
- Owns match cancellation; Chat owns associated conversation lifecycle changes.
- The durable matching worker persists the match, conversation and notification recipients together.

---

## Chat Module (`src/modules/chat/`)
- **Status: ✅ Complete**
- Provides participant-scoped conversation listing/details, paginated history, text sends, soft deletion, and read markers.
- Matching requests Chat to create/reactivate the unique conversation; inactive conversations retain readable history and reject new messages.
- Publishes message-created, message-deleted, and conversation-read events to authenticated participants over Socket.IO.
- Realtime connections verify Supabase access tokens and use the Redis Socket.IO adapter for cross-instance delivery.

---

## Notification Module (`src/modules/notification/`)
- **Status: ✅ Complete**
- Provides an authenticated, paginated notification inbox with unread counts, single/all read updates, deletion, and Vietnamese/English message formatting.
- Supports match and message notification types. Legacy card-verification types are readable for historical inbox records.

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/notifications` | List notifications with pagination, status filter, and locale |
| `GET` | `/api/notifications/unread-count` | Get unread notification count |
| `PUT` / `PATCH` | `/api/notifications/:id/read` | Mark one notification as read |
| `PUT` / `PATCH` | `/api/notifications/read-all` | Mark all notifications as read |
| `DELETE` | `/api/notifications/:id` | Delete a notification |

## Report Module

### Implementation (`src/modules/report/`)
- **Status: ✅ Complete**
- Accepts up to five optional HTTPS evidence URLs. Profile reports have one canonical identity per reporter and target while open, including older reports submitted with an arbitrary ID. Specific images, conversations and messages require validated content IDs.
- The API shares counters in Redis. Each 60-second window allows 600 API requests per IP, 240 per authenticated account and five report attempts per account. Exceeding a limit returns HTTP 429 with `Retry-After`.
- Provides moderator/admin queue listing, detail inspection, status transitions, and transactional processing history.
- Publishes report events for reporter notifications.

| Method | Path | Authorization | Description |
|--------|------|---------------|-------------|
| `POST` | `/api/reports` | Authenticated | Create a report ticket |
| `GET` | `/api/reports` | MODERATOR, ADMIN | List/filter report queue |
| `GET` | `/api/reports/:reportId` | MODERATOR, ADMIN | Get report details and history |
| `PATCH` | `/api/reports/:reportId/status` | MODERATOR, ADMIN | Review and update report status |

## Moderation, consent and support

- New signups accept the versioned terms before submitting the form. The Auth trigger requires matching consent and stores a private timestamp. Existing users have no inferred consent.
- Students can read community rules, use the configured support link, and request account deletion. A restricted account can view the recorded reason, expiry and appeal form. Administrators can review and answer requests. Submitting a request does not erase data or lift a sanction.
- Display names, biographies and photos share one review decision. An already published name remains visible until approval. A hidden image can be restored independently of the rest of the profile, with an audit entry.
- The account lookup HTTP route goes through the admin service and checks the actor's role. Duplicate catalog names return HTTP 409 with localized messages.
- HTTP and Socket.IO use one origin policy. Production startup requires `PILOT_WEB_ORIGIN`. Shutdown drains HTTP requests, running jobs and notification writes, and releases Redis and Prisma with a 25-second deadline.

## CI/CD and Docker

- Every PR targeting `main` runs backend quality, frontend quality including Prettier, a database upgrade and clean install, and a live pilot journey with disposable services.
- The image job runs after those checks on qualifying pushes to `main` and version tags. It publishes to `ghcr.io/<GHCR_USERNAME>/dating-app-backend` using the configured GHCR credentials. Pull requests skip publishing.
- The Render hook requires `PILOT_STAGING_AUTO_DEPLOY=true` and `RENDER_STAGING_DEPLOY_HOOK_URL`. Apply migrations separately before rollout.

## Local verification

| Check | Result |
| --- | --- |
| Backend | 273/273 tests passed. TypeScript build and Prisma validation passed. The production dependency audit reported zero vulnerabilities. |
| Frontend | 51/51 tests passed. Typecheck, lint, Prettier and production build passed. |
| Browser with demo or mocked services | 24 demo and 60 pilot tests passed across desktop and mobile scenarios. |
| Database | 26 migrations through `20261229030000_study_filters.sql`. Legacy upgrade preserved the account and conversation fixtures. All seven SQL suites passed after a fresh installation. |
| Real local services | One live browser journey and five integration suites passed with local Supabase Auth, Mailpit, Storage, PostgreSQL and Redis. The 20-attempt profile report test persisted one report. |
| Backend container | Node 22 image built and ran as a non-root user. Health, Prisma, Supabase, CORS, core acceptance and SIGTERM exit code 0 were verified locally. |
| External services | SMTP delivery outside Mailpit, public TLS, GHCR publishing and Render staging remain unverified. |
