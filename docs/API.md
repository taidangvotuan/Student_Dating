# API Reference — Student Dating Backend

> **Base URL:** `http://localhost:3000`  
> **Content-Type:** `application/json` for all request/response bodies.

---

## Table of Contents

1. [Authentication](#authentication)
2. [Error Format](#error-format)
3. [Utility Endpoints](#utility-endpoints)
4. [Profile Endpoints](#profile-endpoints)
5. [Media Endpoints](#media-endpoints)
6. [Chat Endpoints](#chat-endpoints)
7. [Notification Endpoints](#notification-endpoints)
8. [User Endpoints](#user-endpoints)
9. [Report Endpoints](#report-endpoints)
10. [Đợt 2 Endpoints](#đợt-2-endpoints): photos, location, privacy, public profile, unmatch, hide conversation, moderation, admin
11. [Enum Reference](#enum-reference)

---

## Authentication

The backend **never** handles signup or login. All user authentication is managed by **Supabase Auth** directly on the client.

### Frontend Signup Flow

Call `supabase.auth.signUp()` on the frontend with required metadata in the `data` field:

```js
const { data, error } = await supabase.auth.signUp({
  email: "24520001@gm.uit.edu.vn",   // domain must be in cau_hinh_he_thong.mien_email_cho_phep
  password: "securepassword",
  options: {
    data: {
      fullname: "Nguyen Van A",         // required, non-empty string
      birthday: "2006-01-15",           // required, YYYY-MM-DD, at least tuoi_toi_thieu years old
      gender: "Nam",                    // optional
      faculty: "Khoa học máy tính",    // optional
      cohort: "2024",                   // optional
      lop: "KHMT2024"                   // optional (alias: class_name)
    }
  }
});
```

> **Email rules:** The email domain must equal, or be a subdomain of, an entry in the `mien_email_cho_phep` system setting (default `uit.edu.vn`, so `gm.uit.edu.vn` is accepted). The first 8 characters of the email local-part become the student ID (e.g. `24520001@gm.uit.edu.vn` → student ID `24520001`).
>
> **Age rule (C8):** The birth date must make the student at least `tuoi_toi_thieu` years old (default `18`, never below 18). The same rule is enforced again by `PATCH /api/profile`.

A PostgreSQL BEFORE INSERT trigger validates the email domain, `fullname`, and `birthday` against `cau_hinh_he_thong`. If validation fails, the entire signup is rejected. On success, an AFTER INSERT trigger automatically creates rows in `students`, `profiles`, and `verifications`.

**Account lifecycle (M16, State-TaiKhoan):** a new account starts as `CHO_XAC_THUC`. It becomes `HOAT_DONG` when Supabase sets `auth.users.email_confirmed_at` (email OTP confirmed). Accounts created with an already-confirmed email (for example `auth.admin.createUser({ email_confirm: true })`) start as `HOAT_DONG`.

### Authenticating API Requests

Every protected endpoint requires a valid Supabase JWT in the `Authorization` header:

```
Authorization: Bearer <supabase_access_token>
```

Obtain the token from `supabase.auth.getSession()` or any `supabase.auth.signIn*()` call on the frontend.

After the JWT signature is verified, the backend reads the account status, role (`user_roles`) and student-card verification status from the database on every request, through a Redis cache of up to 30 seconds. The cache is cleared on role changes and verification reviews. The role inside the JWT is **not** trusted for authorization (m7). The Socket.IO handshake applies the same checks.

| Account status | Result |
|----------------|--------|
| `HOAT_DONG` | Request continues |
| `CHO_XAC_THUC` | `403 EMAIL_NOT_VERIFIED` |
| `TAM_KHOA`, `KHOA_VINH_VIEN` | `403 ACCOUNT_LOCKED` |
| `NGUNG_SU_DUNG` | `403 ACCOUNT_DEACTIVATED` |
| no `students` row | `403 ACCOUNT_NOT_FOUND` |

**Verified-student features (C2, Constraint-02):** liking, skipping and sending chat messages also require the student card to be `DA_XAC_THUC`; otherwise the API returns `403 VERIFICATION_REQUIRED`. A match is only created when **both** students are `HOAT_DONG` and `DA_XAC_THUC`.

---

## Error Format

All errors return a consistent JSON body:

```json
{
  "status": "error",
  "message": "Human-readable description"
}
```

| HTTP Status | Cause |
|-------------|-------|
| `400` | Bad request / business logic error |
| `401` | Missing, invalid, or expired JWT |
| `403` | Authenticated but not authorized |
| `404` | Resource not found |
| `422` | Zod validation failure (request body schema error) |
| `500` | Internal server error |

Domain errors raised by the services return `{ "status": "fail", "error": "<message>", "code": "<CODE>" }`. Clients should branch on `code`, not on `error`. Codes introduced in Đợt 1:

| Code | HTTP | Meaning |
|------|------|---------|
| `AUTH_TOKEN_MISSING`, `AUTH_TOKEN_INVALID`, `AUTH_REQUIRED` | 401 | Missing, invalid or expired token |
| `EMAIL_NOT_VERIFIED`, `ACCOUNT_LOCKED`, `ACCOUNT_DEACTIVATED`, `ACCOUNT_NOT_FOUND` | 403 | Account cannot use the API (see table above) |
| `FORBIDDEN_ROLE` | 403 | Role not allowed for this endpoint |
| `VERIFICATION_REQUIRED` | 403 | Student card is not `DA_XAC_THUC` |
| `IDENTITY_LOCKED` | 409 | Verified identity fields cannot be changed |
| `PROFILE_VISIBILITY_LOCKED` | 409 | Visibility is controlled by moderation (`BI_KHOA`, `NGUNG_SU_DUNG`) |
| `UNDERAGE` | 422 | Birth date below the configured minimum age |
| `PARTICIPANT_UNAVAILABLE` | 409 | A chat participant account is not active |
| `ROLE_UNCHANGED`, `LAST_ADMIN`, `SELF_DEMOTION`, `ACCOUNT_NOT_ACTIVE` | 409 | Role change rejected |
| `SELF_INTERACTION` | 422 | Liking, skipping or blocking yourself |
| `TARGET_NOT_FOUND` | 404 | Block target profile does not exist |

**Zod 422 errors** include a `details` array:

```json
{
  "status": "error",
  "message": "Validation failed",
  "details": [
    {
      "path": ["birthDate"],
      "message": "Invalid date format, expected YYYY-MM-DD"
    }
  ]
}
```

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

Retrieve the authenticated user's full profile including interests, preferences, and verification status.

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "profile": {
      "id": "uuid",
      "studentId": "24520001",
      "fullName": "Nguyen Van A",
      "birthDate": "2006-01-15",
      "gender": "Nam",
      "bio": "Hello!",
      "faculty": "Khoa học máy tính",
      "cohort": "2024",
      "connectionGoal": "Bạn bè",
      "visibility": "CON_HOAT_DONG",
      "createdAt": "2024-11-02T10:00:00.000Z",
      "updatedAt": "2024-11-02T10:00:00.000Z"
    },
    "student": {
      "studentId": "24520001",
      "email": "24520001@gm.uit.edu.vn",
      "accountStatus": "HOAT_DONG"
    },
    "verification": {
      "status": "CHUA_XAC_THUC",
      "updatedAt": "2024-11-02T10:00:00.000Z"
    },
    "interests": [
      { "id": "uuid", "name": "Gaming", "category": "Entertainment" }
    ],
    "preferences": {
      "minAge": 18,
      "maxAge": 25,
      "preferredGender": "Nữ",
      "preferredFaculty": null,
      "maxDistanceKm": 10,
      "verifiedOnly": false
    }
  }
}
```

---

### `PATCH /api/profile`

Update the authenticated user's own profile. All fields are optional.

**Request Body:**
```json
{
  "fullName": "Nguyen Van A",
  "birthDate": "2006-01-15",
  "gender": "Nam",
  "bio": "Hello world",
  "faculty": "Khoa học máy tính",
  "cohort": "2024",
  "lop": "KHMT2024",
  "soDienThoai": "0912345678",
  "connectionGoal": "Bạn bè",
  "visibility": "CON_HOAT_DONG"
}
```

`soDienThoai` must be a Vietnamese mobile number (`0` or `+84` followed by `3/5/7/8/9` and 8 digits). Send `null` to clear it. The phone number and class name are not readable through the Supabase Data API.

**Identity lock (C5):** once the student card is `DA_XAC_THUC`, changing `fullName`, `birthDate`, `gender`, `faculty`, `cohort` or `lop` returns `409 IDENTITY_LOCKED`. Re-sending the stored value is allowed, so a client may submit the whole form.

**Minimum age (C8):** a changed `birthDate` below `tuoi_toi_thieu` returns `422 UNDERAGE`.

**`visibility` values users may set:**

| Value | Meaning |
|-------|---------|
| `CON_HOAT_DONG` | Visible / active in discovery |
| `BI_AN` | Hidden from discovery |

> `BI_KHOA` and `NGUNG_SU_DUNG` are backend/admin-only and will be rejected if submitted by a user. A profile that is currently `BI_KHOA` or `NGUNG_SU_DUNG` cannot change its own visibility: the request returns `409 PROFILE_VISIBILITY_LOCKED` (State-HoSoHenHo).
>
> Since C9, clients cannot write `profiles`, `profile_interests` or `search_preferences` through the Supabase Data API. All writes go through this API.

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

Alias of `PUT /api/discovery/criteria` (M13, SEQ-18). Both routes use the same schema and the same service, so they cannot drift apart. See below.

---

### `GET /api/discovery/criteria`

Get the authenticated user's discovery search criteria. If no criteria have
been saved yet, defaults are returned (`minAge: 18`, `maxAge: 100`,
`maxDistanceKm: null`, `verifiedOnly: true`, `interestIds: []`).

### `PUT /api/discovery/criteria`

Update one or more discovery criteria (M13, SEQ-18). Omitted fields remain unchanged. Nullable filters can be cleared by sending `null`. `interestIds` replaces the whole list (`[]` clears it). The effective minimum age cannot exceed the maximum age. Unknown fields are rejected.

| Field | Type | Effect in the feed |
|-------|------|--------------------|
| `minAge`, `maxAge` | `number` 18–100 | Hard filter |
| `preferredGender` | `string \| null` | Hard filter when set |
| `preferredFaculty` | `string \| null` | Hard filter when set |
| `preferredCohort` | `string \| null` | Hard filter when set (khóa học) |
| `preferredLop` | `string \| null` | Hard filter when set (lớp) |
| `interestIds` | `uuid[]` (≤ 10, active) | Candidate must share at least one interest |
| `maxDistanceKm` | `number \| null` 1–1000 | Hard filter, **ignored** while the viewer has no location (M14) |
| `verifiedOnly` | `boolean` | Only `DA_XAC_THUC` candidates |

**Request Body:**
```json
{
  "minAge": 18,
  "maxAge": 25,
  "preferredGender": "Nữ",
  "preferredCohort": "K19",
  "interestIds": ["uuid"],
  "maxDistanceKm": 10,
  "verifiedOnly": true
}
```

Both endpoints return `{ "status": "success", "data": { ...criteria } }`. Inactive or unknown interests return `422 INTEREST_INVALID`.

### `GET /api/discovery`

Ranked feed (query `limit` 1–50, `offset`). Ranking weights come from the `trong_so_xep_hang` setting (M11). Each item only contains the fields the owner allows in `cauHinhHienThi` (M15). Hidden fields are **omitted** from the JSON, not returned as `null`. `avatarUrl` is a 1-hour signed URL of the owner's best **approved** photo (M5), or `null`.

```json
{
  "studentId": "uuid",
  "fullName": "Trần Thị B",
  "avatarUrl": "https://...signed...",
  "gender": "Nữ",
  "faculty": "Hệ thống Thông tin",
  "interests": ["Chạy bộ"],
  "distanceKm": 1.1
}
```

---

### `POST /api/interactions/:targetId/like`
### `POST /api/interactions/:targetId/skip`
### `POST /api/interactions/:targetId/block`

Like, skip, or block a profile. The authenticated user's ID is used as the
actor. These endpoints do not require a request body.

- **Like / skip** require a verified student (`403 VERIFICATION_REQUIRED`).
  `targetId` must identify another profile that is `CON_HOAT_DONG` with a
  `HOAT_DONG` account (`404 TARGET_UNAVAILABLE` otherwise). A successful like
  emits an internal event for asynchronous matching. The response confirms the
  like was saved and does not report whether a match was created. A match
  requires both students to be `HOAT_DONG` and `DA_XAC_THUC`.
- **Block** (C7, SEQ-24) only requires that the target profile exists. It works
  even when the target is `BI_AN`, `BI_KHOA`, or belongs to a locked account.
  Creating the block, removing interactions in both directions, cancelling the
  match and setting its conversation to `KHONG_HOAT_DONG` run in **one**
  transaction. `matching.match.cancelled` is published only after the commit.
  Blocking again is safe and returns `alreadyBlocked: true`.

A blocked pair cannot like or skip each other (`409 BLOCKED_PAIR`). Acting on
your own profile returns `422 SELF_INTERACTION`.

**Response `200` (like):** since M9 the like, the reciprocal-like check and the match/conversation creation run in one transaction (with a per-pair advisory lock), so the result is returned immediately. `matching.match.created` and the `GHEP_DOI` notification are only emitted when this like created or reactivated the match. Like/skip are rate limited (200 per hour, `429 RATE_LIMITED`).
```json
{
  "status": "success",
  "data": {
    "action": "THICH",
    "matched": true,
    "matchId": "uuid",
    "conversationId": "uuid"
  }
}
```

**Response `200` (block):**
```json
{
  "status": "success",
  "data": {
    "action": "CHAN",
    "alreadyBlocked": false,
    "matched": false,
    "matchId": null
  }
}
```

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

All `/api/media` endpoints require `Authorization: Bearer <token>`. Files are limited to 5 MB and `image/jpeg`, `image/png`, or `image/webp`. The endpoint is rate limited (30 per hour, `429 RATE_LIMITED`).

### `POST /api/media/upload-url`

Request a one-time signed upload URL. The server picks the bucket and a unique object path under the authenticated user's ID from `purpose` (M17); clients cannot choose the bucket or path.

| `purpose` | Bucket | Path | Then call |
|-----------|--------|------|-----------|
| `ANH_HO_SO` (default) | `media-content` | `<user-id>/<id>.<ext>` | `POST /api/profile/photos` |
| `THE_SINH_VIEN` | `private-documents` | `<user-id>/the-sinh-vien/<id>.<ext>` | `POST /api/users/verification` |
| `BANG_CHUNG` | `private-documents` | `<user-id>/bang-chung/<id>.<ext>` | `POST /api/reports` |

`private-documents` is private: student cards and evidence are only shown to moderators as 5-minute signed URLs.

**Request:**
```json
{ "contentType": "image/webp", "purpose": "ANH_HO_SO" }
```

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "bucket": "media-content",
    "purpose": "ANH_HO_SO",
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
- A conversation deactivated after a block remains available to its participants
  for reading history, but no new messages can be sent. This matches the
  existing soft-deactivation model; blocked participants cannot interact again.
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
non-deleted messages from the other participant newer than the caller's
`lastReadAt`.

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
caller's read timestamp, latest message preview, and unread count. Deactivated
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
authenticated JWT. The body must contain non-whitespace text of at most 5,000
characters, matching the database constraint.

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

Returns `403 VERIFICATION_REQUIRED` when the sender's student card is not
`DA_XAC_THUC`, `404` when the conversation does not exist or the caller is not
a participant, `409 CONVERSATION_INACTIVE` when the conversation is
deactivated, `409 PARTICIPANT_UNAVAILABLE` when either participant's account is
no longer `HOAT_DONG` (C1, Constraint-05), and `422` for an empty or overlong
message body.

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
a participant, and `403` if the caller is not the message author. Repeating a
delete for an already deleted message returns its existing tombstone.

### `PUT /api/chat/:conversationId/read`

Mark all messages received before the request as read for the authenticated
participant. The server upserts the caller's `ConversationRead` record and sets
`lastReadAt` using server time. This endpoint does not accept a student ID or
timestamp from the client.

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "conversationId": "conversation-uuid",
    "studentId": "authenticated-student-uuid",
    "lastReadAt": "2026-11-05T08:35:00.000Z"
  }
}
```

Returns `404` when the conversation does not exist or the caller is not a
participant. Calling it repeatedly is safe.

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

All notification endpoints require authentication via Supabase JWT. Text is dynamically formatted on read using the requested locale (`vi` or `en`), guaranteeing zero static text in database storage.

### `GET /api/notifications`

Retrieve paginated notifications for the authenticated user ordered newest-first.

**Query Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `limit` | number | No | Number of notifications to return (1-50, default `20`). |
| `cursor` | UUID | No | Cursor for pagination (ID of last received notification). |
| `status` | string | No | Filter by read status: `CHUA_DOC` or `DA_DOC`. |
| `locale` | string | No | Language code for dynamic messages: `vi` (default) or `en`. |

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

These endpoints require a valid Supabase access token. Each endpoint lists its required role.

### `GET /api/users/verification`

Returns the authenticated user's student verification record.

### `POST /api/users/verification`

Submit or resubmit a student card image for moderator review (M17, SEQ-13). First upload the image with `POST /api/media/upload-url` (`purpose: "THE_SINH_VIEN"`), then send its `path`. The path must be `<your-id>/the-sinh-vien/<file>` and the file must exist (`422 FILE_PATH_NOT_OWNED`, `422 FILE_NOT_FOUND`). External URLs are no longer accepted. Users with `DA_XAC_THUC` or an existing `CHO_DUYET` submission cannot submit again.

**Request:**
```json
{ "cardPath": "<your-id>/the-sinh-vien/<file>.jpg" }
```

Responses contain `cardPath` and `cardUrl`, a 5-minute signed URL. Records created before Đợt 2 that still hold an external HTTPS URL return it unchanged.

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "studentId": "uuid",
    "studentNumber": "24520001",
    "universityName": "UIT",
    "cardUrl": "https://storage.example.edu/student-card/uuid.jpg",
    "status": "CHO_DUYET",
    "reviewerId": null,
    "rejectionReason": null,
    "submittedAt": "2026-11-15T10:00:00.000Z",
    "reviewedAt": null
  }
}
```

### `GET /api/users/verification/pending`

Requires the `MODERATOR` role (C6, Constraint-08: `ADMIN` cannot view student cards). Lists all student verification submissions waiting for review.

### `GET /api/users/:userId/verification`

Requires the `MODERATOR` role. Returns the verification record for a specific user.

### `PUT /api/users/:userId/role`

Requires the `ADMIN` role. Changes a user's role to `USER`, `MODERATOR` or `ADMIN` (C4, SEQ-28). `userId` must be a UUID and `reason` is mandatory. The role change and a `lich_su_xu_ly` record (actor, target, old/new role, reason, time) are written in the same transaction, and the user's cached access is cleared so the new role applies on their next request.

**Request:**
```json
{ "role": "USER", "reason": "Kết thúc nhiệm kỳ kiểm duyệt viên." }
```

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "userId": "uuid",
    "role": "MODERATOR",
    "updatedAt": "2026-11-05T00:00:00.000Z"
  }
}
```

| Status | Code | Cause |
|--------|------|-------|
| `404` | `USER_NOT_FOUND` | The user does not exist |
| `409` | `ROLE_UNCHANGED` | The user already has this role |
| `409` | `LAST_ADMIN` | Demoting the last remaining `ADMIN` (checked under a row lock, so concurrent demotions cannot remove every admin) |
| `409` | `SELF_DEMOTION` | An admin tried to lower their own role |
| `409` | `ACCOUNT_NOT_ACTIVE` | Granting `MODERATOR`/`ADMIN` to an account that is not `HOAT_DONG` (demotion is always allowed) |
| `422` | — | Invalid UUID, role, or blank reason |

The Custom Access Token Hook still copies the role into the JWT for UI purposes, but the backend authorizes from the database.

### `PUT /api/users/:userId/verification/approve`

Requires the `MODERATOR` role. Approves a pending verification and records `DUYET_XAC_THUC` in `lich_su_xu_ly` in the same transaction.

No request body is required.

### `PUT /api/users/:userId/verification/reject`

Requires the `MODERATOR` role. Rejects a pending verification and records `TU_CHOI_XAC_THUC` (with the reason) in `lich_su_xu_ly` in the same transaction.

**Request:**
```json
{ "rejectionReason": "Document is unclear." }
```

Rejection reason is required and cannot be blank. Both responses include the new status, reviewer ID, review time, and rejection reason. The reason is also returned to the user in `GET /api/profile`. Returns `404` if no verification exists, `409` if it is not pending, or `422` for an invalid UUID or rejection reason.

---

## Report Endpoints

All report endpoints require a valid Supabase access token. Creating a report is available to any authenticated user. Queue, detail and review endpoints require the `MODERATOR` role (C6, Constraint-08: `ADMIN` only receives aggregated statistics). Deleting a student no longer cascades to their reports or report history (`ON DELETE RESTRICT`, M18).

### `POST /api/reports`

Creates a report ticket for another user (SEQ-25). Rate limited to 10 per hour (`429 RATE_LIMITED`). Duplicate active reports with the same reporter, target and context are rejected (`409 REPORT_DUPLICATE`).

- **Context (M6):** `context.type` is `PROFILE`, `PHOTO`, `MESSAGE`, `CONVERSATION`, `INTERACTION`, `MATCH` or `OTHER`. `PHOTO`, `MESSAGE`, `CONVERSATION` and `MATCH` require `context.id`. The server checks that the item belongs to the reported student and that the reporter can see it. For example, a message must have been sent **by** the reported student in a conversation **with** the reporter. Otherwise it returns `422 REPORT_CONTEXT_INVALID`. The content is captured (`snapshot`) at report time, so moderators can still see it after the sender deletes it.
- **Evidence (M17, m9):** `evidencePaths` holds 0–5 files uploaded with `purpose: "BANG_CHUNG"` (`<your-id>/bang-chung/<file>`). Evidence is optional when a `context` is given, but at least one of the two is required.

**Request:**
```json
{
  "reportedStudentId": "uuid",
  "reasonCategory": "QUAY_ROI",
  "reasonNote": "Nhắn tin quấy rối nhiều lần.",
  "context": { "type": "MESSAGE", "id": "message-uuid" },
  "evidencePaths": ["<your-id>/bang-chung/<file>.png"]
}
```

**Response `201`:** a report summary (`id`, `status: "CHO_DUYET"`, `assigneeId`, `evidenceCount`, `history`, `sanctions`). Evidence URLs and the snapshot are only shown to moderators.

### `GET /api/reports`

Requires the `MODERATOR` role. Query: `status` (optional, default = active), `assigned` = `all` (default) \| `me` \| `unassigned` (M7), `limit` (1–100), `cursor`.

### `GET /api/reports/:reportId`

Requires the `MODERATOR` role. Returns the summary plus:
- `evidences`: `[{ position, url }]`, with 5-minute signed URLs (M17);
- `snapshot`: the content captured at report time (M6). For photos it includes a signed `url`.

### `POST /api/reports/:reportId/claim`

Requires the `MODERATOR` role (M7, SEQ-26 step 2). Assigns an unassigned active report to the caller and moves it to `DANG_XU_LY`. Writes `report_histories` and `lich_su_xu_ly` (`NHAN_XU_LY_BAO_CAO`). Claiming a report you already own is a no-op. Returns `409 REPORT_ASSIGNED_TO_OTHER` if another moderator owns it, `409 REPORT_CLOSED` for terminal reports.

### `PATCH /api/reports/:reportId/status`

Requires the `MODERATOR` role (C3, M6, M8, SEQ-26). An assigned report can only be processed by its assignee (`409 REPORT_ASSIGNED_TO_OTHER`). Sending `DANG_XU_LY` is equivalent to claiming the report.

| `status` | Required fields | Effect |
|----------|-----------------|--------|
| `DANG_XU_LY` | — | Claims the report |
| `DA_XU_LY` | `decision`, `sanction` | Applies the sanction **in the same transaction** as the report update |
| `BAC_BO` | `note` (the reason) | Dismisses the report; `sanction` is not allowed |

`sanction`:

| `bienPhap` | Extra fields | Effect on the reported student |
|------------|--------------|--------------------------------|
| `CANH_CAO` | — | Warning recorded only |
| `AN_NOI_DUNG` | `noiDungBiAn: { type: "PROFILE" \| "PHOTO" \| "MESSAGE" \| "BIO", id }` | Profile → `BI_KHOA`; photo/bio → `BI_AN`; message → deleted (the snapshot keeps the original). The content must belong to the student (`CONTENT_NOT_OWNED` / `CONTENT_NOT_FOUND`) |
| `TAM_KHOA` | `khoaDen` (future, ≤ 365 days) | Account `TAM_KHOA` until `khoaDen`; all matches cancelled, conversations closed, sockets disconnected. A job unlocks it automatically |
| `KHOA_VINH_VIEN` | — | Account `KHOA_VINH_VIEN`; all matches cancelled, sockets disconnected |

```json
{
  "status": "DA_XU_LY",
  "decision": "Quấy rối có bằng chứng tin nhắn.",
  "sanction": { "bienPhap": "TAM_KHOA", "khoaDen": "2027-01-15T00:00:00.000Z" },
  "note": "Lần vi phạm thứ hai."
}
```

Every review writes `report_histories` (with `action` = `bienPhap`), `bien_phap_xu_ly` (for sanctions) and `lich_su_xu_ly` (`XU_LY_BAO_CAO` and `AP_DUNG_BIEN_PHAP`) in one transaction. After the commit, the sanctioned student receives an `XU_LY_VI_PHAM` notification (M8) and the reporter receives `BAO_CAO_CAP_NHAT`. Moderators and admins cannot be sanctioned (`409 TARGET_IS_STAFF`); demote them first.

---

## Đợt 2 Endpoints

### Profile photos (M5, M17, SEQ-16)

| Method & path | Description |
|---------------|-------------|
| `GET /api/profile/photos` | Own photos with `trangThaiDuyet`, `lyDoDuyet` and a 1-hour signed `url` |
| `POST /api/profile/photos` | `{ "path": "<your-id>/<file>", "laAnhDaiDien": false }`. The file must exist in `media-content`. New photos are `CHO_DUYET` until a moderator approves them. Max 6 photos (`409 PHOTO_LIMIT_REACHED`) |
| `PUT /api/profile/photos/:photoId/avatar` | Use a pending or approved photo as the profile picture (`409 PHOTO_NOT_ALLOWED` for rejected/hidden) |
| `DELETE /api/profile/photos/:photoId` | Deletes the photo and the stored file |

Only `DA_DUYET` photos are visible to other students.

### Bio moderation (M5, M4)

`PATCH /api/profile` with a new `bio` no longer changes the public bio immediately. The text goes to the moderation queue (`kiemDuyetGioiThieu`, status `CHO_DUYET`), and `profiles.bio` keeps the last approved text. `bio: ""` clears the bio without review. `bio` and `connectionGoal` are checked against the banned keywords/domains in `cau_hinh_he_thong` (`422 CONTENT_BLOCKED`). The same check applies to chat messages.

### `PUT /api/profile/location` · `DELETE /api/profile/location` (M14)

`{ "latitude": 10.8704, "longitude": 106.8033 }`. Coordinates are rounded to 2 decimals (~1 km) before being stored. `DELETE` removes the location. Without a location, the distance criterion is ignored in the feed.

### `PUT /api/profile/privacy` (M15, Constraint-06)

Partial update of the per-field visibility flags; the response is the full setting.

```json
{ "tuoi": false, "lop": true }
```

Fields: `tuoi`, `gioiTinh`, `khoa`, `khoaHoc`, `lop`, `gioiThieu`, `mucTieuKetNoi`, `soThich`, `khoangCach` (booleans). Defaults: all `true` except `lop`. The full name is always shown. Phone number and exact birth date are never shown to others. Since Đợt 2, clients cannot read `profiles` or `profile_interests` through the Supabase Data API.

### `GET /api/profile/:studentId` (M15)

Another student's public profile, filtered by their privacy settings. Includes approved `photos` (signed URLs), `avatarUrl`, `distanceKm` (if both shared a location and the owner allows it), and `matched`. Visible when the profile is `CON_HOAT_DONG` with a `HOAT_DONG` account, or when both students are still matched. Blocked pairs and invisible profiles get `404`.

### `GET /api/profile/interests`

Active interests with their group: `[{ "id", "name", "group": { "id", "ten" } | null }]`.

### `POST /api/matches/:matchId/unmatch` (M2, SEQ-23, State-KetNoi)

Only a participant can unmatch (`404 MATCH_NOT_FOUND` otherwise). In one transaction: match → `DA_HUY`, conversation → `KHONG_HOAT_DONG`, likes deleted in both directions (they must like each other again to re-match). After commit, both receive `matching.match.cancelled` (realtime) and a `HUY_GHEP_DOI` notification. A second call returns `409 MATCH_ALREADY_CANCELLED`. Rate limited (30 per hour).

**Response `200`:** `{ "matchId": "uuid", "status": "DA_HUY" }`

### `DELETE /api/chat/:conversationId` (M3, SEQ-22)

Deletes the conversation **for the caller only**: it disappears from their list, and earlier messages are no longer returned to them. The other participant is not affected. A new message in the conversation brings it back (with only the new messages). Rate limit for sending messages: 60 per minute.

**Response `200`:** `{ "conversationId": "uuid", "hidden": true }`

### Content moderation, MODERATOR only (M5, SEQ-27)

| Method & path | Description |
|---------------|-------------|
| `GET /api/moderation/content/photos?status=CHO_DUYET&limit&cursor` | Photo queue with signed URLs and the owner's name |
| `GET /api/moderation/content/bios?status=CHO_DUYET&limit&cursor` | Bio queue |
| `PATCH /api/moderation/content/photos/:photoId` | `{ "decision": "DUYET" \| "TU_CHOI" \| "AN", "reason"? }` |
| `PATCH /api/moderation/content/bios/:itemId` | Same body; `DUYET` publishes the text to `profiles.bio` |

`TU_CHOI` and `AN` require `reason`. Allowed transitions: `CHO_DUYET → DA_DUYET | TU_CHOI | BI_AN`, `DA_DUYET → BI_AN` (`409 INVALID_CONTENT_TRANSITION` otherwise). Each decision writes `lich_su_xu_ly` (`KIEM_DUYET_NOI_DUNG`) in the same transaction, and the student receives a `KIEM_DUYET_NOI_DUNG` notification.

### Administration, ADMIN only (M10, M11, SEQ-28, SEQ-29)

| Method & path | Description |
|---------------|-------------|
| `GET /api/admin/users` | Filters `q` (name/email/MSSV), `accountStatus`, `role`, `verificationStatus`, `faculty`, `cohort`, `lop`. Paging: `page`, `limit`. Returns admin fields only, no messages, card images, phone or birth date |
| `GET /api/admin/users/:userId` | Same fields plus open reports, reports filed, active matches, the last 20 sanctions and the last 20 `lich_su_xu_ly` entries |
| `PATCH /api/admin/users/:userId/status` | `{ "status": "HOAT_DONG" \| "TAM_KHOA" \| "KHOA_VINH_VIEN" \| "NGUNG_SU_DUNG", "khoaDen"?, "reason" }` |
| `GET /api/admin/audit-logs` | `lich_su_xu_ly` with filters `studentId`, `actorId`, `hanhDong`, `loaiDoiTuong`, `from`, `to`, cursor paging |
| `GET`/`POST /api/admin/interest-groups` | List or create `{ "ten", "moTa"? }` |
| `PATCH`/`DELETE /api/admin/interest-groups/:id` | Update `{ "ten"?, "moTa"?, "dangHoatDong"? }`; optional `?reason=` |
| `GET`/`POST /api/admin/interests` | List (with usage counts) or create `{ "name", "nhomSoThichId"? }` |
| `PATCH`/`DELETE /api/admin/interests/:id` | Update `{ "name"?, "nhomSoThichId"?, "isActive"? }`; optional `?reason=` |
| `GET /api/admin/config` | All system settings |
| `PUT /api/admin/config/:key` | `{ "value", "reason"? }` for `mien_email_cho_phep`, `tuoi_toi_thieu`, `tu_khoa_cam`, `ten_mien_cam`, `trong_so_xep_hang` |

**Account status changes** (State-TaiKhoan):
- Allowed transitions: `HOAT_DONG → TAM_KHOA | KHOA_VINH_VIEN | NGUNG_SU_DUNG`; `TAM_KHOA → HOAT_DONG | TAM_KHOA (extend) | KHOA_VINH_VIEN | NGUNG_SU_DUNG`; `KHOA_VINH_VIEN → HOAT_DONG | NGUNG_SU_DUNG`; `NGUNG_SU_DUNG → HOAT_DONG`; `CHO_XAC_THUC → NGUNG_SU_DUNG`. Any other transition returns `409 INVALID_STATUS_TRANSITION`.
- Locking cancels all matches and disconnects sockets.
- `NGUNG_SU_DUNG` hides the profile; reactivating it sets the profile back to `BI_AN`.
- Staff accounts must be demoted first (`409 TARGET_IS_STAFF`), and an admin cannot change their own status (`409 SELF_STATUS_CHANGE`).
- Every change is audited, and the student receives `TAI_KHOAN_CAP_NHAT`.
- Expired suspensions are unlocked by a job every minute (audit actor `NULL` = system).

**Catalog (M11):**
- Names are unique case-insensitively (`409 DUPLICATE_NAME`).
- `DELETE` of an item that is in use (chosen by students, used in search criteria, or a group with interests) only deactivates it (`outcome: "DA_TAT"`); unused items are deleted (`outcome: "DA_XOA"`).
- Every change writes `lich_su_xu_ly` (`CAP_NHAT_DANH_MUC`).

**Configuration (M11):**
- Values are validated per key (`422 CONFIG_VALUE_INVALID`; `tuoi_toi_thieu` cannot go below 18) and written with a `CAP_NHAT_CAU_HINH` audit entry.
- Each instance caches settings for 30 seconds, so a change can take up to 30 seconds to apply everywhere.

### Error codes added in Đợt 2

| Code | HTTP | Meaning |
|------|------|---------|
| `RATE_LIMITED` | 429 | Too many requests; see `Retry-After` |
| `CONTENT_BLOCKED` | 422 | Banned keyword or domain in bio, connection goal or message |
| `FILE_PATH_NOT_OWNED`, `FILE_NOT_FOUND` | 422 | Upload path outside your folder, or file missing |
| `PHOTO_LIMIT_REACHED`, `PHOTO_DUPLICATE`, `PHOTO_NOT_ALLOWED` | 409 | Photo rules |
| `MATCH_NOT_FOUND` / `MATCH_ALREADY_CANCELLED` | 404 / 409 | Unmatch |
| `REPORT_CONTEXT_INVALID` | 422 | Reported item does not belong to the reported student |
| `REPORT_ASSIGNED_TO_OTHER`, `REPORT_CLOSED`, `REPORT_ALREADY_PROCESSING` | 409 | Report workflow |
| `TARGET_IS_STAFF`, `ACCOUNT_ALREADY_BANNED`, `INVALID_STATUS_TRANSITION`, `SELF_STATUS_CHANGE` | 409 | Sanctions and status changes |
| `CONTENT_NOT_FOUND`, `CONTENT_NOT_OWNED` | 404 / 422 | Content to hide or moderate |
| `INVALID_CONTENT_TRANSITION` | 409 | Moderation decision not allowed in the current state |
| `DUPLICATE_NAME`, `CATALOG_NOT_FOUND`, `INTEREST_GROUP_NOT_FOUND` | 409 / 404 / 422 | Catalog |
| `CONFIG_VALUE_INVALID` | 422 | Invalid configuration value |

## Enum Reference

| Enum | Values |
|------|--------|
| `AccountStatus` | `CHO_XAC_THUC`, `HOAT_DONG`, `TAM_KHOA`, `KHOA_VINH_VIEN`, `NGUNG_SU_DUNG` |
| `BienPhapXuLy` | `CANH_CAO`, `AN_NOI_DUNG`, `TAM_KHOA`, `KHOA_VINH_VIEN` |
| `TrangThaiDuyet` | `CHO_DUYET`, `DA_DUYET`, `TU_CHOI`, `BI_AN` |
| `ProfileVisibility` | `CON_HOAT_DONG`, `BI_AN`, `BI_KHOA`, `NGUNG_SU_DUNG` |
| `VerificationStatus` | `CHUA_XAC_THUC`, `CHO_DUYET`, `DA_XAC_THUC`, `TU_CHOI` |
| `InteractionKind` | `THICH`, `BO_QUA` |
| `MatchStatus` | `DA_GHEP_DOI`, `DANG_HOAT_DONG`, `DA_HUY` |
| `ConversationStatus` | `HOAT_DONG`, `KHONG_HOAT_DONG` |
| `MessageStatus` | `DA_GUI`, `DA_XOA` |
| `NotificationType` | `GHEP_DOI`, `HUY_GHEP_DOI`, `TIN_NHAN_MOI`, `XAC_THUC_DUYET`, `XAC_THUC_TU_CHOI` |
| `NotificationStatus` | `CHUA_DOC`, `DA_DOC` |
| `UserRole` | `USER`, `MODERATOR`, `ADMIN` |
| `ReportReasonCategory` | `QUAY_ROI`, `NOI_DUNG_KHONG_PHU_HOP`, `LUA_DAO`, `GIAO_MAO`, `SPAM`, `KHAC` |
| `ReportStatus` | `CHO_DUYET`, `DANG_XU_LY`, `DA_XU_LY`, `BAC_BO` |
