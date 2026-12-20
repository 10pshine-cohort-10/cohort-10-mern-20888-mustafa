# Paper Notes

A full-stack notes app where each user signs up, logs in and keeps their own private notes with rich text. Built for the 10Pearls Shine internship, Cohort 10 (MERN).

## Features

### Core

- Sign up, log in and log out, with the session in an HttpOnly cookie
- Notes are private: every query is scoped to the logged-in user
- Create, edit and delete notes with a rich-text editor (bold, italic, underline, strikethrough, H2/H3 headings, bulleted and numbered lists, quotes)
- Notes dashboard with previews, pagination and two-step delete
- Clear loading, empty and error states, and a global error handler on the API

### Extras

- Search and sort notes (last updated, created, title)
- Export all notes as a JSON backup and import it back, or download a readable plain-text copy
- Version history: the last 20 saved versions of each note, with the changed words highlighted, and one-click restore
- Real-time sync: changes in one tab show up in your other tabs (Socket.IO)
- Profile page with a live note count
- Unsaved edits are kept as a draft and restored if you close or reload the tab. Confirming "leave without saving" on an in-app link discards the draft
- Light and dark theme

## Tech stack

| Part         | Tools                                                                                                    |
| ------------ | -------------------------------------------------------------------------------------------------------- |
| Backend      | Node.js 22, Express 5, TypeScript, MongoDB with Mongoose, Zod, Socket.IO                                 |
| Frontend     | React 19, TypeScript, Vite, React Router                                                                 |
| Security     | argon2 password hashing, JWT in an HttpOnly cookie, Helmet, CORS allowlist, rate limiting, sanitize-html |
| Logging      | Pino (requests, responses, errors and user activity)                                                     |
| Testing      | Mocha, Chai, Supertest and Sinon (backend); Jest and React Testing Library (frontend)                    |
| Code quality | ESLint, Prettier, SonarQube, CodeRabbit                                                                  |

## Project structure

```text
backend/
  src/
    config/      env validation, logger, database connection
    middleware/  auth, error handler, 404, request logging, rate limits
    models/      User and Note (Mongoose)
    realtime/    Socket.IO server
    routes/      /api/auth and /api/notes
    schemas/     Zod request validation
    seed/        demo data script
    utils/       tokens, HTML sanitizing, errors
  test/          unit and end-to-end tests
frontend/
  src/
    components/  layout, note card, editor, pagination, route guards
    context/     auth state
    pages/       login, signup, dashboard, editor, profile
    services/    API and socket clients
    utils/       validation, previews, drafts, redirects
  test/          Jest tests
docs/
  API.md         REST and Socket.IO reference
  sonarqube/     SonarQube report and screenshots
```

## Getting started

### Prerequisites

- Node.js 22.18 or later (or 24.11 or later) and npm
- Docker (to run MongoDB), or any MongoDB 7 instance

### 1. Start MongoDB

```bash
# first time: create the container (MongoDB on port 27018)
docker run -d --name cohort-mongo -p 127.0.0.1:27018:27017 mongo:7

# later runs
docker start cohort-mongo
```

### 2. Backend (API on port 5001)

```bash
cd backend
cp .env.example .env
# set JWT_SECRET in .env, for example: openssl rand -base64 48
npm ci
npm run dev
```

Check it is up: `curl http://localhost:5001/api/health` returns `{"status":"ok"}`.

Optional demo data: `npm run seed` creates the user `demo@notes.local` with password `DemoPass123!` (or `SEED_USER_PASSWORD` from `.env`) and a few sample notes. The password only applies when the demo account is first created.

### 3. Frontend (app on port 5174)

Leave the backend running and open a new terminal at the repository root:

```bash
cd frontend
cp .env.example .env
npm ci
npm run dev
```

Open <http://localhost:5174>, create an account and start writing.

### Environment variables

#### backend/.env

| Variable                    | Default in `.env.example`                | Purpose                                        |
| --------------------------- | ---------------------------------------- | ---------------------------------------------- |
| `NODE_ENV`                  | `development`                            | `production` turns on the `Secure` cookie flag |
| `PORT`                      | `5001`                                   | API port                                       |
| `CLIENT_ORIGIN`             | `http://localhost:5174`                  | Only origin allowed by CORS and Socket.IO      |
| `LOG_LEVEL`                 | `info`                                   | Pino log level                                 |
| `MONGODB_URI`               | `mongodb://127.0.0.1:27018/cohort_notes` | Database connection                            |
| `JWT_SECRET`                | `change-me`                              | Secret for signing login tokens (set your own) |
| `RATE_LIMIT_WINDOW_MINUTES` | `15`                                     | Rate-limit window                              |
| `RATE_LIMIT_LOGIN_MAX`      | `10`                                     | Login attempts per window, per IP              |
| `RATE_LIMIT_SIGNUP_MAX`     | `5`                                      | Signups per window, per IP                     |

