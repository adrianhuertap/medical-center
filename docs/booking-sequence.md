# Booking: what happens, step by step

Booking is the operation where correctness matters most: two patients must never hold the same
slot, and a patient must never be booked twice by one click. This page follows a booking
through the web app, the API and the database in three situations.

The code is in `apps/api/src/appointments/booking.ts` (server) and
`apps/web/src/patient/slots/BookingDialog.tsx` (browser).

## 1. A normal booking

```mermaid
sequenceDiagram
  autonumber
  actor Patient
  participant Web as Web app
  participant API
  participant DB as PostgreSQL

  Patient->>Web: Choose a slot
  Web->>Web: Open the confirm dialog and create an Idempotency-Key (UUID)
  Patient->>Web: Confirm booking
  Web->>API: POST /api/appointments { slotId } with Idempotency-Key
  API->>API: Check the token: a patient?
  API->>DB: BEGIN
  API->>DB: Read the slot
  API->>DB: Lock the doctor row FOR SHARE
  API->>DB: Any booking by this patient with this key?
  DB-->>API: None
  API->>API: Slot not started yet?
  API->>DB: Doctor off that day?
  DB-->>API: No
  API->>DB: INSERT appointment (confirmed)
  API->>DB: COMMIT
  API-->>Web: 201 Created, the appointment
  Web->>Web: Refresh the slot list and "My appointments"
  Web-->>Patient: Booked: date, time and doctor
```

The doctor-row lock (step 8) is shared: any number of bookings for the same doctor go ahead
together. It only makes a booking wait while an admin is marking that doctor's day off, which
takes the same lock exclusively (see [data-model.md](data-model.md#locking-bookings-and-days-off)).

## 2. Two patients confirm the same slot at once

Both requests pass every check, because neither sees the other's uncommitted insert. The
database settles it: the unique index `appointments_one_confirmed_per_slot` allows one
confirmed appointment per slot, so the second insert fails.

```mermaid
sequenceDiagram
  autonumber
  actor A as Patient A
  actor B as Patient B
  participant API
  participant DB as PostgreSQL

  par Both confirm
    A->>API: POST /api/appointments (slot 42, key A)
    API->>DB: BEGIN, checks pass, INSERT
  and
    B->>API: POST /api/appointments (slot 42, key B)
    API->>DB: BEGIN, checks pass, INSERT
  end
  Note over DB: B's insert waits on A's uncommitted row in the unique index
  DB-->>API: A's insert succeeds, COMMIT
  API-->>A: 201 Created
  DB-->>API: B's insert fails: unique violation, ROLLBACK
  API->>DB: Any booking by Patient B with key B?
  DB-->>API: None, so it wasn't B's own earlier request
  API-->>B: 409 SLOT_TAKEN
  Note over B: The web app refreshes the list and says:<br/>"This slot was just taken by another patient."
```

The result doesn't depend on timing, on how many API instances are running, or on any lock in
application memory. Test B7 runs ten patients against one slot at the same moment and checks
that exactly one booking exists and the other nine got `SLOT_TAKEN`.

## 3. The response is lost, and the patient tries again

The booking succeeds, but the answer never reaches the browser (dropped connection, a timeout
on a slow network). The browser can't know whether the slot is booked.

```mermaid
sequenceDiagram
  autonumber
  actor Patient
  participant Web as Web app
  participant API
  participant DB as PostgreSQL

  Patient->>Web: Confirm booking
  Web->>API: POST /api/appointments (slot 42, key K)
  API->>DB: INSERT appointment, COMMIT
  API--xWeb: 201 Created (lost on the way)
  Web-->>Patient: "We couldn't confirm your booking.<br/>Trying again is safe: you won't be booked twice."
  Patient->>Web: Try again
  Web->>API: POST /api/appointments (slot 42, same key K)
  API->>DB: Any booking by this patient with key K?
  DB-->>API: Yes, for slot 42
  API-->>Web: 200 OK, the same appointment, Idempotent-Replayed: true
  Web-->>Patient: Booked
```

Without the key, the retry would hit the unique index and the patient would be told "slot
taken" for a slot they actually hold. With it, the retry is recognised and answered with the
original booking.

The same path covers a double-click whose two requests arrive together: the second insert
fails on the unique index, the API finds the first request's booking under the same key, and
answers 200 with it.

## What the browser does with each answer

| Answer                                       | What the patient sees                                                                                                | Can try again?        |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------- |
| 201, or 200 with `Idempotent-Replayed`       | Confirmation; both lists refresh                                                                                     |                       |
| 409 `SLOT_TAKEN`                             | "This slot was just taken by another patient." The list refreshes.                                                   | No: pick another slot |
| 409 `SLOT_UNAVAILABLE`, 404 `SLOT_NOT_FOUND` | "This slot is no longer available." The list refreshes.                                                              | No                    |
| 422 `SLOT_IN_PAST`                           | "This slot has already started." The list refreshes.                                                                 | No                    |
| No answer, a timeout (10 s) or a 5xx         | "We couldn't confirm your booking… Trying again is safe." The button becomes **Try again** and resends the same key. | Yes                   |

The browser never retries a booking on its own (`retry: false` for mutations). The patient
decides, and the key makes their retry safe.
