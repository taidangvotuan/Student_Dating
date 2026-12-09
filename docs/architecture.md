# Backend Architecture — Student Dating

## Modules

### `modules/account` and private identity records

Supabase Auth owns passwords and email OTP. After email confirmation, the account module verifies the MSSV against the matching active row in `student_private.student_roster` and persists the link in `student_private.student_identities`. Deactivation preserves that link. Reactivation requires fresh password AMR verified against Auth. Profile bio and avatar revisions are immutable and require approval before publication. `student_private.public_profile` applies privacy and uses the chosen display name.

### `modules/admin`

Admin owns roster validation/import, staff roles, catalog/groups, versioned settings, semesters and identity correction. Assigned moderators claim/review profile revisions and reports. Sanctions, audit and subject notices commit atomically; expiration respects newer bans. Analytics records immutable events with dimensions at event time and reports coverage start explicitly. CSV exports protect spreadsheet formula cells.



### `modules/profile`

Responsible for reading and updating the authenticated user's profile, interests, and search preferences.

| File | Responsibility |
|------|----------------|
| `profile.router.ts` | Declares routes, applies `authenticate` middleware to all routes |
| `profile.controller.ts` | Parses and validates requests via Zod, shapes HTTP responses |
| `profile.service.ts` | Applies profile business rules and ownership enforcement |
| `profile.schemas.ts` | Zod schemas for all request bodies |

### `modules/discovery`

Returns eligible, published profiles and excludes prior interactions, blocks and existing matches. Discovery and outgoing likes derive the `verified` badge from active roster enrollment. CR-08 removes GPS storage and distance criteria. Discovery uses age, gender, faculty, cohort and selected interests.

### `modules/interaction`

A like stores the interaction and queues work for the canonical student pair in one transaction. An unmatch or block uses the same pair lock, clears interactions and pending work, cancels the match, and deactivates its conversation transactionally. Unblocking removes only the caller's block and never restores likes or the connection. Reconnection requires two new likes and reuses the existing conversation and message history; see [connection lifecycle](matching-lifecycle.md).

### `modules/matching`

The worker claims durable PostgreSQL work under the canonical pair lock, rechecks both participants' eligibility and mutual likes, and persists the match, conversation and notification recipients in one transaction. Failed jobs remain available for retry with backoff. Realtime delivery follows commit.

### `modules/chat`

Owns the conversation and message API. Sending a message requires active participants, an active match and no block. Pair locks serialize sends with unmatches and blocks. Account locks are acquired in a separate SQL statement before checking eligibility, avoiding a stale snapshot after a concurrent deactivation. Per-user hide/restore preserves history; new activity reveals the conversation and cursor fingerprints reject changed lists. Inactive conversations remain readable by their participants. Chat publishes live updates after persistence.

### `modules/notification`

Responsible for persistent in-app notifications. Follows a normalized 2-table model separating shared notification events (`notifications`) from per-user delivery state (`notification_recipients`).
Guarantees three architectural requirements:
1. **Zero static text in DB**: Titles and messages are dynamically formatted on read based on requested locale (`vi` / `en`) and referenced entity profiles.
2. **Rich relational IDs**: Carries direct foreign keys and references (`matchId`, `conversationId`, `actorId`) for instant deep-linking.
3. **Mutual notification support**: A single match event row is shared between both participants while tracking read/dismiss states independently.

Provides endpoints to list notifications with cursor pagination, fetch unread badge counts, mark single or all notifications read, and dismiss individual inbox items.

### `modules/user`

Returns participant ID, role and Supabase Auth email confirmation. Admins can assign roles and restore temporarily suspended accounts. The account module owns student verification through MSSV enrollment. Moderation reviews profile revisions and reports.

### `modules/report`

Eligible participants can report another student and optionally provide evidence. Chat context is checked against the conversation participants. Moderators and admins review reports. Suspending a regular student and recording the decision are part of the same transaction.

### `shared/events`

The in-process event bus delivers operational notifications for reports. Match persistence and its inbox entries use the durable queue instead of this event bus.

### Realtime delivery

Socket.IO shares the application's HTTP server and uses the Redis adapter for cross-instance fan-out. Redis must be configured and reachable before the application starts. Socket.IO authenticates the Supabase access token from the handshake `auth.accessToken` field and assigns each connection to a server-controlled user room; clients cannot choose rooms.

The REST API remains the only message-write path. After a successful message transaction, Chat emits `chat.message.created` to the other conversation participant. Marking a conversation read emits `chat.conversation.read` with the reader ID and timestamp; successfully deleting a message emits `chat.message.deleted` with the message ID and deletion details. Both are sent only to the other participant. Matching emits `matching.match.created` to both participants after activating a conversation, and `matching.match.cancelled` to both participants after cancellation. These events are transient and best-effort; clients recover missed updates by reloading existing REST resources after reconnecting.

### Module activity logging

Service action log messages use a source prefix and a concise operation plus outcome, for example `[Matching Worker] Match created` or `[Interaction Service] Like created success`. Failure messages use `failed`; structured metadata records the action and relevant actor/resource IDs, reason, and result counts. Logs exclude message bodies, MSSV and profile field values.

## CI/CD and container delivery

The CI workflow in `.github/workflows/backend-ci.yml` checks the backend and frontend and runs the Supabase migration chain and SQL suites on a fresh database.

On pushes to `main` or version tags beginning with `v`, the publish job builds the multistage `backend/Dockerfile` image and pushes `ghcr.io/<GHCR_USERNAME>/dating-app-backend`, authenticated with `GHCR_TOKEN`. The image is tagged with the commit SHA and `latest`. Render staging deployment requires explicit opt-in and a staging hook. Database migrations are intentionally not run during image startup.

---

## Authentication

The backend **does not handle signup or login**. All user authentication is managed by Supabase Auth on the frontend.

### How it works

Protected requests require a valid Supabase JWT in the `Authorization` header:

```
Authorization: Bearer <supabase_access_token>
```

The middleware verifies Supabase claims, then checks confirmed UIT email and active account status in PostgreSQL. Student access requires an enrolled identity linked to an active roster record with the same email and an age of at least 18. Staff access can use a staff role and a pilot invitation. The middleware attaches the account ID and database role to the request. Socket.IO uses the same eligibility check for admission and event recipients.

### Token lifecycle

Tokens are issued and managed by Supabase Auth. The frontend sends its current session token with protected requests.

### Identity and ownership

The verified identity is made available to protected modules through the request context. Modules enforce ownership so users can access or modify only their own resources.
