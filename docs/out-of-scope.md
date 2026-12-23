# Designed, not built

These features are outside this delivery. Each section says how it would fit into what exists
today, so the next step is a decision, not a redesign. Notifications and the loyalty programme
are designed in detail; the rest are short notes.

## Notifications and reminders

**What's needed.** Patients hear about their booking, about any cancellation (especially
when a doctor's day off cancels it), and get a reminder 24 hours before the visit. The day-off
screen already returns the list of affected patients with email and phone; today an admin
contacts them by hand.

**The rule that shapes the design:** a message must go out if, and only if, the change that
causes it was saved. Sending an email from inside the request handler breaks this both ways:
the email can go out and then the transaction rolls back, or the transaction commits and the
email call fails.

**Design: an outbox table, written in the same transaction as the change.**

```mermaid
flowchart LR
  subgraph tx["One database transaction"]
    change["Booking, cancellation<br/>or day off"]
    outbox[("notification_outbox<br/>one row per message")]
    change --> outbox
  end
  worker["Notification worker<br/>(separate process)"]
  provider["Email / SMS provider"]
  outbox -- "picks due rows<br/>FOR UPDATE SKIP LOCKED" --> worker
  worker -- "sends, using the row id<br/>as dedupe key" --> provider
  worker -- "marks sent, or schedules a retry" --> outbox
```

```sql
CREATE TABLE notification_outbox (
  id             uuid PRIMARY KEY,
  appointment_id uuid NOT NULL REFERENCES appointments(id),
  kind           text NOT NULL,         -- booking_confirmed | cancelled_by_patient
                                        -- | cancelled_by_day_off | reminder_24h
  channel        text NOT NULL,         -- email | sms
  send_after     timestamptz NOT NULL,  -- now, or the slot start minus 24 h for reminders
  status         text NOT NULL DEFAULT 'pending',  -- pending | sent | skipped | failed
  attempts       integer NOT NULL DEFAULT 0,
  last_error     text,
  created_at     timestamptz NOT NULL,
  sent_at        timestamptz,
  UNIQUE (appointment_id, kind, channel)
);
```

- **Where rows are written.** `bookSlot` adds a confirmation and, if the visit is more than
  24 hours away, a reminder. `cancelAppointment` adds a cancellation notice. `markDayOff` adds
  one notice per appointment it cancelled. Each insert sits inside the transaction that already
  exists, so a rollback removes the messages with the change.
- **Enqueuing is idempotent.** `UNIQUE (appointment_id, kind, channel)` means a repeated code
  path can't queue the same message twice.
- **The worker** runs as its own process (a Render background worker), so slow providers
  never slow down booking. It claims due rows with `FOR UPDATE SKIP LOCKED`, so several workers
  never pick the same row. Failures retry with growing delays; after a few attempts the row is
  marked `failed` and shown to admins.
- **Reminders check before sending.** At send time the worker confirms the appointment is
  still confirmed; if not, the row is marked `skipped`. Cancelling therefore needs no extra
  bookkeeping.
- **Delivery is at least once.** If the worker crashes after the provider accepted a message
  but before marking the row sent, the message is sent again on restart. Passing the outbox row
  id as the provider's deduplication key, where the provider supports one, closes most of that
  gap.

The same outbox can later feed real-time availability updates (below).

## Loyalty programme

**What's needed.** Patients who opt in earn points for completed visits and can redeem them.

**First, a prerequisite: "completed" doesn't exist yet.** An appointment is `confirmed` or
`cancelled`; nothing records that the visit happened. Loyalty needs a `completed` status
(and, realistically, `no_show`), set by staff after the slot's start time. See "Mark
appointment completed" below.

**Design: an enrollment date plus an append-only points ledger.**

```sql
ALTER TABLE patients ADD COLUMN loyalty_enrolled_at timestamptz;  -- null = not enrolled

CREATE TABLE loyalty_points (
  id             uuid PRIMARY KEY,
  patient_id     uuid NOT NULL REFERENCES patients(id),
  appointment_id uuid UNIQUE REFERENCES appointments(id),  -- set for visit points only
  points         integer NOT NULL,       -- positive to earn, negative to redeem
  reason         text NOT NULL,          -- visit_completed | redeemed | adjustment
  created_by     uuid REFERENCES users(id),
  created_at     timestamptz NOT NULL
);
```

- **Points are awarded exactly once per visit.** Marking an appointment completed and
  inserting its points row happen in one transaction. `UNIQUE (appointment_id)` makes a
  repeated or double-clicked "complete" unable to award twice, the same way the booking index
  makes double booking impossible. Redemptions have no appointment, and PostgreSQL allows any
  number of rows with a null in a unique column.
- **The balance is a sum**, `SUM(points)` per patient, never a stored counter that can drift.
  The ledger is also the history a patient or auditor can check.
- **Only enrolled patients earn**, from their enrollment date onwards; earlier visits don't
  count.
- **Open questions for the clinic:** points per visit or per specialty; whether a visit the
  clinic cancelled (day off) earns anything; whether points expire; what can be redeemed.
  These are business rules and belong in configuration, not code.

## Short notes

- **Mark appointment completed / no-show.** Add the two statuses, allowed only after the slot
  has started, set by an admin or the doctor. `appointments_cancel_consistency_ck` already
  fits: only `cancelled` rows carry a cancellation time. The one-confirmed-per-slot index needs
  `completed` added to its condition, so a slot whose visit took place can't be booked again.
- **Doctor view.** A `doctor` role with `users.doctor_id`, extending `users_role_patient_ck`
  so each role links to exactly the right row. Routes scoped to the doctor's own day: their
  appointments and the patients' contact details, plus "completed" and "no-show".
- **Audit log.** Today the tables record who cancelled each appointment (`cancelled_by`) and
  who marked each day off (`created_by`). A full log would add an append-only
  `audit_events (actor, action, entity, entity_id, before, after, request_id, at)` table,
  written in the same transaction as each change. `request_id` ties an event to the API's log
  line.
- **Sunday emergency coverage.** The database forbids Sunday as a working day on purpose
  (`doctors_working_days_ck`). Emergency cover is a different thing from the regular weekly
  schedule: an on-call roster (`on_call_shifts (doctor_id, date, starts_at, ends_at)`)
  producing its own slots, probably with triage rather than self-booking. That is a product
  decision first.
- **Several branches.** A `branches (id, name, time_zone)` table; doctors and slots gain a
  `branch_id`. The clinic time zone moves from configuration onto the branch, and slot
  generation and "today" are worked out per branch. A doctor working at two branches gets a
  schedule per branch.
- **Real-time availability.** The slot list refreshes every 30 seconds and when the window
  regains focus. Server-sent events fed by the outbox ("slot taken", "slot freed") would make
  it instant. Conflicts would still be settled by the database: push only makes them rarer.
- **Caching availability.** Not needed: the query is indexed and the data is small. If load
  ever required it, a short-lived cache cleared on every booking, cancellation and day off
  could serve the list. It would never be used to decide a booking.
- **Rescheduling.** Book the new slot and cancel the old appointment in one transaction,
  shown to the patient as a single action. The new slot is protected by the same unique index.
- **Self-registration, password reset, longer sessions.** The demo uses seeded accounts and an
  8-hour token. Production would add sign-up with email verification, a reset flow with
  single-use expiring tokens, and refresh tokens (or a same-site cookie session; see
  [delivery-notes.md](delivery-notes.md)).
