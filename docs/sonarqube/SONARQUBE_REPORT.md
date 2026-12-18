# SonarQube report

Final analysis of the Notes App (backend and frontend) with SonarQube Community Build 26.12, run locally on 2026-12-18.

## Result

| Measure                       | First scan   | Final scan                                |
| ----------------------------- | ------------ | ----------------------------------------- |
| Quality gate                  | Passed       | **Passed**                                |
| Bugs (reliability)            | 6 (rating C) | **0 (A)**                                 |
| Vulnerabilities (security)    | 0 (A)        | **0 (A)**                                 |
| Code smells (maintainability) | 4 (A)        | **0 (A)**                                 |
| Security hotspots             | 0            | **0**                                     |
| Duplicated lines              | 0.0%         | **0.0%**                                  |
| Coverage, overall             | 62.0%        | **63.2%** (backend 78.8%, frontend 51.5%) |
| Coverage of changed lines     | -            | **92.0%** (gate needs 80%)                |

Screenshots: [overview](1-overview.png), [coverage by folder](2-coverage.png).

## What was found and fixed

| Finding                                               | Where                                                                    | Fix                                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Promise returned by `navigate()` not handled (6 bugs) | `LoginPage`, `SignupPage` (2), `Layout`, `ProfilePage`, `NoteEditorPage` | React Router 7 `navigate()` can return a promise; calls are now marked `void navigate(...)`       |
| Regex with super-linear backtracking                  | `utils/validation.ts` (email check)                                      | Replaced with a linear step-by-step check that accepts exactly the same inputs as the old pattern |
| Regex with super-linear backtracking                  | `utils/notePreview.ts` (tag-strip fallback)                              | Replaced with a single-pass loop                                                                  |
| Regex with super-linear backtracking                  | `services/api.ts` (trailing `/` trim)                                    | Replaced with a loop                                                                              |
| `textbox` role not reachable with Tab                 | `components/RichTextEditor.tsx`                                          | Added `tabIndex={0}` and `aria-readonly` while disabled                                           |

New tests were added to the existing suites for the tag-strip fallback, email edge cases and a successful login redirect.

## Coverage setup

Both test runners write `lcov.info` with paths relative to the repo root (`backend/src/...`, `frontend/src/...`), so SonarQube can match coverage to the scanned files:

- backend: c8 `reporterOptions` in `backend/package.json`
- frontend: `projectRoot: '..'` for the lcov reporter in `frontend/jest.config.cjs`

`frontend/src/main.tsx` (React entry point) and `backend/src/seed/**` (dev data script) are excluded from coverage.

## How to reproduce

```bash
# first time only: create the test database container (port 27018)
docker run -d --name cohort-mongo -p 127.0.0.1:27018:27017 mongo:7
# later runs:
docker start cohort-mongo
(cd backend && npm run test:coverage)
(cd frontend && npm run test:coverage)
docker run -d --name cohort-sonarqube -p 127.0.0.1:9000:9000 sonarqube:community
# create a token in SonarQube (My Account > Security), then from the repo root:
docker run --rm --network host -e SONAR_HOST_URL=http://127.0.0.1:9000 \
  -e SONAR_TOKEN=<token> -v "$PWD:/usr/src" sonarsource/sonar-scanner-cli
```

Settings are in [`sonar-project.properties`](../../sonar-project.properties).