#### frontend/.env

| Variable       | Default                 | Purpose      |
| -------------- | ----------------------- | ------------ |
| `VITE_API_URL` | `http://localhost:5001` | API base URL |

## Scripts

| Where    | Command                                                 | What it does                               |
| -------- | ------------------------------------------------------- | ------------------------------------------ |
| backend  | `npm run dev`                                           | Start the API with reload                  |
| backend  | `npm run build` / `npm start`                           | Compile to `dist/` and run it              |
| backend  | `npm test`                                              | Mocha unit and end-to-end tests            |
| backend  | `npm run test:coverage`                                 | Tests with coverage (`coverage/lcov.info`) |
| backend  | `npm run seed`                                          | Demo user and notes                        |
| frontend | `npm run dev`                                           | Start the Vite dev server                  |
| frontend | `npm run build`                                         | Typecheck and build to `dist/`             |
| frontend | `npm test`                                              | Jest tests                                 |
| frontend | `npm run test:coverage`                                 | Jest with coverage (`coverage/lcov.info`)  |
| both     | `npm run lint` / `npm run typecheck` / `npm run format` | ESLint, TypeScript, Prettier               |

## Testing

Backend tests run against a separate database, `mongodb://127.0.0.1:27018/cohort_notes_test` by default (override with `TEST_MONGODB_URI`). The test setup refuses to clear any database whose name does not end in `_test`, so your real data is safe.

```bash
(cd backend && npm test)     # 35 tests
(cd frontend && npm test)    # 53 tests
(cd frontend && npm test)    # 48 tests
```

## Code quality

SonarQube (Community Build) runs on the whole project. The final scan passes the quality gate with 0 bugs, 0 vulnerabilities, 0 code smells and 0 security hotspots. See the [SonarQube report](docs/sonarqube/SONARQUBE_REPORT.md) for the numbers, screenshots and how to run it.

## API

All endpoints are under `/api`. Full request and response details are in [docs/API.md](docs/API.md).

| Method   | Path                      | Auth | Description                        |
| -------- | ------------------------- | ---- | ---------------------------------- |
| `GET`    | `/api/health`             | No   | Health check                       |
| `POST`   | `/api/auth/signup`        | No   | Create an account                  |
| `POST`   | `/api/auth/login`         | No   | Log in (sets the session cookie)   |
| `GET`    | `/api/auth/me`            | Yes  | Current user                       |
| `POST`   | `/api/auth/logout`        | No   | Log out (clears the cookie)        |
| `GET`    | `/api/notes`              | Yes  | List notes (paging, search, sort)  |
| `POST`   | `/api/notes`              | Yes  | Create a note                      |
| `GET`    | `/api/notes/:id`          | Yes  | Get one note                       |
| `PATCH`  | `/api/notes/:id`          | Yes  | Update a note                      |
| `GET`    | `/api/notes/:id/versions` | Yes  | Earlier versions of a note         |
| `DELETE` | `/api/notes/:id`          | Yes  | Delete a note                      |
| `GET`    | `/api/notes/export`       | Yes  | Export all notes as JSON           |
| `POST`   | `/api/notes/import`       | Yes  | Import up to 100 notes per request |

## Security

- Passwords are hashed with argon2. The login token is a JWT stored in an HttpOnly, `SameSite=Lax` cookie (1 hour), so page scripts cannot read it.
- Every note query includes the owner's id, so users cannot read or change other users' notes (other users' notes return 404).
- Request bodies are validated with Zod, and note HTML is sanitized with sanitize-html before it is saved.
- Helmet security headers, a CORS allowlist (`CLIENT_ORIGIN`), and rate limits on login and signup.
- Errors go through one error handler that returns `{ "status": "error", "message": "..." }` without stack traces.

## Known limitations

- Imports are sent in batches. A failed batch is rolled back on a best-effort basis: if that cleanup also fails, some of its notes can stay saved. Earlier batches always stay saved, so check your notes before retrying a failed import.
- The dashboard imports files up to 10 MB and 5,000 notes. Export has no limit, so a bigger backup has to be split into smaller JSON files before importing it.
- MongoDB runs as a single instance, so there are no multi-document transactions.
- Frontend test coverage is about 51%; the header, theme toggle and pagination components need more tests.
- Version history is not part of the JSON export, and deleting a note deletes its history.
- No password reset or email verification (not required for this project).
