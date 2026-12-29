# API Reference — Student Dating Backend

> **Base URL:** `http://localhost:3000`  
> **Content-Type:** `application/json` for all request/response bodies.

---

## Table of Contents

1. [Authentication](#authentication)
2. [Error Format](#error-format)
   - [API rate limits](#api-rate-limits)
3. [Utility Endpoints](#utility-endpoints)
4. [Profile Endpoints](#profile-endpoints)
5. [Media Endpoints](#media-endpoints)
6. [Chat Endpoints](#chat-endpoints)
7. [Notification Endpoints](#notification-endpoints)
8. [User Endpoints](#user-endpoints)
9. [Report Endpoints](#report-endpoints)
10. [Enum Reference](#enum-reference)

---

## Authentication

The backend **never** handles signup or login. All user authentication is managed by **Supabase Auth** directly on the client.

### Frontend Signup Flow

Students aged 18+ register using a student address under a `.edu.vn` domain. Supabase signup metadata must include `fullname`, `birthday` in YYYY-MM-DD format, `terms_accepted: true` and `terms_version: "2026-12-29"`. Send the consent fields only after explicit acceptance. The signup trigger records the version and timestamp privately. Existing accounts retain their original history. Confirm the six-digit email OTP to verify the address. Faculty and cohort are self-declared.

Participant APIs and Socket.IO require active membership. The account status and support endpoints below also serve suspended users. Configure the exact browser origin in `PILOT_WEB_ORIGIN` in production. Without a setting, development allows only HTTP localhost and 127.0.0.1 on port 5173.

### Authenticating API Requests

Every protected endpoint requires a valid Supabase JWT in the `Authorization` header:

```
Authorization: Bearer <supabase_access_token>
```

Obtain the token from `supabase.auth.getSession()` or any `supabase.auth.signIn*()` call on the frontend.

### Student-only endpoints

Moderators and admins oversee the pilot and do not take part in it. The dating endpoints accept only accounts with role `USER`:

- `/api/profile/*`
- `/api/discovery/*`
- `/api/interactions/*`
- `/api/chat/*`
- `POST /api/media/upload-url` and `POST /api/media/finalize`

A staff account receives `403` with code `STAFF_NOT_ALLOWED`. Staff can still read media with `GET /api/media/:assetId` to review avatars on revisions assigned to them, and use the notification, report, moderation and admin endpoints. A staff account's profile is never published, so it does not appear in discovery and cannot be liked or matched.

---

## Error Format

Domain errors use `status: "fail"` for 4xx responses and `status: "error"` for 5xx responses. Some also include a stable `code`. For example, an exhausted request quota returns HTTP 429.

```json
{
  "status": "fail",
  "error": "Too many requests. Please try again later.",
  "code": "RATE_LIMITED"
}
```

| HTTP Status | Cause |
|-------------|-------|
| `400` | Bad request / business logic error |
| `401` | Missing, invalid, or expired JWT |
| `403` | Authenticated but not authorized |
| `404` | Resource not found |
| `409` | Duplicate record or conflicting state |
| `422` | Zod validation failure (request body schema error) |
| `429` | Request quota reached. Wait for the number of seconds in `Retry-After`. |
| `500` | Internal server error |
| `503` | A required service is unavailable. `RATE_LIMIT_UNAVAILABLE` indicates that the shared counter could not be checked. |

**Zod 422 errors** include an `issues` array.

```json
{
  "status": "fail",
  "error": "Validation Error",
  "issues": [
    {
      "path": "context.id",
      "message": "A profile report must refer to the reported student."
    }
  ]
}
```

---

## API rate limits

API instances share counters in Redis. Each counter has a 60-second window starting with the first request. Rejected requests do not extend the window.

| Scope | Limit per window |
|-------|-----------------:|
| Requests to `/api/*` per client IP, before body parsing or token verification | 600 |
| Authenticated requests per verified account, including account lifecycle routes | 240 |
| Submission attempts to `POST /api/reports` per verified account, including invalid bodies and duplicates | 5 |

The limits apply together. A new access token for the same account shares the same quota. Health checks at `/health` and CORS preflight requests are excluded.

By default the server uses the socket peer address and ignores `X-Forwarded-For`. For a deployment behind reverse proxies, set `HTTP_TRUSTED_PROXIES` to a comma-separated list of the proxy IPs or CIDRs. Each trusted hop must set or append its peer address to `X-Forwarded-For`. Express uses the first untrusted address when walking back from the socket. Without this configuration clients behind the same proxy share its IP quota.

---

## Utility Endpoints

### `GET /`

Welcome message. No authentication required.

**Response `200`:**
```json
{ "message": "Student Dating API" }
```

---

### `GET /health`

Configuration health check — no network calls made.

**Response `200`:**
```json
{
  "status": "ok",
  "environment": "development",
  "port": 3000,
  "supabaseConfigured": true,
  "databaseConfigured": true
}
```

---

### `GET /api/supabase/status`

Live connectivity check against Supabase Auth. No authentication required.

**Response `200`:**
```json
{ "status": "ok", "supabase": "connected" }
```

**Response `503`:**
```json
{ "status": "error", "supabase": "unreachable", "message": "..." }
```

---

### `GET /api/prisma/status`

Live connectivity check against PostgreSQL via Prisma. No authentication required.

**Response `200`:**
```json
{ "status": "ok", "database": "connected" }
```

**Response `503`:**
```json
{ "status": "error", "database": "unreachable", "message": "..." }
```

---

## Profile Endpoints

All `/api/profile` endpoints require `Authorization: Bearer <token>`.

---

### `GET /api/profile`

Retrieve the authenticated user's profile. The response contains profile fields directly under `data`, including `studentId`, `fullName`, `birthDate`, and `visibility`. Joined interests are in `profileInterests[].interest`, preferences are in `searchPreference` (nullable), and account status is in `student.accountStatus`. Read email verification through `GET /api/account/status`.

---

### `PATCH /api/profile`

All fields are optional. A changed display name, bio or avatar creates a pending review of the combined snapshot. The last approved content stays public unless moderated. The response includes `displayName`, `phone`, `privacy`, `approvedRevision` and the latest `pendingRevision` (possibly rejected). A revision's `avatarModerationHidden` indicates a hidden photo. The read-only `schoolDomain` comes from the confirmed email. Sharing the domain with other students requires `privacy.school=true` and never exposes the email address.

**Request Body:**
```json
{
  "displayName": "Tên hiển thị",
  "gender": "Nam",
  "bio": "Hello world",
  "avatarAssetId": null,
  "privacy": { "age": true, "gender": true, "school": false, "faculty": true, "cohort": true, "interests": true, "connectionGoal": true },
  "connectionGoal": "Bạn bè",
  "visibility": "CON_HOAT_DONG"
}
```

**`visibility` values users may set:**

| Value | Meaning |
|-------|---------|
| `CON_HOAT_DONG` | Visible / active in discovery |
| `BI_AN` | Hidden from discovery |

> `BI_KHOA` and `NGUNG_SU_DUNG` are backend/admin-only and will be rejected if submitted by a user.

**Response `200`:**
```json
{
  "status": "success",
  "data": { "profile": { "...updated fields..." } }
}
```

---

### `PUT /api/profile/interests`

Replace the authenticated user's interest selections. Submit an empty array to clear all interests.

**Request Body:**
```json
{
  "interestIds": [
    "550e8400-e29b-41d4-a716-446655440000",
    "6ba7b810-9dad-11d1-80b4-00c04fd430c8"
  ]
}
```

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "interests": [
      { "id": "uuid", "name": "Gaming", "category": "Entertainment" }
    ]
  }
}
```

**Response `400`:** One or more IDs are invalid or inactive.

---

### `PUT /api/profile/preferences`

Upsert the authenticated user's search preferences.

**Request Body:**

| Field | Type | Constraints |
|-------|------|-------------|
| `minAge` | `number` | ≥ 18, ≤ `maxAge` |
| `maxAge` | `number` | ≤ 100 |
| `preferredGender` | `string \| null` | Free text or null |
| `preferredFaculty` | `string \| null` | Free text or null |
| `verifiedOnly` | `true` | Optional, always enabled |

```json
{
  "minAge": 18,
  "maxAge": 25,
  "preferredGender": "Nữ",
  "preferredFaculty": null,
  "verifiedOnly": true
}
```

**Response `200`:**
```json
{
  "status": "success",
  "data": { "preferences": { "...upserted fields..." } }
}
```

---

Discovery returns eligible, published profiles. The `verified` badge indicates a confirmed `.edu.vn` email. Like and skip lists use the same public projection. Only public faculty and cohort values can match filters. The server recognizes aliases such as CNTT for Công nghệ thông tin and K2022 for Khóa 2022. Custom values compare case- and accent-insensitively. A cohort number such as K17 does not imply the year 2017. Every selected interest must be visible and active. Shared public interests determine rank with student ID as a stable tie-break. Hidden ages match only the default 18–100 range.

### `GET /api/discovery/criteria`

Get the authenticated user's discovery search criteria. If no criteria have
been saved yet, the defaults are `minAge: 18`, `maxAge: 100`,
`preferredGender: null`, `preferredFaculty: null`, `preferredCohort: null`,
`interestIds: []` and `verifiedOnly: true`.

### `PUT /api/discovery/criteria`

Update one or more discovery criteria. Omitted fields remain unchanged; nullable
filters (`preferredGender`, `preferredFaculty` and `preferredCohort`) can be
cleared by sending `null`. Send an empty `interestIds` array to clear the interest
filter. The effective minimum age cannot exceed the maximum age.

**Request Body:**
```json
{
  "minAge": 18,
  "maxAge": 25,
  "preferredGender": "Nữ",
  "preferredFaculty": null,
  "verifiedOnly": true
}
```

Both endpoints return `{ "status": "success", "data": { ...criteria } }`.

---

### `GET /api/interactions/likes`

Lists the authenticated student's current outgoing likes for the **Đã thích** tab of the **Lượt thích** page.
Accepts `limit` (1–50, default 20) and an optional target student UUID `cursor`.
Returns `{status:"success",data:{items:Candidate[],nextCursor:string|null}}`, using
the same public profile projection as Discovery. Blocked pairs and unpublished,
hidden, inactive or ineligible profiles are excluded. Results use ascending target
UUID order; pass `nextCursor` to retrieve the next page. Incoming likes are never
included.

### `GET /api/interactions/likes/received`

Lists students who liked the authenticated student and are still waiting for an
answer, for the **Thích bạn** tab. Accepts the same `limit` and `cursor` (liker
UUID) and returns the same shape as `GET /api/interactions/likes`. A liker is
excluded once the viewer likes or skips them, when the pair has any match
(including a cancelled one, so reconnect likes stay private), when either side
blocked the other, and when the liker's profile is hidden, unpublished, inactive
or ineligible. Answer with `POST /api/interactions/:targetId/like` or `/skip`.

### `GET /api/interactions/skips`

Lists profiles the authenticated student skipped, for the **Đã bỏ qua** tab, so a
skip can be revisited. Accepts the same `limit` and `cursor` (target UUID) and
returns the same shape and exclusions as `GET /api/interactions/likes`. Change the
decision with `POST /api/interactions/:targetId/like`, or withdraw the skip with
`DELETE /api/interactions/:targetId/skip`.

### `POST /api/interactions/:targetId/like`
### `POST /api/interactions/:targetId/skip`
### `POST /api/interactions/:targetId/block`

Like, skip, or block an active profile. The authenticated user's ID is used as
the actor; `targetId` in the URL must identify another active profile. These
endpoints do not require a request body.

Repeating an action is safe; like/skip updates the current interaction. A
successful like queues durable work for asynchronous matching; the response
confirms the like was saved and does not report whether a match was created.
A first like that the other student has not answered creates one `DUOC_THICH`
notification for them, in the same transaction, and emits
`interaction.like.received` to them. A like from a profile that is not published
yet stays private: it is announced the first time the target reads their inbox
(`GET /api/notifications` or `/unread-count`) after the actor's profile is
published, if it still waits for an answer. The response's `heldUntilPublished`
is `true` for such a like; it depends only on the actor's own profile and says
nothing about the target. No notification is sent when the target already liked or skipped the actor
(a mutual like produces `GHEP_DOI` instead), when the pair has ever matched
(a **Kết nối lại** like stays private), or when the actor already notified this
target. Repeating a like or a skip never notifies. When the notified student
answers with a like or a skip, their unread `DUOC_THICH` notification from that
student is marked read in the same transaction, so a mutual like leaves only the
`GHEP_DOI` notification unread. A block or unmatch deletes
pending `DUOC_THICH` notifications between the pair in both directions. A block removes
interactions and pending matching work in both directions, cancels an existing
match, and disables its conversation. A blocked pair cannot like or skip each
other.

After an unmatch, this same like endpoint is used by the **Kết nối lại** button.
Both students must submit a new like before the worker reactivates their existing
match and conversation; previous likes do not count and history is preserved.

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "action": "THICH",
    "heldUntilPublished": false
  }
}
```

`heldUntilPublished` is returned by `/like` only.

---

### `POST /api/interactions/:targetId/unmatch`

Cancel an existing connection with the target student. No request body is needed.
The operation atomically invalidates both previous interactions, removes pending
matching work, cancels the match, and makes its conversation read-only. It does
not delete messages or block either student. A single new like cannot restore
the connection. Repeating the request for an already cancelled match is a no-op.

**Response `200`:**
```json
{
  "status": "success",
  "data": { "action": "HUY_KET_NOI", "matched": false, "matchId": null }
}
```

### `DELETE /api/interactions/:targetId/skip`

Withdraw the authenticated student's skip of the target. No request body is
needed. The target can appear in Discovery again, and an unanswered first like
from the target returns to **Thích bạn** (its notification stays read). A like is
never removed by this endpoint. Nobody is notified. Repeating the request is safe.

**Response `200`:**
```json
{
  "status": "success",
  "data": { "action": "HUY_BO_QUA", "matched": false, "matchId": null }
}
```

### `DELETE /api/interactions/:targetId/block`

Remove only the authenticated student's block on the target. No request body is
needed. This never removes the other student's block, restores old likes,
reactivates a connection, or sends a match notification. Both students must like
again after all blocks are removed. Repeating the request is safe.

**Response `200`:**
```json
{
  "status": "success",
  "data": { "action": "BO_CHAN", "matched": false, "matchId": null }
}
```

Both operations derive the actor from the authenticated session and validate
`targetId` as another student's UUID. Unmatching a pair with no existing match
returns `404`. See [connection lifecycle](matching-lifecycle.md)
for the full transition rules and verification scenarios.

---

### `GET /api/profile/interests`

List all globally available, active interest tags.

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "interests": [
      { "id": "uuid", "name": "Gaming", "category": "Entertainment" },
      { "id": "uuid", "name": "Hiking", "category": "Sports" }
    ]
  }
}
```

---

## Media Endpoints

All `/api/media` endpoints require `Authorization: Bearer <token>`. Media uploads use the private Supabase Storage bucket `media`; files are limited to 5 MB and `image/jpeg`, `image/png`, or `image/webp`.

### `POST /api/media/upload-url`

Request a one-time signed upload URL. The server generates a unique object path under the authenticated user's ID; clients cannot choose the bucket or path.

**Request:**
```json
{ "contentType": "image/webp" }
```

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "bucket": "media",
    "path": "<authenticated-user-id>/<generated-id>.webp",
    "signedUrl": "https://<project>.supabase.co/storage/v1/object/upload/sign/...",
    "token": "<signed-upload-token>",
    "expiresInSeconds": 7200
  }
}
```

Upload directly from the client with `supabase.storage.from(bucket).uploadToSignedUrl(path, token, file, { contentType })`.

## Chat Endpoints

All endpoints require a valid Supabase access token. Realtime delivery, typing
indicators, presence, attachments, and push notifications are not included in
this REST API.

### Conversation lifecycle and access

- A successful match causes the Chat module to create or reactivate its unique
  conversation. Clients do not create conversations directly; an existing
  match reactivates the existing conversation rather than duplicating it.
- Only the two students in the matched pair may read or write the conversation.
  The backend derives the caller ID from the JWT and never accepts a sender ID
  from the request body.
- A conversation deactivated after an unmatch or block remains available to its
  participants for reading history, but messages cannot be sent or deleted. After an
  unmatch, two new mutual likes reactivate the same conversation. A block must
  first be removed by its owner; removing it alone never reactivates chat.
- Chat rows are written through the trusted backend, not directly through the
  Supabase Data API.

### `GET /api/chat`

List the authenticated user's conversations, ordered by latest activity
timestamp descending and conversation ID descending as a stable tie-breaker.
The activity timestamp is the conversation's latest update: match creation,
reactivation or deactivation, message send, or message deletion. Both active and
deactivated conversations are included.

**Query parameters:**

| Name | Type | Default | Description |
|------|------|---------|-------------|
| `limit` | integer | `20` | Page size, from 1 to 50. |
| `cursor` | string | — | Opaque snapshot cursor returned by the previous page. Omit for the first page. |

Each item includes the conversation ID and status, match ID, the other
participant's public profile summary, latest non-deleted message preview (or
`null`), unread message count for the caller, and creation/activity timestamps. The activity
timestamp is refreshed when a message is sent. Unread count is the number of
non-deleted messages from the other participant after the caller's saved
message position, ordered by `sentAt` and then message ID.

Each item also includes `canReconnect`, `hasLiked`, and `isBlockedByMe`.
`canReconnect` indicates an inactive connection whose participants are eligible
and have no block in either direction. `hasLiked` describes only the caller's
current like; it never reveals a unilateral incoming like. `isBlockedByMe`
allows the caller to remove their own block. These fields inform the UI; write
endpoints always recheck the current eligibility and connection state.

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "conversations": [
      {
        "id": "conversation-uuid",
        "matchId": "match-uuid",
        "status": "HOAT_DONG",
        "canReconnect": false,
        "hasLiked": true,
        "isBlockedByMe": false,
        "participant": {
          "id": "student-uuid",
          "fullName": "Nguyen Van A"
        },
        "latestMessage": {
          "id": "message-uuid",
          "senderId": "student-uuid",
          "body": "Hello!",
          "sentAt": "2026-11-05T08:30:00.000Z"
        },
        "unreadCount": 2,
        "createdAt": "2026-11-05T08:00:00.000Z",
        "activityAt": "2026-11-05T08:30:00.000Z"
      }
    ],
    "nextCursor": "opaque-cursor-or-null"
  }
}
```

### `GET /api/chat/:conversationId`

Get one conversation's status, match ID, both participant summaries, the
caller's read timestamp, latest message preview, unread count, and the same
`canReconnect`, `hasLiked`, `isBlockedByMe` fields as the list. Deactivated
conversations can be retrieved by their participants so they can read history.

Returns `404` when the conversation does not exist or the caller is not a
participant.

### `GET /api/chat/:conversationId/messages`

List a conversation's messages in reverse chronological order using the stable
`sentAt DESC, id DESC` ordering. Pages are cursor-based; the opaque cursor
identifies the last item from the previous page. The API returns at most 100
messages per page (default 30). Deleted messages remain in the history as
tombstones with `status: "DA_XOA"`, `body: null`, and `deletedAt` set.

**Query parameters:**

| Name | Type | Default | Description |
|------|------|---------|-------------|
| `limit` | integer | `30` | Page size, from 1 to 100. |
| `cursor` | string | — | Opaque cursor returned by the previous page. Omit for the newest page. |

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "messages": [
      {
        "id": "message-uuid",
        "conversationId": "conversation-uuid",
        "senderId": "student-uuid",
        "body": "Hello!",
        "status": "DA_GUI",
        "sentAt": "2026-11-05T08:30:00.000Z",
        "deletedAt": null
      }
    ],
    "nextCursor": "opaque-cursor-or-null"
  }
}
```

Returns `404` when the conversation does not exist or the caller is not a
participant.

### `POST /api/chat/:conversationId/messages`

Send a text message to an active conversation. The sender is taken from the
authenticated JWT. A new message must contain 1–1,000 Unicode code points after
trimming. Existing longer messages remain in conversation history.

**Request:**
```json
{ "body": "Hello!" }
```

**Response `201`:**
```json
{
  "status": "success",
  "data": {
    "id": "message-uuid",
    "conversationId": "conversation-uuid",
    "senderId": "authenticated-student-uuid",
    "body": "Hello!",
    "status": "DA_GUI",
    "sentAt": "2026-11-05T08:30:00.000Z",
    "deletedAt": null
  }
}
```

Returns `404` when the conversation does not exist or the caller is not a
participant, `409` when the conversation is deactivated, and `422` for an empty
or overlong message body.

### `DELETE /api/chat/:conversationId/messages/:messageId`

Soft-delete a message authored by the authenticated user. Deletion clears the
stored body, sets `status` to `DA_XOA`, and records `deletedAt`; it does not
remove the message row, preserving history order for both participants.

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "id": "message-uuid",
    "conversationId": "conversation-uuid",
    "senderId": "authenticated-student-uuid",
    "body": null,
    "status": "DA_XOA",
    "sentAt": "2026-11-05T08:30:00.000Z",
    "deletedAt": "2026-11-05T08:35:00.000Z"
  }
}
```

Returns `404` if the message or conversation is not found or the caller is not
a participant, `403` if the caller is not the message author, and `409` when the
conversation is inactive. In an active conversation, repeating a delete for an
already deleted message returns its existing tombstone.

### `PUT /api/chat/:conversationId/read`

Send `{ "messageId": "incoming-message-uuid" }` for the latest incoming message
displayed in the conversation. The server uses that message's `sentAt` and ID to
mark all incoming messages through that position as read. A request for an older
or already acknowledged message returns the current marker without moving it.

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "conversationId": "conversation-uuid",
    "studentId": "authenticated-student-uuid",
    "lastReadAt": "2026-11-05T08:35:00.000Z",
    "lastReadMessageId": "incoming-message-uuid"
  }
}
```

Returns `404` for an inaccessible conversation and `422` when `messageId` is
missing, invalid, or does not reference a message received in that conversation.
Reading inactive history still updates the caller's own read marker, but does
not send a read receipt to the other participant.

Conversation list cursors preserve the activity timestamp and stable
conversation-ID tie-breaker. If any conversation activity changes after the
first page, the API returns `409` and the client should restart pagination to
avoid silently omitting or duplicating conversations. Unread counts are
calculated when each page is read.

For all endpoints, malformed UUIDs or invalid query/body values return `422`;
unauthenticated requests return `401`. Error responses use the standard format
documented above.

---

## Notification Endpoints

All notification endpoints require authentication via Supabase JWT. Text is dynamically formatted on read using the requested locale (`vi` or `en`), guaranteeing zero static text in database storage. Text is Vietnamese unless the request passes `locale=en`; the `Accept-Language` header is ignored, because browsers list English as a fallback language.

Reading the inbox (`GET /api/notifications` or `/unread-count`) first announces likes that were held back while their sender's profile was unpublished (see `POST /api/interactions/:targetId/like`). Each such `DUOC_THICH` notification keeps its recipient in its metadata, so a notification the student deleted is not sent again.

### `GET /api/notifications`

Retrieve paginated notifications for the authenticated user ordered newest-first.

**Query Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `limit` | number | No | Number of notifications to return (1-50, default `20`). |
| `cursor` | UUID | No | Cursor for pagination (ID of last received notification). |
| `status` | string | No | Filter by read status: `CHUA_DOC` or `DA_DOC`. |
| `locale` | string | No | Language code for dynamic messages: `vi` (default) or `en`. |

A `DUOC_THICH` item also carries `canRespond`: `true` while that like still waits for the student to like back or skip, so the client can offer both answers in the notification. It is `false` once the student answered, matched, blocked or was blocked, or the sender's profile is no longer published. Other types omit it.

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "items": [
      {
        "id": "receipt-uuid",
        "notificationId": "notification-uuid",
        "type": "GHEP_DOI",
        "status": "CHUA_DOC",
        "createdAt": "2026-11-07T00:00:00.000Z",
        "readAt": null,
        "references": {
          "matchId": "match-uuid"
        },
        "actorProfile": {
          "fullName": "Nguyen Van B"
        },
        "title": "Tương hợp mới!",
        "body": "Bạn và Nguyen Van B đã tương hợp với nhau. Hãy bắt đầu trò chuyện!"
      }
    ],
    "nextCursor": "receipt-uuid",
    "unreadCount": 3
  }
}
```

### `GET /api/notifications/unread-count`

Get the total count of unread notifications for badge rendering.

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "unreadCount": 3
  }
}
```

