# Data model

Six tables in PostgreSQL. The schema lives in `apps/api/src/db/schema.ts`; the SQL migration
generated from it is in `apps/api/drizzle/`.

```mermaid
erDiagram
  patients ||--o| users : "logs in as"
  patients ||--o{ appointments : "books"
  doctors ||--o{ slots : "works"
  doctors ||--o{ doctor_days_off : "takes"
  slots ||--o{ appointments : "is booked by"
  users ||--o{ doctor_days_off : "records"
  users ||--o{ appointments : "cancels"

  patients {
    uuid id PK
    text full_name
    text email
    text phone
    text medical_id UK
  }
  users {
    uuid id PK
    text email UK
    text password_hash
    user_role role "patient or admin"
    uuid patient_id FK "set only for patients"
  }
  doctors {
    uuid id PK
    text external_ref UK "doc-001 in the seed file"
    text full_name
    text specialty
    shift shift "morning or afternoon"
    smallint_array working_days "ISO weekdays 1-6"
  }
  slots {
    uuid id PK
    uuid doctor_id FK
    timestamptz starts_at
    timestamptz ends_at
    date local_date "clinic calendar date"
  }
  doctor_days_off {
    uuid doctor_id PK, FK
    date date PK
    uuid created_by FK
    timestamptz created_at
  }
  appointments {
    uuid id PK
    uuid slot_id FK
    uuid patient_id FK
    appointment_status status "confirmed or cancelled"
    uuid idempotency_key
    timestamptz created_at
    timestamptz cancelled_at
    uuid cancelled_by FK
    cancellation_reason cancellation_reason "patient_cancelled or doctor_day_off"
  }
```

## Tables

- **patients**: the people who book. Each has a unique medical ID.
- **users**: login accounts. A patient account links to its patient row; an admin account
  doesn't.
- **doctors**: name, specialty, shift and the weekdays they work. Loaded from the provided
  seed file, with working days derived from where each doctor's slots fall in it.
- **slots**: one row per bookable hour. Slots are stored ("materialised") rather than computed
  on each request, so every slot has a stable id that bookings point at. The API keeps the
  previous week, the current week and the next three weeks generated.
- **doctor_days_off**: one row per doctor and date the doctor is off. Slots on that day stay in
  the table but are no longer offered.
- **appointments**: a booking of one slot by one patient. Cancelling sets the status instead of
  deleting the row, so history is kept and the slot becomes bookable again.

## Constraints and indexes

Every rule the data must obey is enforced by the database itself, so no code path, present or
future, can break it.

| Name                                   | Table           | Definition                                                       | Rule it enforces                                                                                                                                                                                                                                     |
| -------------------------------------- | --------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `appointments_one_confirmed_per_slot`  | appointments    | unique index on `slot_id` where `status = 'confirmed'`           | **A slot can have at most one confirmed booking.** This is the final guarantee against double booking: whatever happens in the application, a second confirmed row is rejected. Cancelled rows don't count, so a cancelled slot can be booked again. |
| `appointments_patient_idempotency_key` | appointments    | unique (`patient_id`, `idempotency_key`)                         | **A retried booking request can't create a second booking.** The browser sends the same key on every retry of one booking; the API recognises the repeat and returns the original.                                                                   |
| `appointments_cancel_consistency_ck`   | appointments    | check: `status = 'cancelled'` exactly when `cancelled_at` is set | A cancelled appointment always records when it was cancelled, and a confirmed one never does.                                                                                                                                                        |
| `appointments_patient_idx`             | appointments    | index on `patient_id`                                            | Fast "my appointments" lists.                                                                                                                                                                                                                        |
| `slots_doctor_starts_key`              | slots           | unique (`doctor_id`, `starts_at`)                                | A doctor can't have two slots starting at the same time. It also makes slot generation safe to repeat: existing slots are skipped (`ON CONFLICT DO NOTHING`).                                                                                        |
| `slots_time_order_ck`                  | slots           | check: `ends_at > starts_at`                                     | A slot always ends after it starts.                                                                                                                                                                                                                  |
| `slots_local_date_doctor_idx`          | slots           | index on (`local_date`, `doctor_id`)                             | Fast filtering by date and doctor, and fast matching against days off.                                                                                                                                                                               |
| `doctor_days_off_doctor_id_date_pk`    | doctor_days_off | primary key (`doctor_id`, `date`)                                | A doctor can be marked off at most once per date.                                                                                                                                                                                                    |
| `doctors_working_days_ck`              | doctors         | check: `working_days` is a non-empty subset of 1–6               | Every doctor works at least one day, and **nobody works on Sunday** (ISO weekday 7).                                                                                                                                                                 |
| `doctors_external_ref_unique`          | doctors         | unique `external_ref`                                            | The seed file's doctor ids (`doc-001`…) map to exactly one doctor each.                                                                                                                                                                              |
| `users_email_unique`                   | users           | unique `email`                                                   | One account per email address.                                                                                                                                                                                                                       |
| `users_role_patient_ck`                | users           | check: `role = 'patient'` exactly when `patient_id` is set       | Every patient account belongs to a patient, and admin accounts belong to none.                                                                                                                                                                       |
| `patients_medical_id_unique`           | patients        | unique `medical_id`                                              | Medical IDs identify one patient each.                                                                                                                                                                                                               |

Foreign keys link every reference (`slot_id`, `patient_id`, `doctor_id`, `created_by`,
`cancelled_by`) to an existing row.

## When is a slot bookable?

A slot is offered to patients, and can be booked, only when all three hold:

1. it **hasn't started yet** (`starts_at` is after the current time);
2. it has **no confirmed appointment**;
3. its doctor is **not off** that day (no `doctor_days_off` row for the doctor and the slot's
   `local_date`).

Days off don't delete slots; the availability query simply leaves them out. The booking
transaction checks the same three conditions again, so a slot list that is a few seconds old
can never lead to an invalid booking.

## Locking: bookings and days off

A booking and a day off for the same doctor must never interleave; otherwise a booking could
land on a day that is being marked off. Both lock the doctor's row, in different modes:

| Operation         | Lock on the doctor row | Effect                                                                                                                                                                              |
| ----------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Booking a slot    | `FOR SHARE`            | Bookings for the same doctor don't block each other. Two patients racing for the **same** slot are settled by the unique index instead: one insert wins, the other gets a conflict. |
| Marking a day off | `FOR UPDATE`           | Waits for bookings already in progress for that doctor to finish, and holds new ones back until the day off is committed. After that, those slots are no longer bookable.           |

The day off also compares the appointments it is about to cancel with the ones the admin saw
in the preview. If anything was booked in between, it writes nothing and returns the updated
list (`DAY_OFF_IMPACT_CHANGED`). Recording the day off and cancelling the appointments happen
in one transaction: either both are saved or neither is.

Both transactions run at PostgreSQL's default isolation level (READ COMMITTED); the row lock
and the unique index provide the guarantees, so no stricter level is needed. The cost is that
a day off briefly holds back bookings for that one doctor, which is fine at a clinic's scale.
