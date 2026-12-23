# Medical Center: clinic appointment booking

A working slice of a clinic appointment system. Patients find a free one-hour slot with a
doctor, book it, and cancel it. Clinic staff see every appointment and can mark a doctor's day
off: the app first shows which bookings that would cancel, then cancels them in one step and
lists the patients to contact.

It is one TypeScript codebase: a React web app, a Fastify API and a PostgreSQL database. Every
rule that matters, such as "one patient per slot", is enforced by the API and the database,
not just the screen.

## Live demo

|                            | URL                                               |
| -------------------------- | ------------------------------------------------- |
| Web app                    | https://adrianhuertap.github.io/medical-center/   |
| API                        | https://medical-center-api-57xw.onrender.com      |
| API reference (Swagger UI) | https://medical-center-api-57xw.onrender.com/docs |

The API runs on Render's free plan, which goes to sleep after about 15 minutes without
traffic. The first request after that can take up to a minute; the login screen shows "Waking
up the server…" while it waits.

### Demo accounts

Every account uses the password **`Clinic2026!`**. This is public demo data.

| Role    | Email                  | Name          | Medical ID |
| ------- | ---------------------- | ------------- | ---------- |
| Admin   | `admin@clinic.test`    | Administrator |            |
| Patient | `patient1@clinic.test` | Patient One   | MC-0001    |
| Patient | `patient2@clinic.test` | Patient Two   | MC-0002    |
| Patient | `patient3@clinic.test` | Patient Three | MC-0003    |
| Patient | `patient4@clinic.test` | Patient Four  | MC-0004    |

Each patient starts with a few appointments next week, one in the past and one cancelled. All
times are clinic time (America/New_York), whatever time zone the viewer is in.

## What it does

**Patients**

- Browse open slots and narrow them by specialty, doctor and date (any combination). Filters
  live in the URL, so refresh, back and shared links keep them.
- Book a slot. If someone else books it first, the patient is told and the list refreshes. If
  the connection drops mid-booking, trying again is safe: it never creates a second booking.
- See upcoming, past and cancelled appointments, and cancel an upcoming one.

**Admins**

- See every appointment, filtered by date, doctor and status, with patient contact details.
- See each doctor's specialty, shift and working days, and mark a day off. Picking a date shows
  exactly which appointments would be cancelled; confirming cancels them all at once and lists
  the patients to contact. If someone books that day between the preview and the confirmation,
  nothing changes and the updated list is shown for review.

A patient can't reach the admin pages, and the admin code is never downloaded to a patient's
browser. The API checks the role on every request regardless.

## Run it locally

You need **Node 24** (see `.nvmrc`), npm and **Docker** (for PostgreSQL).

```bash
npm install
npm run setup   # creates the .env files, starts Postgres in Docker, migrates and seeds
npm run dev     # starts the API and the web app together
```

Then open http://localhost:5173 and log in with a demo account. The API listens on
http://localhost:3000, with its reference at http://localhost:3000/docs.

Postgres runs on port **5433** (not the default 5432), so it doesn't clash with a Postgres
already installed on your machine. `npm run setup` is safe to run again; it never overwrites
an existing `.env`.

### Scripts

Run from the repository root.

| Command                             | What it does                                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| `npm run setup`                     | Creates `apps/api/.env` and `apps/web/.env` from the examples, starts Postgres, migrates, seeds |
| `npm run dev`                       | API (port 3000, reloads on change) and web app (port 5173)                                      |
| `npm test`                          | Backend tests B1–B12 against the test database                                                  |
| `npm run test:e2e`                  | End-to-end tests E1–E7 in Chromium (starts its own API and web app; see below)                  |
| `npm run lint`                      | ESLint, including accessibility rules for the web app                                           |
| `npm run typecheck`                 | TypeScript checks for every package                                                             |
| `npm run build`                     | Production builds of the web app and the API                                                    |
| `npm run format`                    | Prettier                                                                                        |
| `npm run db:reset -w @mc/api`       | Empties the local database and seeds it again                                                   |
| `npm run openapi:export -w @mc/api` | Regenerates `docs/openapi.json` from the code                                                   |

Before the first end-to-end run, install the browser once with
`npx playwright install chromium`. The end-to-end suite uses its own database
(`medical_center_e2e`) and ports (API 3001, web 5174), so it doesn't touch your local data.

### Repository layout

```
apps/api          Fastify API: routes, business rules, database schema and migrations, seed, tests
apps/web          React web app (Vite)
packages/shared   API contract: zod schemas and TypeScript types used by both apps
e2e               Playwright end-to-end tests
docs              Architecture, data model, API, sequences, deployment, delivery notes
docker-compose.yml  PostgreSQL for local development and tests
.github/workflows   CI/CD pipeline
```

## Test strategy

The suite covers exactly the assessment's required scenarios: twelve backend tests (B1–B12)
and seven end-to-end tests (E1–E7). Each sits at the level where its rule actually lives.

**Slot generation (B1–B4): pure functions.** Generating a doctor's slots from their shift,
working days and days off involves no database and no clock, so these tests run in
milliseconds and pin the rules exactly.

