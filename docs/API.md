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
10. [Enum Reference](#enum-reference)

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

Upsert the authenticated user's search preferences.

**Request Body:**

| Field | Type | Constraints |
|-------|------|-------------|
| `minAge` | `number` | ≥ 16, ≤ `maxAge` |
| `maxAge` | `number` | ≤ 100 |
| `preferredGender` | `string \| null` | Free text or null |
| `preferredFaculty` | `string \| null` | Free text or null |
| `maxDistanceKm` | `number` | ≥ 1, ≤ 500 |
| `verifiedOnly` | `boolean` | — |

```json
{
  "minAge": 18,
  "maxAge": 25,
  "preferredGender": "Nữ",
  "preferredFaculty": null,
  "maxDistanceKm": 10,
  "verifiedOnly": false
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

### `GET /api/discovery/criteria`

Get the authenticated user's discovery search criteria. If no criteria have
been saved yet, defaults are returned (`minAge: 18`, `maxAge: 100`,
`maxDistanceKm: null`, `verifiedOnly: true`).

### `PUT /api/discovery/criteria`

Update one or more discovery criteria. Omitted fields remain unchanged; nullable
filters (`preferredGender`, `preferredFaculty`, and `maxDistanceKm`) can be
cleared by sending `null`. The effective minimum age cannot exceed the maximum
age.

**Request Body:**
```json
{
  "minAge": 18,
  "maxAge": 25,
  "preferredGender": "Nữ",
  "preferredFaculty": null,
  "maxDistanceKm": 10,
  "verifiedOnly": false
}
```

Both endpoints return `{ "status": "success", "data": { ...criteria } }`.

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

**Response `200` (like):**
```json
{
  "status": "success",
  "data": {
    "action": "THICH"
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

Đợt 3 bổ sung ba giá trị `type` trong hộp thư demo cho tài khoản bị khóa, đổi quyền hoặc hồ sơ bị kiểm duyệt. Danh sách email, vai trò và cách chạy seed có trong [Tài khoản demo](SEED-ACCOUNTS.md).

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

Submit or resubmit a student card/CCCD image URL for moderator review. Only HTTPS URLs are accepted. Users with `DA_XAC_THUC` or an existing `CHO_DUYET` submission cannot submit again.

**Request:**
```json
{ "cardUrl": "https://storage.example.edu/student-card/uuid.jpg" }
```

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

Creates a report ticket for another user. A report contains the reporter, reported student, reason, optional context, and one to five HTTPS evidence URLs. Duplicate active reports with the same reporter, target, and context are rejected.

**Request:**
```json
{
  "reportedStudentId": "uuid",
  "reasonCategory": "NOI_DUNG_KHONG_PHU_HOP",
  "reasonNote": "The reported content violates the community rules.",
  "context": {
    "type": "MESSAGE",
    "id": "uuid",
    "metadata": {
      "conversationId": "uuid"
    }
  },
  "evidenceUrls": [
    "https://storage.example.com/evidence/screenshot.png"
  ]
}
```

`context.type` may be `PROFILE`, `MESSAGE`, `CONVERSATION`, `INTERACTION`, `MATCH`, or `OTHER`. `reasonNote` and context are optional; evidence URLs must use HTTPS.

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
      "id": "uuid",
      "metadata": { "conversationId": "uuid" }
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

Requires the `MODERATOR` role. Lists report tickets with cursor pagination.

**Query parameters:** `status` (optional), `limit` (1–100, default `20`), `cursor` (optional UUID).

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

Requires the `MODERATOR` role. Returns the report ticket, evidence URLs, and append-only processing history.

### `PATCH /api/reports/:reportId/status`

Requires the `MODERATOR` role. Updates the report status and, in the same transaction, writes a `report_histories` record and a `lich_su_xu_ly` record (`XU_LY_BAO_CAO`) containing the reviewer, previous/new status, timestamp, and optional decision/action/note.

**Request:**
```json
{
  "status": "DA_XU_LY",
  "decision": "Violation confirmed.",
  "action": "Account temporarily suspended.",
  "note": "Evidence was reviewed and action was applied."
}
```

Allowed statuses are `DANG_XU_LY`, `DA_XU_LY`, and `BAC_BO`. When status is `DA_XU_LY`, both `decision` and `action` are required. Reports transition transactionally with their history record.

---

## Enum Reference

| Enum | Values |
|------|--------|
| `AccountStatus` | `CHO_XAC_THUC`, `HOAT_DONG`, `TAM_KHOA`, `KHOA_VINH_VIEN`, `NGUNG_SU_DUNG` |
| `ProfileVisibility` | `CON_HOAT_DONG`, `BI_AN`, `BI_KHOA`, `NGUNG_SU_DUNG` |
| `VerificationStatus` | `CHUA_XAC_THUC`, `CHO_DUYET`, `DA_XAC_THUC`, `TU_CHOI` |
| `InteractionKind` | `THICH`, `BO_QUA` |
| `MatchStatus` | `DA_GHEP_DOI`, `DANG_HOAT_DONG`, `DA_HUY` |
| `ConversationStatus` | `HOAT_DONG`, `KHONG_HOAT_DONG` |
| `MessageStatus` | `DA_GUI`, `DA_XOA` |
| `NotificationType` | `GHEP_DOI`, `HUY_GHEP_DOI`, `TIN_NHAN_MOI`, `XAC_THUC_CHO_DUYET`, `XAC_THUC_DUYET`, `XAC_THUC_TU_CHOI`, `BAO_CAO_TIEP_NHAN`, `BAO_CAO_CAP_NHAT`, `TAI_KHOAN_BI_KHOA`, `QUYEN_DA_THAY_DOI`, `HO_SO_BI_KIEM_DUYET` |
| `NotificationStatus` | `CHUA_DOC`, `DA_DOC` |
| `UserRole` | `USER`, `MODERATOR`, `ADMIN` |
| `ReportReasonCategory` | `QUAY_ROI`, `NOI_DUNG_KHONG_PHU_HOP`, `LUA_DAO`, `GIAO_MAO`, `SPAM`, `KHAC` |
| `ReportStatus` | `CHO_DUYET`, `DANG_XU_LY`, `DA_XU_LY`, `BAC_BO` |
