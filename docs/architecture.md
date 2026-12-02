# Backend Architecture — Student Dating

## Modules


### `modules/profile`

Responsible for reading and updating the authenticated user's profile, interests, and search preferences.

| File | Responsibility |
|------|----------------|
| `profile.router.ts` | Declares routes, applies `authenticate` middleware to all routes |
| `profile.controller.ts` | Parses and validates requests via Zod, shapes HTTP responses |
| `profile.service.ts` | Applies profile business rules and ownership enforcement |
| `profile.schemas.ts` | Zod schemas for all request bodies |

### `modules/discovery`

Responsible for retrieving eligible profiles for the authenticated user, applying configured search preferences and excluding profiles that should not appear (for example, interacted, blocked, or already matched profiles). The feed requires a verified student; authenticated users can still read and update criteria before verification.

### `modules/interaction`

Responsible for the authenticated user's like, skip, and block actions. Likes delegate to Matching for a synchronous transaction that saves the like and, when eligible, creates/reactivates the match and conversation. Blocks clear interactions and cancel matches inside a transaction, then publish cancellation events after commit.

### `modules/matching`

Owns match eligibility and match persistence. The matching repository serializes likes and blocks for the canonical student pair with a PostgreSQL transaction advisory lock, then checks blocks, reciprocal likes, and active/verified account status. Match and conversation upserts occur in the same transaction as the like. Matching publishes creation events only after commit and only for newly created or reactivated matches; cancellation returns affected match IDs for Chat lifecycle handling. Structured application logs record match outcomes and involved user/match IDs.

### `modules/chat`

Owns conversation and message persistence, including deactivating conversations for canceled matches. Match conversations are created or reactivated atomically with match persistence by Matching. Structured application logs record user-facing conversation and message actions using actor/resource IDs, never message contents. Multi-step chat operations retain transactions where they protect consistency. Chat publishes live message events after successful persistence.

### `modules/notification`

Responsible for persistent in-app notifications. Follows a normalized 2-table model separating shared notification events (`notifications`) from per-user delivery state (`notification_recipients`).
Guarantees three architectural requirements:
1. **Zero static text in DB**: Titles and messages are dynamically formatted on read based on requested locale (`vi` / `en`) and referenced entity profiles.
2. **Rich relational IDs**: Carries direct foreign keys and references (`matchId`, `conversationId`, `actorId`) for instant deep-linking.
3. **Mutual notification support**: A single match event row is shared between both participants while tracking read/dismiss states independently.

Provides endpoints to list notifications with cursor pagination, fetch unread badge counts, mark single or all notifications read, and dismiss individual inbox items.

### `modules/user`

Owns student verification submissions and administrative role management. Students submit HTTPS document URLs and receive a pending verification state; moderators and admins process the review queue and record reviewer, timestamps, and rejection reasons. Role assignment is restricted to admins, while verification review is restricted to moderators and admins.

### `modules/report`

Owns report-ticket creation and moderation workflow. Authenticated users create reports containing the reporter, reported student, category, optional note, context metadata, and HTTPS evidence URLs. Moderators and admins list/filter the queue, inspect report details, and transition active reports. Every review writes an append-only history record transactionally with the status change, including reviewer, timestamps, decision, action, and note.

### `shared/events`

Provides the generic in-process `EventBus<Events>` (`publish`/`subscribe`) and shared event contracts:
- `matching.events.ts`: `matching.match-created` and `matching.match-cancelled` published by Matching; Notification subscribes to it via `notification.listener.ts` to create persistent mutual notifications.
- `user.events.ts`: verification submitted/reviewed events consumed by Notification.
- `report.events.ts`: report submitted/reviewed events consumed by Notification.

The shared layer transports events only and contains no business logic. Event delivery is process-local and non-durable: events can be lost on process failure and are not distributed across application instances. Notification listeners are initialized once during application startup.

### Realtime delivery

Socket.IO shares the application's HTTP server and uses the Redis adapter for cross-instance fan-out. Redis must be configured and reachable before the application starts. Socket.IO authenticates the Supabase access token from the handshake `auth.accessToken` field and assigns each connection to a server-controlled user room; clients cannot choose rooms.

The REST API remains the only message-write path. After a successful message transaction, Chat emits `chat.message.created` to the other conversation participant. Marking a conversation read emits `chat.conversation.read` with the reader ID and timestamp; successfully deleting a message emits `chat.message.deleted` with the message ID and deletion details. Both are sent only to the other participant. Matching emits `matching.match.created` to both participants after the match and conversation transaction commits, and `matching.match.cancelled` to both participants after cancellation. These events are transient and best-effort; clients recover missed updates by reloading existing REST resources after reconnecting.

### Module activity logging

Service action log messages use a source prefix and a concise operation plus outcome, for example `[Matching Service] Handle like created success` or `[Interaction Service] Like created success`. Failure messages use `failed`; structured metadata records the action and relevant actor/resource IDs, reason, and result counts. Logs exclude message bodies, verification rejection reasons, and profile field values.

## CI/CD and container delivery

The backend workflow in `.github/workflows/backend-ci.yml` runs quality checks only for pull requests or pushes that change `backend/**`. The quality job installs dependencies, runs tests, builds the backend, and audits production dependencies.

On pushes to `main` or version tags beginning with `v`, the publish job builds the multistage `backend/Dockerfile` image and pushes `ghcr.io/<GHCR_USERNAME>/dating-app-backend`, authenticated with `GHCR_TOKEN`. The image is tagged with the commit SHA and `latest`. After a successful push, the workflow invokes Render through `RENDER_DEPLOY_HOOK_URL`. Database migrations are intentionally not run during image startup.

---

## Authentication

The backend **does not handle signup or login**. All user authentication is managed by Supabase Auth on the frontend.

### How it works

Protected requests require a valid Supabase JWT in the `Authorization` header:

```
Authorization: Bearer <supabase_access_token>
```

The `authenticate` middleware in `src/shared/middleware/authenticate.ts` verifies the token server-side with Supabase Auth and attaches the verified user to `res.locals.user` before continuing to the module handler. Missing or invalid tokens result in an unauthorized error.

```
Request
  → Extract Bearer token from Authorization header
  → supabaseAdmin.auth.getUser(token)     # server-side Supabase round-trip
  → Attach user to res.locals.user
  → next()
  OR
  → next(new AppError(401, "Unauthorized"))
```

### Token lifecycle

Tokens are issued and managed by Supabase Auth. The frontend sends its current session token with protected requests.

### Identity and ownership

The verified identity is made available to protected modules through the request context. Modules enforce ownership so users can access or modify only their own resources.
