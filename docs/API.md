# API Reference — Student Dating Backend

> **Base URL:** `http://localhost:3000`  
> **Content-Type:** `application/json` for all request/response bodies.

---

## Table of Contents

1. [Authentication](#authentication)
2. [Error Format](#error-format)
3. [Utility Endpoints](#utility-endpoints)
4. [Profile Endpoints](#profile-endpoints)
5. [Discovery Endpoints](#discovery-endpoints)
6. [Interaction Endpoints](#interaction-endpoints)
7. [Matching Endpoints](#matching-endpoints)
8. [Media Endpoints](#media-endpoints)
9. [Chat Endpoints](#chat-endpoints)
10. [Notification Endpoints](#notification-endpoints)
11. [User Endpoints](#user-endpoints)
12. [Report Endpoints](#report-endpoints)
13. [Enum Reference](#enum-reference)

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

> **Email rules:** The email domain must equal, or be a subdomain of, an entry in the `mien_email_cho_phep` system setting (default `uit.edu.vn`, so `gm.uit.edu.vn` is accepted). The first 8 characters of the email local-part are stored as the student number on the verification record (e.g. `24520001@gm.uit.edu.vn` → `studentNumber: "24520001"`); the API's `studentId` is the Supabase Auth UUID.
>
> **Age rule (C8):** The birth date must make the student at least `tuoi_toi_thieu` years old (default `18`, configurable no lower than 18). This is validated during signup and by the database trigger.

A PostgreSQL BEFORE INSERT trigger validates the email domain, `fullname`, and `birthday` against `cau_hinh_he_thong`. If validation fails, the entire signup is rejected. On success, an AFTER INSERT trigger automatically creates rows in `students`, `profiles`, and `verifications`.

**Account lifecycle (M16, State-TaiKhoan):** a new account starts as `CHO_XAC_THUC`. It becomes `HOAT_DONG` when Supabase sets `auth.users.email_confirmed_at` (email OTP confirmed). Accounts created with an already-confirmed email (for example `auth.admin.createUser({ email_confirm: true })`) start as `HOAT_DONG`.

### Authenticating API Requests

Every protected endpoint requires a valid Supabase JWT in the `Authorization` header:

```
Authorization: Bearer <supabase_access_token>
```

Obtain the token from `supabase.auth.getSession()` or any `supabase.auth.signIn*()` call on the frontend.

After the JWT signature is verified, the backend reads the account status, role (`user_roles`) and student-card verification status from the database through a Redis cache of up to 30 seconds. The cache is cleared on role changes and verification reviews. The role inside the JWT is **not** trusted for authorization (m7). The Socket.IO handshake validates the token and account status; endpoint-specific roles and student-card requirements apply to HTTP routes.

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

Error bodies depend on the failure type. Domain errors use:

```json
{
  "status": "fail",
  "error": "Human-readable description",
  "code": "DOMAIN_ERROR_CODE"
}
```

Unexpected errors use `status: "error"` and `error: "Internal Server Error"`;
request-validation errors use the `issues` shape below.

| HTTP Status | Cause |
|-------------|-------|
| `401` | Missing, invalid, or expired JWT |
| `403` | Authenticated but not authorized |
| `404` | Resource not found |
| `409` | Request conflicts with the current resource or business state |
| `422` | Invalid request parameters/body or domain validation failure |
| `500` | Internal server error |

Domain errors raised by the services return `{ "status": "fail", "error": "<message>", "code": "<CODE>" }`. Clients should branch on `code`, not on `error`. Common domain codes include:

| Code | HTTP | Meaning |
|------|------|---------|
| `AUTH_TOKEN_MISSING`, `AUTH_TOKEN_INVALID`, `AUTH_REQUIRED` | 401 | Missing, invalid or expired token |
| `EMAIL_NOT_VERIFIED`, `ACCOUNT_LOCKED`, `ACCOUNT_DEACTIVATED`, `ACCOUNT_NOT_FOUND` | 403 | Account cannot use the API (see table above) |
| `FORBIDDEN_ROLE` | 403 | Role not allowed for this endpoint |
| `VERIFICATION_REQUIRED` | 403 | Student card is not `DA_XAC_THUC` |
| `IDENTITY_LOCKED` | 409 | Verified identity fields cannot be changed |
| `PROFILE_VISIBILITY_LOCKED` | 409 | Visibility is controlled by moderation (`BI_KHOA`, `NGUNG_SU_DUNG`) |
| `PARTICIPANT_UNAVAILABLE` | 409 | A chat participant account is not active |
| `ROLE_UNCHANGED`, `LAST_ADMIN`, `SELF_DEMOTION`, `ACCOUNT_NOT_ACTIVE` | 409 | Role change rejected |
| `SELF_INTERACTION` | 422 | Liking, skipping or blocking yourself |
| `TARGET_NOT_FOUND` | 404 | Block target profile does not exist |
| `PROFILE_NOT_FOUND`, `VERIFICATION_NOT_FOUND` | 404 | The caller's profile or verification record does not exist |
| `TARGET_UNAVAILABLE` | 404 | Interaction target is hidden or its account is not active |
| `BLOCKED_PAIR`, `CONVERSATION_INACTIVE` | 409 | Interaction is blocked or conversation is inactive |
| `VERIFICATION_PENDING`, `ALREADY_VERIFIED` | 409 | Verification cannot be submitted in its current state |

**Zod validation errors** return `422` with `issues`; each issue's path is a
dot-separated string:

```json
{
  "status": "fail",
  "error": "Validation Error",
  "issues": [
    {
      "path": "soDienThoai",
      "message": "Invalid input"
    }
  ]
}
```

`AppError` responses use `status: "fail"` for 4xx and `"error"` for 5xx,
with `error` and an optional `code`. Unexpected errors return `500` with
`error: "Internal Server Error"` and the underlying error message in `message`.

---

## Utility Endpoints

### `GET /`

Welcome message. No authentication required.

**Response `200`:**
```json
{
  "name": "Student Dating API",
  "version": "1.0.0",
  "status": "online",
  "message": "Welcome to the Student Dating platform API"
}
```

---

### `GET /health`

Configuration health check; reports whether Supabase, Prisma and Redis are
configured. It does not test their live connectivity.

**Response `200`:**
```json
{
  "status": "ok",
  "timestamp": "2026-12-02T10:00:00.000Z",
  "uptime": 120,
  "services": {
    "supabaseConfigured": true,
    "prismaConfigured": true,
    "redisConfigured": true
  }
}
```

---

### `GET /api/supabase/status`

Live connectivity check against Supabase. No authentication required.

**Response `200`:**
```json
{
  "status": "connected",
  "url": "https://<project>.supabase.co",
  "message": "..."
}
```

**Response `503`:**
```json
{ "status": "failed", "error": "..." }
```

---

### `GET /api/prisma/status`

Live connectivity check against PostgreSQL via Prisma. No authentication required.

**Response `200`:**
```json
{ "status": "connected", "message": "..." }
```

**Response `503`:**
```json
{ "status": "failed", "error": "..." }
```

> These status endpoints are currently public and return service error details; do
> not expose them directly on an untrusted production network.

---

## Profile Endpoints

All `/api/profile` endpoints require `Authorization: Bearer <token>`.

---

### `GET /api/profile`

Retrieve the authenticated user's profile, visible selected interests, search
preferences and account/verification summary. The profile is returned directly
under `data` (not nested under `data.profile`).

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "studentId": "student-uuid",
    "fullName": "Nguyen Van A",
    "birthDate": "2006-01-15T00:00:00.000Z",
    "gender": "Nam",
    "bio": "Hello!",
    "faculty": "Khoa học máy tính",
    "cohort": "2024",
    "connectionGoal": "Bạn bè",
    "lop": "KHMT2024",
    "soDienThoai": null,
    "visibility": "CON_HOAT_DONG",
    "createdAt": "2026-11-02T10:00:00.000Z",
    "updatedAt": "2026-11-02T10:00:00.000Z",
    "profileInterests": [
      {
        "studentId": "student-uuid",
        "interestId": "interest-uuid",
        "isVisible": true,
        "createdAt": "2026-11-02T10:00:00.000Z",
        "interest": { "id": "interest-uuid", "name": "Gaming" }
      }
    ],
    "searchPreference": {
      "studentId": "student-uuid",
      "minAge": 18,
      "maxAge": 25,
      "preferredGender": "Nữ",
      "preferredFaculty": null,
      "maxDistanceKm": null,
      "verifiedOnly": true
    },
    "student": {
      "accountStatus": "HOAT_DONG",
      "verification": {
        "status": "DA_XAC_THUC",
        "universityName": "UIT"
      }
    }
  }
}
```

---

### `PATCH /api/profile`

Update the authenticated user's own profile. Fields are optional, but at least
one field must be provided.

**Request Body:**
```json
{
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

**Read-only identity fields:** `fullName` and `birthDate` remain available in profile responses but cannot be changed through this endpoint. If sent alongside supported fields, they are ignored. A request containing only unsupported/read-only fields fails validation because no editable fields remain.

**Identity lock (C5):** once the student card is `DA_XAC_THUC`, changing `gender`, `faculty`, `cohort` or `lop` returns `409 IDENTITY_LOCKED`. Re-sending a stored value is allowed.

**`visibility` values users may set:**

| Value | Meaning |
|-------|---------|
| `CON_HOAT_DONG` | Visible / active in discovery |
| `BI_AN` | Hidden from discovery |

> This endpoint accepts only `CON_HOAT_DONG` and `BI_AN`; other visibility values are rejected. A profile that is currently `BI_KHOA` or `NGUNG_SU_DUNG` cannot change its own visibility: the request returns `409 PROFILE_VISIBILITY_LOCKED` (State-HoSoHenHo).
>
> Since C9, clients cannot write `profiles`, `profile_interests` or `search_preferences` through the Supabase Data API. All writes go through this API.

**Response `200`:** Returns the updated Prisma profile projection and visible
interest relations plus `searchPreference` (not a `{ "profile": ... }` wrapper).
```json
{
  "status": "success",
  "data": {
    "studentId": "student-uuid",
    "fullName": "Nguyen Van A",
    "visibility": "CON_HOAT_DONG",
    "profileInterests": [],
    "searchPreference": null
  }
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

**Response `200`:** Returns the full updated profile projection, as for
`GET /api/profile`.
```json
{
  "status": "success",
  "data": {
    "studentId": "student-uuid",
    "fullName": "Nguyen Van A",
    "birthDate": "2006-01-15T00:00:00.000Z",
    "gender": "Nam",
    "bio": null,
    "faculty": "Khoa học máy tính",
    "cohort": "2024",
    "connectionGoal": null,
    "lop": null,
    "soDienThoai": null,
    "visibility": "CON_HOAT_DONG",
    "profileInterests": [
      {
        "studentId": "student-uuid",
        "interestId": "interest-uuid",
        "isVisible": true,
        "interest": { "id": "interest-uuid", "name": "Gaming" }
      }
    ],
    "searchPreference": null,
    "student": {
      "accountStatus": "HOAT_DONG",
      "verification": { "status": "DA_XAC_THUC", "universityName": "UIT" }
    }
  }
}
```

An interest ID that is invalid or inactive returns `422`. Duplicate IDs are
deduplicated; at most 20 interest IDs may be submitted.

---

### `PUT /api/profile/preferences`

Upsert the authenticated user's search preferences.

**Request Body:**

| Field | Type | Constraints |
|-------|------|-------------|
| `minAge` | `integer` | 18–100; if both ages are supplied, ≤ `maxAge` |
| `maxAge` | `integer` | 18–100; if both ages are supplied, ≥ `minAge` |
| `preferredGender` | `string` | Optional, max 50 characters |
| `preferredFaculty` | `string` | Optional, max 100 characters |
| `maxDistanceKm` | `integer` | Optional, 1–1000 |
| `verifiedOnly` | `boolean` | — |

This endpoint accepts a partial object and does not accept `null` values; use
`PUT /api/discovery/criteria` to clear nullable criteria.

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "studentId": "student-uuid",
    "minAge": 18,
    "maxAge": 25,
    "preferredGender": "Nữ",
    "preferredFaculty": null,
    "maxDistanceKm": null,
    "verifiedOnly": true
  }
}
```

---

### `GET /api/profile/interests`

List all active interest tags, ordered by name.

**Response `200`:**
```json
{
  "status": "success",
  "data": [
    { "id": "interest-uuid", "name": "Gaming" },
    { "id": "another-interest-uuid", "name": "Hiking" }
  ]
}
```

---

## Discovery Endpoints

All discovery endpoints require a valid Supabase access token. The feed also
requires the requesting user to have a verified student card
(`403 VERIFICATION_REQUIRED`); the criteria endpoints remain available to
authenticated users before verification. `verifiedOnly` filters candidates
based on their verification status; it is not an authorization check on the
caller.

### `GET /api/discovery/criteria`

Get the authenticated user's discovery search criteria. If no criteria have
been saved yet, defaults are returned (`minAge: 18`, `maxAge: 100`,
`preferredGender: null`, `preferredFaculty: null`, `maxDistanceKm: null`,
`verifiedOnly: true`).

### `PUT /api/discovery/criteria`

Update one or more discovery criteria. Omitted fields remain unchanged; nullable
filters (`preferredGender`, `preferredFaculty`, and `maxDistanceKm`) can be
cleared by sending `null`. At least one field is required. Age limits are
integers from 18 to 100; `maxDistanceKm` is an integer from 1 to 1000 when not
null. The effective minimum age cannot exceed the maximum age.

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

Both criteria endpoints return `{ "status": "success", "data": { ...criteria } }`.

### `GET /api/discovery`

Return a ranked page of eligible candidate profiles. Age range, optional
distance, visibility/account status, prior interactions, active matches,
blocks, and `verifiedOnly` are applied as eligibility constraints. Shared
interests, distance, faculty, age, gender and account recency contribute to
ranking; preferred gender and faculty are ranking signals, not hard filters.

**Query parameters:**

| Name | Type | Default | Constraints |
|------|------|---------|-------------|
| `limit` | integer | `20` | 1–50 |
| `offset` | integer | `0` | 0–10,000 |

**Response `200`:**
```json
{
  "status": "success",
  "data": [
    {
      "studentId": "student-uuid",
      "fullName": "Nguyen Van A",
      "age": 21,
      "gender": "Nữ",
      "bio": "Hello!",
      "faculty": "Khoa học máy tính",
      "connectionGoal": "Bạn bè",
      "interests": ["Gaming", "Hiking"],
      "distanceKm": 4.2
    }
  ],
  "pagination": {
    "limit": 20,
    "offset": 0,
    "hasMore": false
  }
}
```

When `maxDistanceKm` is set, the caller must have a stored location; otherwise
the request returns `422`. There is currently no HTTP endpoint in this API to
create or update that location. Invalid query parameters return `422`.

---

## Interaction Endpoints

### `POST /api/interactions/:targetId/like`
### `POST /api/interactions/:targetId/skip`
### `POST /api/interactions/:targetId/block`

Like, skip, or block a profile. The authenticated user's ID is used as the
actor. These endpoints do not require a request body.

- **Like / skip** require a verified student (`403 VERIFICATION_REQUIRED`).
  `targetId` must identify another profile that is `CON_HOAT_DONG` with a
  `HOAT_DONG` account (`404 TARGET_UNAVAILABLE` otherwise). A like is saved
  and matching is completed synchronously in one database transaction; when
  both students are `HOAT_DONG` and `DA_XAC_THUC`, they like each other, and
  neither has blocked the other, the match and active conversation are created
  or reactivated in that same transaction. The response remains
  `{ "action": "THICH" }` and does not report whether a match was created.
- **Discovery feed** (`GET /api/discovery`) also requires a verified student.
  The search-criteria endpoints remain available to authenticated, unverified
  users.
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

**Response `200` (skip):**
```json
{
  "status": "success",
  "data": {
    "action": "BO_QUA",
    "matched": false,
    "matchId": null
  }
}
```

## Matching Endpoints

### `DELETE /api/matching/:targetId`

Cancel the authenticated student's match with `targetId`. The caller must be
authenticated; the target ID must be a UUID. The existing match is marked
`DA_HUY`, its conversation is deactivated, and a cancellation event is
published to both participants after the updates succeed. Interaction history
is retained. Repeating the request when no active match exists is safe.

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "action": "HUY_KET_NOI"
  }
}
```

---

## Media Endpoints

All `/api/media` endpoints require `Authorization: Bearer <token>`. Upload URLs
are created in the Supabase Storage bucket `media-content`. The API accepts
`image/jpeg`, `image/png` and `image/webp` as the declared content type; this
endpoint does not validate the uploaded file's actual contents or size.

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
    "bucket": "media-content",
    "path": "<authenticated-user-id>/<generated-id>.webp",
    "signedUrl": "https://<project>.supabase.co/storage/v1/object/upload/sign/...",
    "token": "<signed-upload-token>",
    "expiresInSeconds": 7200
  }
}
```

Upload directly from the client with
`supabase.storage.from(bucket).uploadToSignedUrl(path, token, file, { contentType })`.
The generated path is scoped under the authenticated user's UUID.

## Chat Endpoints

All endpoints require a valid Supabase access token. Realtime delivery is
available separately over Socket.IO; typing indicators, presence, attachments,
and push notifications are not implemented by these endpoints.

The Socket.IO server shares the HTTP server URL. Connect using the Supabase
access token in the handshake auth object:

```js
import { io } from "socket.io-client";

const socket = io("http://localhost:3000", {
  auth: { accessToken: session.access_token }
});
```

The server validates the token and account status before joining the user's
private room. Backend startup requires Redis for the Socket.IO adapter.
Server-to-client events are:

| Event | Payload |
|-------|---------|
| `chat.message.created` | Message fields: `id`, `conversationId`, `senderId`, `body`, `status`, `sentAt`, `deletedAt` |
| `chat.message.deleted` | `messageId`, `conversationId`, `deletedById`, `deletedAt` |
| `chat.conversation.read` | `conversationId`, `readerId`, `lastReadAt` |
| `matching.match.created` | `matchId` |
| `matching.match.cancelled` | `matchIds` |

Clients do not send application events over Socket.IO.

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

All notification endpoints require authentication via Supabase JWT. Text is
dynamically formatted on read using the requested locale (`vi` or `en`),
guaranteeing zero static text in database storage. For list/read requests, an
explicit `locale` query parameter takes precedence; otherwise, an
`Accept-Language` header containing `en` selects English, with Vietnamese as
the fallback.

Đợt 3 bổ sung ba giá trị `type` trong hộp thư demo cho tài khoản bị khóa, đổi quyền hoặc hồ sơ bị kiểm duyệt. Danh sách email, vai trò và cách chạy seed có trong [Tài khoản demo](SEED-ACCOUNTS.md).

### `GET /api/notifications`

Retrieve paginated notifications for the authenticated user ordered newest-first.

**Query Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `limit` | number | No | Number of notifications to return (1-50, default `20`). |
| `cursor` | UUID | No | Cursor for pagination (ID of last received notification). |
| `status` | string | No | Filter by read status: `CHUA_DOC` or `DA_DOC`. |
| `locale` | string | No | Language code for dynamic messages: `vi` or `en`; otherwise inferred from `Accept-Language` (defaults to `vi`). |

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

`nextCursor` is omitted when there is no next page.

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

Submit or resubmit a student-card URL for moderator review. The API only
validates that the value is a URL using HTTPS; it does not verify that the
uploaded object belongs to the authenticated user or inspect the file. Users
with `DA_XAC_THUC` or an existing `CHO_DUYET` submission cannot submit again.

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
    "role": "USER",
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

Rejection reason is required and cannot be blank. Both responses include the
new status, reviewer ID, review time, and rejection reason. The complete
verification record, including the rejection reason, is returned by
`GET /api/users/verification`. Returns `404` if no verification exists, `409`
if it is not pending, or `422` for an invalid UUID or rejection reason.

---

## Report Endpoints

All report endpoints require a valid Supabase access token. Creating a report is
available to any authenticated user. Queue, detail and review endpoints require
the `MODERATOR` role. There is currently no report-statistics or export endpoint
in the registered API routes. Deleting a student no longer cascades to their
reports or report history (`ON DELETE RESTRICT`, M18).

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

`context.type` may be `PROFILE`, `MESSAGE`, `CONVERSATION`, `INTERACTION`,
`MATCH`, or `OTHER`. `reasonNote` and context are optional; one to five evidence
URLs are required, and each must use HTTPS.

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

Requires the `MODERATOR` role. Lists reports with cursor pagination. When
`status` is omitted, only `CHO_DUYET` and `DANG_XU_LY` reports are returned.

**Query parameters:** `status` (optional), `limit` (1–100, default `20`), `cursor` (optional UUID).

**Response `200`:**
```json
{
  "status": "success",
  "data": {
    "items": []
  }
}
```

`nextCursor` is omitted when there is no next page.

### `GET /api/reports/:reportId`

Requires the `MODERATOR` role. Returns the report ticket, evidence URLs, and
processing history entries.

### `PATCH /api/reports/:reportId/status`

Requires the `MODERATOR` role. Updates the report status and, in the same
transaction, writes a `report_histories` record and a `lich_su_xu_ly` record
(`XU_LY_BAO_CAO`) containing the reviewer, previous/new status, timestamp, and
optional decision/action/note. `action` is stored as descriptive text; this
endpoint does not itself execute a warning, profile hide, or account lock.

**Request:**
```json
{
  "status": "DA_XU_LY",
  "decision": "Violation confirmed.",
  "action": "Tài khoản cần được xem xét khóa.",
  "note": "Evidence was reviewed."
}
```

Allowed statuses are `DANG_XU_LY`, `DA_XU_LY`, and `BAC_BO`. When status is
`DA_XU_LY`, both `decision` and `action` are required. Reports transition
transactionally with their history record. Only reports currently in
`CHO_DUYET` or `DANG_XU_LY` may be reviewed; trying to leave an already
`DANG_XU_LY` report in that same status returns `409`.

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