### `PUT /api/notifications/:id/read` or `PATCH /api/notifications/:id/read`

Mark a single notification receipt as read.

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "id": "receipt-uuid",
    "notificationId": "notification-uuid",
    "type": "GHEP_DOI",
    "status": "DA_DOC",
    "createdAt": "2026-11-07T00:00:00.000Z",
    "readAt": "2026-11-07T01:00:00.000Z",
    "references": {
      "matchId": "match-uuid"
    },
    "title": "Tương hợp mới!",
    "body": "Bạn có một tương hợp mới. Hãy bắt đầu trò chuyện!"
  }
}
```

Returns `404` if the notification does not exist or does not belong to the authenticated user.

### `PUT /api/notifications/read-all` or `PATCH /api/notifications/read-all`

Mark all unread notifications in the caller's inbox as read.

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "updatedCount": 5
  }
}
```

### `DELETE /api/notifications/:id`

Delete/dismiss a notification from the caller's personal inbox. The shared event row remains preserved for any mutual recipients.

**Response `200`:**
```json
{
  "status": "success",
  "message": "Notification deleted successfully."
}
```

Returns `404` if the notification does not exist or does not belong to the authenticated user.

---

## User Endpoints

### `GET /api/users/me`
### `GET /api/users/verification`

Both routes require an eligible pilot account and return the same `200` payload.

