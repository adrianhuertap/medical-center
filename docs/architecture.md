# Architecture

## System overview

Solid boxes and arrows are built and running. Dashed ones are designed but not built; they
show where the system would grow next ([out-of-scope.md](out-of-scope.md) describes them).

```mermaid
flowchart LR
  subgraph built["Built"]
    direction LR
    browser["Browser<br/>React web app"]
    pages["GitHub Pages<br/>static files"]
    api["Fastify API<br/>Node 24 on Render"]
    db[("PostgreSQL 17<br/>on Neon")]
    ci["GitHub Actions<br/>lint, type-check, tests, build"]
  end

  subgraph designed["Designed, not built"]
    direction LR
    outbox[("Outbox table")]
    worker["Notification worker<br/>email and SMS"]
    push["Availability push<br/>server-sent events"]
    cache["Availability cache"]
    audit[("Audit log")]
  end

  browser -- "loads the app (HTTPS)" --> pages
  browser -- "HTTPS + JSON<br/>Authorization: Bearer JWT" --> api
  api -- "SQL in transactions<br/>row locks, unique indexes" --> db
  ci -- "Pages deploy" --> pages
  ci -- "deploy hook" --> api

  api -. "outbox row written in the<br/>same transaction" .-> outbox
  worker -. "reads pending rows,<br/>sends each once" .-> outbox
  api -. "slot booked or freed" .-> push
  push -. "live availability" .-> browser
  api -. "cached reads of open slots" .-> cache
  api -. "who changed what" .-> audit
```

- **Browser and GitHub Pages.** The web app is a static single-page app. GitHub Pages serves
  it under `/medical-center/`; a copy of `index.html` saved as `404.html` lets deep links such
  as `/medical-center/appointments` load the app.
- **API.** One Fastify process on Render's free plan. It talks JSON over HTTPS, and every
  request except login and the health check carries a bearer token.
- **Database.** PostgreSQL on Neon. The rules that must never break (one confirmed booking per
  slot, retry safety, a day off being all-or-nothing) are enforced here by constraints, row
  locks and transactions.
- **GitHub Actions.** Checks every pull request and push. Only a push to `main` that passes
  deploys, to Pages directly and to Render through a deploy hook (Render's own auto-deploy is
  off). See [deployment.md](deployment.md).

## Inside the API

Each request passes through three layers:

1. **Routes** (`*/routes.ts`) deal with HTTP. Each route declares zod schemas for its input
   and output; Fastify validates requests with them, types the handler from them, and
   publishes them as the OpenAPI document. The documented API therefore can't drift from the
   code. Patient routes and admin routes are registered inside scopes that authenticate and
   check the role before any handler runs, so a new route can't forget the check.
2. **Services** (`service.ts`, `booking.ts`, `cancellation.ts`, …) hold the business rules
   **and** the authorization. They receive an _actor_ (`userId`, `role`, `patientId`) and
   check it again: a patient can only ever read or cancel their own appointments. The rules
   can be tested without HTTP, which is how B5–B12 run.
3. **Database access** through Drizzle ORM and plain SQL inside transactions. The current time
   is passed in from outside, so no rule reads the system clock directly and tests can fix
   "now".

### Folders in `apps/api/src`

| Folder          | Responsibility                                                                        |
| --------------- | ------------------------------------------------------------------------------------- |
| `auth/`         | Login (bcrypt password check, JWT issue), the authentication hook, the role guard     |
| `doctors/`      | The doctor list and specialties used by the filters                                   |
| `availability/` | The open-slot query: future, not booked, doctor not off that day                      |
| `appointments/` | Booking (idempotent, concurrency-safe), cancellation, patient and admin lists         |
| `days-off/`     | Day-off preview and the transaction that records it and cancels the affected bookings |
| `schedule/`     | Pure slot generation, clinic time zone helpers, the rolling slot window               |
| `db/`           | Schema (tables, constraints, indexes), connection pool, migrations                    |
| `seed/`         | Demo data: doctors from the provided JSON file, demo users and appointments           |
| `http/`         | App assembly (security headers, CORS, rate limit, Swagger UI) and the error format    |
| `cli/`          | Command-line tasks: migrate, seed, reset, export the OpenAPI file                     |

### What happens at startup

On every start the API applies pending migrations, seeds the database if it's empty, and makes
sure slots exist for the **previous week, the current week and the next three weeks**. All
three steps are safe to repeat. While running, it tops up the slot window every six hours, so
the calendar keeps moving forward even if the server isn't restarted.

### Cross-cutting concerns

- **Errors.** Every error is an RFC 9457 "problem details" response with a stable `code` the
  web app switches on (for example `SLOT_TAKEN`). Unexpected errors are logged and answered
  with a generic 500 that reveals nothing internal. See [api.md](api.md).
- **Security.** Passwords are stored as bcrypt hashes. Tokens are HS256 JWTs valid for 8 hours.
  Security headers come from `@fastify/helmet`; CORS only allows the configured origins; login
  is limited to 10 attempts per client per minute. Queries are always parameterised.
- **Logging.** Structured JSON logs (pino), each with a request id that is also returned in
  error responses, so a user's error can be matched to the log line. The `Authorization`
  header is redacted.
- **Time.** All instants are stored in UTC. Slots are generated in the clinic's time zone
  (`CLINIC_TIMEZONE`, America/New_York by default), and the web app shows every time in clinic
  time.

## Inside the web app

The web app (`apps/web/src`) is a React single-page app. TanStack Query holds all server data;
there is no other global store.

| Folder                  | Responsibility                                                                                              |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- |
| `app/`                  | Router, query client, the home redirect by role, the not-found page                                         |
| `auth/`                 | Login page, session (token in `sessionStorage`), route guard by role                                        |
| `api/`                  | Fetch wrapper (timeouts, problem parsing, session expiry), cache keys                                       |
| `patient/slots/`        | Slot filters (kept in the URL), slot list, booking dialog                                                   |
| `patient/appointments/` | Upcoming, past and cancelled lists, cancellation dialog                                                     |
| `admin/`                | Appointment table, doctor table, day-off dialog. Loaded as a separate chunk only after the admin role check |
| `components/`           | Layout, accessible dialog, empty, error and loading states, screen-reader announcer                         |
| `lib/`                  | Date and time formatting in clinic time                                                                     |

Some behaviours worth knowing:

- **No optimistic updates.** A booking appears only after the server confirms it.
- **Fresh availability.** The slot list refreshes when the window regains focus, every 30
  seconds while visible, and after every booking attempt, whatever its outcome.
- **Safe retries.** The booking dialog creates one idempotency key when it opens and reuses it
  for every retry, so "Try again" after a dropped connection can't book twice.
- **Accessibility.** Native `<dialog>` modals, focus moved to each result, live regions for
  status messages, labelled controls, visible focus, and ESLint accessibility rules.

## Shared contract

`packages/shared` holds the zod schemas and TypeScript types for every request and response,
plus the error codes. The API validates with them and the web app is typed by them, so a
contract change that breaks the other side fails type-checking.
