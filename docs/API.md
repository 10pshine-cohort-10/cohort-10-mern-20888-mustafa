# API reference

Base URL in development: `http://localhost:5001`. All bodies are JSON.

## Conventions

- **Auth:** logging in sets an HttpOnly cookie named `cohort_token` (JWT, valid for 1 hour). Browsers send it automatically; with `fetch`, use `credentials: 'include'`. Endpoints marked **Auth** return `401` without a valid cookie.
- **Success:** `{ "status": "success", "data": { ... } }`, or `{ "status": "success", "message": "..." }` when there is no data.
- **Errors:** `{ "status": "error", "message": "..." }`. Validation errors list every problem in `message`, except on login, which always answers `Enter your email and password`.
- **Ownership:** notes belong to the user who created them. Another user's note id returns `404`, the same as a missing note.

Common errors:

| Status | When                                                              |
| ------ | ----------------------------------------------------------------- |
| `400`  | Invalid body, query or note id                                    |
| `401`  | Not logged in, or the token expired (`Please log in to continue`) |
| `404`  | Note or route not found                                           |
| `413`  | Body too large (1 MB, or 2 MB for import)                         |
| `429`  | Too many login or signup attempts                                 |
| `500`  | Unexpected server error (no details are exposed)                  |

### Objects

#### User

```json
{
  "id": "6761f0c2a1b2c3d4e5f60718",
  "username": "demo_intern",
  "email": "demo@notes.local",
  "createdAt": "2026-12-18T08:00:00.000Z"
}
```

#### Note

`content` is sanitized HTML.

```json
{
  "id": "6761f0c2a1b2c3d4e5f60719",
  "title": "Getting started",
  "content": "<p>My first <strong>note</strong></p>",
  "createdAt": "2026-12-18T08:05:00.000Z",
  "updatedAt": "2026-12-18T08:10:00.000Z"
}
```

## Health

### `GET /api/health`

`200` `{ "status": "ok" }`

## Auth

### `POST /api/auth/signup`

Creates an account. It does not log in; call `/api/auth/login` next.

| Field      | Rules                                                                                                                                                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `username` | 3 to 30 characters: letters, numbers, `_`                                                                                                                                                                                          |
| `email`    | Valid email (stored lowercase)                                                                                                                                                                                                     |
| `password` | 10 to 128 characters with a lowercase letter, an uppercase letter, a number and a symbol; must not contain the username, or the part of the email before `@` when that part is 3+ characters (both checks ignore upper/lower case) |

- `201` `{ "data": { "user": User } }`
- `409` an account with that email or username already exists
- Rate limited: 5 per 15 minutes per IP (configurable)

### `POST /api/auth/login`

Body: `{ "email": "...", "password": "..." }`

- `200` `{ "data": { "user": User } }` and sets the `cohort_token` cookie
- `401` `Invalid email or password` (same message whether the email exists or not)
- Rate limited: 10 per 15 minutes per IP (configurable)

### `GET /api/auth/me` (Auth)

`200` `{ "data": { "user": User } }`. The frontend uses this to restore the session on page load.

### `POST /api/auth/logout`

Clears the cookie and closes this browser session's live-update connection.

`200` `{ "status": "success", "message": "Logged out" }`

## Notes

All notes endpoints need **Auth**.

### `GET /api/notes`

| Query   | Default   | Rules                                                            |
| ------- | --------- | ---------------------------------------------------------------- |
| `page`  | `1`       | 1 to 10,000                                                      |
| `limit` | `20`      | 1 to 100                                                         |
| `q`     | none      | Up to 100 characters; matches title or content, case-insensitive |
| `sort`  | `updated` | `updated` or `created` (newest first), or `title` (A to Z)       |

`200`

```json
{
  "status": "success",
  "data": {
    "notes": [Note],
    "pagination": { "page": 1, "limit": 20, "total": 42, "totalPages": 3 }
  }
}
```

### `POST /api/notes`

| Field     | Rules                                                     |
| --------- | --------------------------------------------------------- |
| `title`   | Required, 1 to 200 characters (trimmed)                   |
| `content` | Optional HTML, up to 50,000 characters, sanitized on save |

`201` `{ "data": { "note": Note } }`

### `GET /api/notes/:id`

`200` `{ "data": { "note": Note } }`, or `404` `Note not found`.

### `PATCH /api/notes/:id`

Body: `title` and/or `content` (same rules as create; at least one is required).

`200` `{ "data": { "note": Note } }`, or `404`.

If the title or content changed, the replaced text is kept as a version (see below).

### `GET /api/notes/:id/versions`

Earlier versions of the note, newest first. The latest 20 are kept.

`200` `{ "data": { "versions": [NoteVersion] } }`, or `404`.

`NoteVersion` is `{ "id", "title", "content", "savedAt" }`, where `savedAt` is when that version was saved. To restore one, send its `title` and `content` with `PATCH /api/notes/:id`; the text it replaces becomes a version too.

### `DELETE /api/notes/:id`

`200` `{ "status": "success", "message": "Note deleted" }`, or `404`. The note's versions are deleted too.

### `GET /api/notes/export`

All of the user's notes, most recently updated first.

`200` `{ "data": { "exportedAt": "2026-12-18T09:00:00.000Z", "notes": [ExportedNote] } }`

`ExportedNote` is `{ "title", "content", "createdAt", "updatedAt" }`. It has no `id`, so the notes can be imported into any account.

The response can't be sent to the import endpoint as it is: take `data.notes`, keep only `title` and `content` of each note, and send them in batches of up to 100. The dashboard does this for you.

### `POST /api/notes/import`

| Field            | Rules                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------- |
| `notes`          | 1 to 100 objects, each `{ "title", "content" }` with the create rules                  |
| `expectedUserId` | Optional. Id of the user who started the import; a different logged-in user gets `409` |

If one note fails to save, the server tries to remove the notes already saved from that request. This rollback is best effort: if the cleanup also fails, some notes can stay saved, so list the notes again before retrying a failed request. The dashboard splits large files into batches of up to 100 notes.

- `201` `{ "data": { "importedCount": 3, "notes": [Note] } }`
- `409` a different account is now signed in

## Real-time updates (Socket.IO)

The Socket.IO server runs on the same port as the API. It requires a valid `cohort_token` cookie. `CLIENT_ORIGIN` sets the CORS policy for the HTTP polling transport, but WebSocket connections are not subject to CORS, so the cookie check is what protects the socket. Each connection joins a room for its user, and it is disconnected when the token expires or that browser logs out.

| Event           | Payload                                                           | Sent when                             |
| --------------- | ----------------------------------------------------------------- | ------------------------------------- |
| `notes:changed` | `{ "action": "created" \| "updated" \| "deleted" \| "imported" }` | The user's notes change, from any tab |

The event carries no note data. Clients refetch the list when they receive it, and also after reconnecting.