```json
{
  "status": "success",
  "data": {
    "id": "uuid",
    "role": "USER",
    "emailVerified": true
  }
}
```

`id` is the caller's student/account UUID, `role` is the database-assigned role
(`USER`, `MODERATOR` or `ADMIN`), and `emailVerified` reports the Supabase Auth
email confirmation required for access. `GET /api/account/status` also returns
`verified`, true once the confirmed email is a `.edu.vn` student address.

`GET /api/users/pilot/operations` requires a moderator or admin and returns aggregate counts for pending and retrying match jobs and reports overdue for an initial response.

`PUT /api/users/:userId/role` assigns a moderator or admin role and requires an admin.

`POST /api/users/:userId/restore-account` requires an admin. Send a JSON object with `reason`. A successful request restores a temporarily suspended account and records the reason in the private audit table. A request for a target that is not temporarily suspended returns `409`.

## Report Endpoints

All report endpoints require a valid Supabase access token. Creating a report is available to any authenticated user; queue, detail, and review endpoints require `MODERATOR` or `ADMIN`.

### `POST /api/reports`

Creates a report about another student. Supply `reportedStudentId` and `reasonCategory`. The note, context and up to five HTTPS evidence URLs are optional.

| Context type | Accepted `context.id` |
|--------------|-----------------------|
| `PROFILE` (default) | Omit the ID or use `reportedStudentId`. Both forms are stored as `{"type":"PROFILE"}`. |
| `IMAGE` | UUID of the reported student's current published, visible avatar |
| `MESSAGE` | UUID of a message from the reported student in a conversation with the reporter |
| `CONVERSATION` | UUID of a conversation between the reporter and the reported student |