**Business rules (B5–B12): the service layer against a real PostgreSQL.** The important
guarantees (one confirmed appointment per slot, a retried booking never duplicating, a day
off cancelling everything or nothing) are enforced by database constraints, row locks and
transactions. A mocked database would only test the mock, so these tests call the services
directly (no HTTP) against a real Postgres. B7 fires ten bookings for one slot in parallel on
separate connections and checks that exactly one wins.

**User-visible behaviour (E1–E7): a real browser.** Playwright drives the real web app and API
in Chromium, with a freshly seeded database before every test. Each test creates the bookings
it needs through the API, so it doesn't depend on seed details.

| Test   | What it proves                                                                                |
| ------ | --------------------------------------------------------------------------------------------- |
| B1, B2 | Morning doctors get 5 one-hour slots (08:00–13:00); afternoon doctors get 6 (13:00–19:00)     |
| B3     | Slots fall only on a doctor's working days, never on Sunday                                   |
| B4     | A day off removes that date and leaves the other days alone                                   |
| B5     | Booking an open slot creates the appointment and the slot stops being offered                 |
| B6     | Booking a slot that's already booked is rejected, and no second booking exists                |
| B7     | Ten parallel bookings for one slot: exactly one succeeds, nine get a conflict                 |
| B8     | Repeating the same booking request (retry or double-click) creates no second booking          |
| B9     | Cancelling your own booking makes the slot bookable again                                     |
| B10    | Cancelling twice, or cancelling someone else's booking, is rejected with no change            |
| B11    | A day off cancels the doctor's bookings and reports them, and is all-or-nothing               |
| B12    | A patient calling an admin operation gets 403; reading another patient's appointment gets 404 |
| E1     | A patient filters by specialty and date, books, and sees it in My appointments                |
| E2     | A patient cancels; it moves to Cancelled and the slot is open again                           |
| E3     | Two patients book the same slot at once; one succeeds, the other is told it was just taken    |
| E4     | Filters that match nothing show a clear empty state                                           |
| E5     | The API fails mid-booking; retrying works and produces exactly one booking                    |
| E6     | A patient opening the admin area is redirected                                                |
| E7     | An admin marks a day off: the impact is shown first, then the bookings are cancelled          |

### Deliberately not covered

Each gap below was a conscious trade-off; the risk it leaves is stated.

- **HTTP wiring and status codes** have no dedicated route tests. They are exercised through
  the end-to-end flows. Risk: a mistake on a route that no E2E flow uses (for example the
  slot generation endpoint) would go unnoticed.
- **React component tests** don't exist. Risk: a regression in a screen state that E1–E7 don't
  reach, such as some error messages, would only be caught by hand.
- **Daylight-saving changes.** Slots are generated in clinic time and converted to UTC per day,
  which handles the March and November changes by design, but no test covers those dates.
  Risk: a regression would put slots an hour off for part of a week.
- **Database constraints on their own** are only exercised through B6–B8. Risk: a constraint
  could be dropped by a migration while the service logic still passes those tests.
- **Seed derivation** (reading working days from the provided JSON) fails loudly on bad data
  but has no test. Risk: low; it only affects demo data.
- **A booking racing a day off, and the stale day-off preview.** The row locks and the
  "something was booked since the preview" check were verified by hand, not by an automated
  test. Risk: a change to the lock order could let a booking slip onto a day off.
- **Automated accessibility audits, visual regression, load tests and browsers other than
  Chromium** aren't run. Accessibility is covered by lint rules (jsx-a11y) and manual keyboard
  and screen-reader checks.

### How CI runs

GitHub Actions runs on every pull request and every push to `main`:
`npm ci` → lint → type-check → backend tests against a PostgreSQL 17 service container →
build of the web app and the API. A push to `main` that passes all of that deploys the web app
to GitHub Pages and the API to Render. If any check fails, neither deploys.

The end-to-end tests run locally but not in CI. They would fit in a pull-request job that
starts Postgres, runs `npx playwright install --with-deps chromium` and then
`npm run test:e2e`, or in a nightly job against the live site.

## Documentation

| Document                                      | What's in it                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------- |
| [Architecture](docs/architecture.md)          | System diagram (what's built and what's only designed), how the code is organised     |
| [Data model](docs/data-model.md)              | Tables, every constraint and the rule it enforces, locking                            |
| [API](docs/api.md)                            | Endpoints, roles, error codes, idempotent booking ([OpenAPI file](docs/openapi.json)) |
| [Booking sequences](docs/booking-sequence.md) | A normal booking, two patients racing for one slot, a retry after a lost response     |
| [Deployment](docs/deployment.md)              | GitHub Pages, Render and Neon setup, environment variables, the CI/CD pipeline        |
| [Out of scope](docs/out-of-scope.md)          | How notifications, loyalty points and the other unbuilt features would work           |
| [Delivery notes](docs/delivery-notes.md)      | What's done, what was deferred and why, known limits and risks, next step             |

## Tech stack

React 19, React Router, TanStack Query and Vite on the front end. Fastify 5, zod, Drizzle ORM
and Luxon on Node 24 for the API. PostgreSQL 17. Vitest and Playwright for tests. GitHub
Actions, GitHub Pages, Render and Neon for delivery.
