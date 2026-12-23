# Delivery notes

What this delivery includes, what was left out on purpose, and what to watch for in
production. Test references (B1–B12, E1–E7) point to the scenarios in the
[README's test strategy](../README.md#test-strategy).

## What's done

**Patients**

- Browse open slots and filter them by specialty, doctor and date, with a clear empty state
  when nothing matches (E1, E4).
- Book a slot. The booking is confirmed only after the server accepts it; nothing is shown
  optimistically (B5, E1).
- Two patients can never hold the same slot. The second is told the slot was just taken, and
  the list refreshes (B6, B7, E3).
- A retry after a failed or slow request is safe: it returns the original booking instead of
  creating a second one or reporting a false conflict (B8, E5).
- See upcoming and cancelled appointments, and cancel an upcoming one. The slot is bookable
  again at once (B9, B10, E2).

**Admins**

- All appointments, filtered by date, doctor and status, with patient contact details.
- Doctors with their specialty, shift and working days.
- Mark a doctor's day off. The admin first sees which appointments it will cancel. Confirming
  saves the day off and cancels those appointments together, all or nothing, and lists the
  patients to contact. If someone booked in the meantime, nothing is saved and the admin
  reviews the new list (B11, E7).
- Slots are generated from each doctor's shift and working days, never on Sunday (B1–B4). The
  API keeps five weeks available on its own; an admin endpoint can generate a given week.

**Across the system**

- Every rule is enforced on the server and, where it can be, by the database itself (see
  [data-model.md](data-model.md)). Patients can't reach admin data or other patients'
  appointments (B12, E6). The admin screens' code is downloaded only after an admin signs in.
- The interface handles loading, empty, error and timeout states, works by keyboard, manages
  focus in dialogs, announces results to screen readers, and fits a 375 px wide phone screen.
- CI runs lint, type checks, backend tests and builds on every pull request. A push to `main`
  that passes deploys the web app to GitHub Pages and the API to Render (see
  [deployment.md](deployment.md)).
- The API contract is published as OpenAPI ([openapi.json](openapi.json), and live at
  `/docs`).

## Left out, and why

- **Tests beyond the assessment's scenarios.** The suite has exactly B1–B12 and E1–E7, by
  decision. The [README](../README.md#deliberately-not-covered) lists every gap and the risk it
  leaves, for example the race between a booking and a day off, which was verified by hand.
- **End-to-end tests in CI.** They run locally. The README says where they would go: a
  pull-request job with Postgres and Playwright, or a nightly run against the live site.
- **Accounts.** Only seeded accounts; no sign-up, password reset or refresh tokens. Sessions
  last 8 hours.
- **A minimal admin interface.** Two screens: appointments and doctors (with the day-off
  action). No editing doctors or schedules.
- **A fixed slot window.** Previous week, current week and the next three, refreshed every
  6 hours and at startup.
- **Polling, not push.** Slot lists refresh every 30 seconds and when the window regains focus.
  Conflicts are settled by the server regardless.
- **No pagination.** At this scale a five-week window holds about a thousand slots.
- **Features designed but not built:** notifications and reminders, the loyalty programme, an
  audit log, a doctor view, marking visits completed, Sunday emergency cover, several branches,
  rescheduling. See [out-of-scope.md](out-of-scope.md).

## Known limits and risks

| Area                        | Limit or risk                                                                                                                                                                                                                                                      | What's in place                                                                                                                                     | Production path                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Session token               | The token lives in `sessionStorage`, where any script injected into the page could read it. The web app (github.io) and API (onrender.com) are on different sites, so an httpOnly cookie would need third-party cookies, which browsers increasingly block.        | React escapes all output, and the app never injects raw HTML. The token expires after 8 hours and is gone when the tab closes.                      | Serve web and API from one site (a proxy or custom domain) and switch to an httpOnly, SameSite cookie session.     |
| Content security policy     | The web app sends no CSP: GitHub Pages can't set response headers.                                                                                                                                                                                                 | The API sets strict headers through Helmet.                                                                                                         | Add a CSP, as a `<meta>` tag now or as a header once off GitHub Pages.                                             |
| Cold starts                 | Render's free tier sleeps after about 15 idle minutes, and the first request then takes up to a minute.                                                                                                                                                            | Sign-in waits up to 60 s, and the demo notes the delay.                                                                                             | A paid instance that stays up.                                                                                     |
| Database                    | Neon's free tier suspends idle compute and caps storage.                                                                                                                                                                                                           | The API closes idle connections after 10 seconds, so a suspended database finds none open; the next request opens a new connection, which wakes it. | A paid plan with backups and point-in-time restore.                                                                |
| Demo data                   | The demo accounts are public, so anyone can book, cancel or mark days off, and the live data can be in any state.                                                                                                                                                  | The seed creates fresh data whenever the database is empty.                                                                                         | Real accounts; no shared credentials.                                                                              |
| Day off vs bookings         | Marking a day off briefly holds back new bookings for that one doctor (row lock).                                                                                                                                                                                  | Locks are per doctor and last milliseconds.                                                                                                         | Fine at clinic scale; revisit only at very high booking rates.                                                     |
| Same hour, two doctors      | A patient can book two different doctors at the same hour.                                                                                                                                                                                                         | Not guarded.                                                                                                                                        | If the clinic wants it, a check in the booking transaction (or an exclusion constraint) on patient and start time. |
| Large lists                 | Admin appointments and slot lists aren't paginated.                                                                                                                                                                                                                | Fine for one clinic and a five-week window.                                                                                                         | Cursor pagination on `starts_at`.                                                                                  |
| Rate limit behind the proxy | Login attempts are limited per client address, read from `X-Forwarded-For` trusting exactly the hops Render adds (`TRUST_PROXY_HOPS=3`, measured). If Render changes its proxy chain, the limit either lumps users together or trusts an address the client wrote. | The value is measured, and [deployment.md](deployment.md#re-measuring-trust_proxy_hops) explains how to measure it again.                           | Recheck after platform changes, or rate-limit at an edge proxy that knows the real address.                        |
| Bundle size                 | The main script is 125 KB gzipped. zod accounts for about 24 KB of it, because the shared schemas also check filters and dates in the browser. React DOM is about 64 KB.                                                                                           | Admin screens load separately (5 KB).                                                                                                               | Use zod's smaller `zod/mini` build in the browser, or check those few values by hand.                              |
| Swagger page                | The API's `/docs` page logs one blocked inline style under its CSP. It renders fully.                                                                                                                                                                              | Cosmetic only.                                                                                                                                      | Allow that style's hash in the docs page's CSP.                                                                    |
| Focus while saving          | While a dialog's confirm button is disabled during a request, keyboard focus falls back to the page, so a screen-reader user loses their place.                                                                                                                    | Results and errors are still announced.                                                                                                             | Keep focus on the dialog (move it to the dialog's heading while saving).                                           |
| Daylight-saving dates       | Slots are generated in clinic time and converted per day, which handles the change by design, but no test covers those dates.                                                                                                                                      |                                                                                                                                                     | Add generator tests for the March and November weeks.                                                              |

## Recommended next step: notifications

Today, when a doctor's day off cancels appointments, the admin gets a list of patients and
must contact each by hand. That is the most likely place for a patient to be let down: they
turn up for a visit that no longer exists.

The [outbox design](out-of-scope.md#notifications-and-reminders) fits into what exists without
changing its guarantees. It needs one new table, an insert inside each of the three
transactions that already exist (booking, cancelling, day off), and a small worker process
with an email or SMS provider. Once that's in place, the same outbox gives 24-hour reminders
and could later drive real-time slot updates.