Unknown types, extra context fields, mismatched profile IDs and missing content IDs return `422`. Missing or unrelated content returns `404`. An active report (`CHO_DUYET` or `DANG_XU_LY`) from the same reporter about the same target and context blocks a duplicate with `409`, even when the reason, note or evidence URLs change. Different verified messages or images can be reported separately. The [submission limit](#api-rate-limits) applies across all targets and contexts.

**Request:**
```json
{
  "reportedStudentId": "uuid",
  "reasonCategory": "NOI_DUNG_KHONG_PHU_HOP",
  "reasonNote": "The reported content violates the community rules.",
  "context": {
    "type": "MESSAGE",
    "id": "uuid"
  },
  "evidenceUrls": [
    "https://storage.example.com/evidence/screenshot.png"
  ]
}
```

**Response `201`:**
```json
{
  "status": "success",
  "data": {
    "id": "uuid",
    "reporterId": "uuid",
    "reportedStudentId": "uuid",
    "reasonCategory": "NOI_DUNG_KHONG_PHU_HOP",
    "reasonNote": "The reported content violates the community rules.",
    "context": {
      "type": "MESSAGE",
      "id": "uuid"
    },
    "status": "CHO_DUYET",
    "createdAt": "2026-11-15T10:00:00.000Z",
    "updatedAt": "2026-11-15T10:00:00.000Z",
    "evidenceUrls": ["https://storage.example.com/evidence/screenshot.png"],
    "history": []
  }
}
```

### `GET /api/reports`

Requires the `MODERATOR` or `ADMIN` role. Lists report tickets with cursor pagination.

**Query parameters:** `scope` (`mine` or `unassigned`), `status` (optional), `limit` (1–100, default `20`), `cursor` (optional UUID).

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "items": [],
    "nextCursor": null
  }
}
```

### `GET /api/reports/:reportId`

Requires the `MODERATOR` or `ADMIN` role and assignment to this report. Returns the report ticket, immutable server evidence snapshot and append-only processing history; unassigned queue items are redacted.

### `PATCH /api/reports/:reportId/status`

Assigned moderator/admin only. Supply the previous `updatedAt` ISO string as `version`. Resolve with `status: "DA_XU_LY"`, nonempty `decision`, and action `WARN`, `HIDE_CONTENT`, `SUSPEND`, `BAN` or `CLOSE`. `SUSPEND` needs a future `endsAt`. Decision, sanction, audit and subject notice commit atomically. `BAC_BO` rejects without an action; stale or concurrent decisions return409.

For an image report, `HIDE_CONTENT` removes the reported asset from public projections and prevents issuing new viewer URLs for it. The profile and any separately approved replacement image remain eligible for publication. Previously issued signed URLs expire after 60 seconds. The assigned reviewer can still inspect the stored evidence.

## Enum Reference

| Enum | Values |
|------|--------|
| `AccountStatus` | `HOAT_DONG`, `TAM_KHOA`, `KHOA_VINH_VIEN` |
| `ProfileVisibility` | `CON_HOAT_DONG`, `BI_AN`, `BI_KHOA`, `NGUNG_SU_DUNG` |
| `InteractionKind` | `THICH`, `BO_QUA` |
| `MatchStatus` | `DA_GHEP_DOI`, `DANG_HOAT_DONG`, `DA_HUY` |
| `ConversationStatus` | `HOAT_DONG`, `KHONG_HOAT_DONG` |
| `MessageStatus` | `DA_GUI`, `DA_XOA` |
| `NotificationType` | `GHEP_DOI`, `HUY_GHEP_DOI`, `TIN_NHAN_MOI`, `XAC_THUC_CHO_DUYET`, `XAC_THUC_DUYET`, `XAC_THUC_TU_CHOI`, `BAO_CAO_TIEP_NHAN`, `BAO_CAO_CAP_NHAT`, `DUOC_THICH` |
| `NotificationStatus` | `CHUA_DOC`, `DA_DOC` |
| `UserRole` | `USER`, `MODERATOR`, `ADMIN` |
| `ReportReasonCategory` | `QUAY_ROI`, `NOI_DUNG_KHONG_PHU_HOP`, `LUA_DAO`, `GIAO_MAO`, `SPAM`, `KHAC` |
| `ReportStatus` | `CHO_DUYET`, `DANG_XU_LY`, `DA_XU_LY`, `BAC_BO` |

`XAC_THUC_CHO_DUYET`, `XAC_THUC_DUYET` and `XAC_THUC_TU_CHOI` are read-only
types for historical notification records. Email verification creates no card
verification notifications.

## Account, moderation and administration additions (December 2026)

All responses use `{status:"success",data:...}`. Role checks use the database, including during privileged mutations; JWT role claims alone never authorize a request.

| Endpoint | Behavior |
| --- | --- |
| `GET /api/account/community-rules` | Public. Returns only `communityRules` for the signup and account screens. |
| `GET /api/account/status` | Authenticated identity. Includes role, verification, lifecycle state, `restrictionReason` and `restrictionEndsAt` when recorded. |
| `GET /api/account/requests` | Latest private request and response of each kind for the caller. |
| `POST /api/account/requests` | Verified identity. Send `{kind:"APPEAL",message}` while suspended or banned, or `{kind:"DELETION",confirm:true}` to request deletion. Only one open request per kind is allowed. |
| `GET /api/account/requests/queue?offset=0` | ADMIN. Up to 20 open requests excluding the caller's own. |
| `POST /api/account/requests/:id/respond` | ADMIN. Send `{response}` to close the request with an audited reply. This neither deletes the account nor revokes sanctions. |
| `POST /api/account/deactivate` | Hide from eligibility and disconnect sockets; preserve history |
| `POST /api/account/reactivate` | Empty body; password reauthentication within five minutes verified against JWT AMR and Auth; sanctions cannot be bypassed |
| `GET /api/interactions/blocks` | `{items:[{id,fullName,blockedAt}],nextCursor}`; own blocks only |
| `DELETE /api/chat/:id` / `POST /api/chat/:id/restore` | Hide/restore for caller only; history remains readable |
| `GET /api/chat/hidden` | Same `{conversations,nextCursor}` shape; cursor invalidated on hide/restore |
| `POST /api/media/finalize` | `{assetId}`; validate uploaded image ownership, signature and size before use |
| `GET /api/media/:id` | Authorized signed read URL, 60 seconds; owner/public approved/assigned reviewer rules |
| `GET /api/moderation/profiles?scope=unassigned|mine&status=PENDING` | Unassigned queue redacts bio/avatar; metadata only |
| `POST /api/moderation/profiles/:id/claim` | Atomic reviewer claim; no self-review |
| `GET /api/moderation/profiles/:id` | Full submitted content only for assigned reviewer |
| `POST /api/moderation/profiles/:id/review` | `{version,decision:"APPROVED"|"REJECTED",reason}`; stale version returns409 |
| `POST /api/reports/:id/claim` | Claim before full report/evidence access |
| `PATCH /api/reports/:id/status` | `version` is exact previous `updatedAt` ISO value; resolved report needs action WARN/HIDE_CONTENT/SUSPEND/BAN/CLOSE; SUSPEND needs future `endsAt` |
| `GET /api/admin/accounts` | Admin-only account list. Emails are masked (`a***@gm.uit.edu.vn`) and no names are returned. Only `limit` and `offset` are accepted; an `email` in the URL returns 422. Role changes via `PUT /:id/role {role,reason}` |
| `POST /api/admin/accounts/lookup` | Admin-only lookup of one account by `{email}` (whole address, shown in full in the result) or `{id}` (account ID, for example from a report; the email stays masked). Returns the list shape, empty when nothing matches. Every lookup writes an `ACCOUNT_LOOKUP` audit row with the admin, the time, the account ID found (null when none) and `by: email\|id`, never the address |
| `POST /api/admin/accounts/:id/restore` | Revoke active sanctions with audit; self-deactivation remains separate |
| `POST /api/admin/accounts/:id/restore-profile` | Restore the profile only. Individual photos keep their own moderation state. |
| `POST /api/admin/accounts/:id/restore-image` | Send `{assetId,reason}` for one finalized hidden photo of this account. The action is audited. Admins cannot restore their own content. |
| `GET/POST/PATCH /api/admin/interests` | Catalog CRUD/activation; groups via `/interest-groups` |
| `GET/PUT /api/admin/settings` | Versioned community rules and AI moderation settings |
| `GET/POST /api/admin/semesters` | Semester dates. The end date must follow the start. |
| `POST /api/admin/reports/:id/assign` / `POST /api/admin/profiles/:id/assign` | Explicit reviewer assignment `{reviewerId,reason}` |
| `GET /api/admin/analytics` / `GET /api/admin/analytics/export` | Ten reports; CSV safe against formula injection |

Duplicate names return HTTP 409 with `INTEREST_NAME_TAKEN`, `INTEREST_GROUP_NAME_TAKEN` or `SEMESTER_NAME_TAKEN` so clients can localize the error.

Discovery criteria also accept `preferredCohort` and `interestIds` (max20 unique UUIDs). Chat detail includes the caller's `lastReadMessageId` and the peer's `otherLastReadAt` and `otherLastReadMessageId`. Both peer fields are null when communication is inactive. All public names come from the public projection, never the legal name. New messages or reconnection reveal hidden conversations. Read receipts, sends and recalls cannot notify an inactive/blocked relationship.

Analytics filters: `from`, `to` (inclusive calendar dates in Asia/Ho_Chi_Minh), `faculty`, `cohort`, `accountStatus`, `semesterId`. Response includes `coverageStart`, `asOf`, definitions, summary and ten report groups. Reports are aggregates only: activity events store no pair of student IDs, so no report can show who liked, matched or talked with whom. Pair metrics (first matches, reconnections, conversations) count each pair once. Immutable events preserve likes/matches after unmatch; rematches are distinct. Historical metrics before `coverageStart` are unavailable. Profile/interest reports describe current state of accounts registered in the selected period.
