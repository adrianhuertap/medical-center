# API

A JSON API under `/api`. The full machine-readable contract is
[`openapi.json`](openapi.json), generated from the same zod schemas the API validates with. The
live API serves it as an interactive page at
[`/docs`](https://medical-center-api-57xw.onrender.com/docs).

All times are ISO 8601 instants in UTC (`2026-12-23T13:00:00.000Z`). Dates are clinic calendar
dates (`YYYY-MM-DD`) in the clinic's time zone, America/New_York. List responses include
`clinicTimeZone` so the web app shows times in clinic time wherever the browser is.

## Endpoints

| Method | Path                                       | Who       | Request                                            | Success                                                                       | Errors                                                                                                           |
| ------ | ------------------------------------------ | --------- | -------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/health`                              | anyone    |                                                    | 200 `{ ok: true }`                                                            |                                                                                                                  |
| POST   | `/api/auth/login`                          | anyone    | body `{ email, password }`                         | 200 `{ token, user }`                                                         | `INVALID_CREDENTIALS`, `RATE_LIMITED`                                                                            |
| GET    | `/api/auth/me`                             | signed in |                                                    | 200 `user`                                                                    | `UNAUTHENTICATED`                                                                                                |
| GET    | `/api/doctors`                             | signed in |                                                    | 200 `{ clinicTimeZone, doctors[], specialties[] }`                            | `UNAUTHENTICATED`                                                                                                |
| GET    | `/api/slots/available`                     | patient   | query `specialty?`, `doctorId?`, `date?`           | 200 `{ clinicTimeZone, slots[] }`                                             | `VALIDATION_ERROR`                                                                                               |
| POST   | `/api/appointments`                        | patient   | header `Idempotency-Key` (UUID), body `{ slotId }` | 201 appointment (new); 200 appointment + `Idempotent-Replayed: true` (repeat) | `SLOT_NOT_FOUND`, `SLOT_TAKEN`, `SLOT_UNAVAILABLE`, `SLOT_IN_PAST`, `IDEMPOTENCY_KEY_REUSED`, `VALIDATION_ERROR` |
| GET    | `/api/me/appointments`                     | patient   |                                                    | 200 `{ clinicTimeZone, appointments[] }`, soonest first                       |                                                                                                                  |
| GET    | `/api/appointments/{id}`                   | patient   |                                                    | 200 appointment                                                               | `APPOINTMENT_NOT_FOUND`                                                                                          |
| POST   | `/api/appointments/{id}/cancel`            | patient   |                                                    | 200 the cancelled appointment                                                 | `APPOINTMENT_NOT_FOUND`, `ALREADY_CANCELLED`, `APPOINTMENT_IN_PAST`                                              |
| GET    | `/api/admin/appointments`                  | admin     | query `date?`, `doctorId?`, `status?`              | 200 `{ clinicTimeZone, appointments[] }`, each with patient details           | `VALIDATION_ERROR`                                                                                               |
| GET    | `/api/admin/doctors/{id}/days-off/preview` | admin     | query `date`                                       | 200 `{ doctor, date, alreadyOff, affected[] }`                                | `DOCTOR_NOT_FOUND`, `DATE_IN_PAST`, `NOT_A_WORKING_DAY`                                                          |
| POST   | `/api/admin/doctors/{id}/days-off`         | admin     | body `{ date, expectedAppointmentIds[] }`          | 201 `{ dayOff, cancelled[] }`                                                 | `DOCTOR_NOT_FOUND`, `DATE_IN_PAST`, `NOT_A_WORKING_DAY`, `DAY_OFF_EXISTS`, `DAY_OFF_IMPACT_CHANGED`              |
| POST   | `/api/admin/slots/generate`                | admin     | body `{ weekStart }` (a Monday)                    | 200 `{ weekStart, created }`                                                  | `VALIDATION_ERROR`                                                                                               |

Every route except health and login also answers `UNAUTHENTICATED` (no token, or an expired
one) and, when the role is wrong, `FORBIDDEN`. A patient can't call admin routes, and an admin
can't book. Asking for another patient's appointment answers `APPOINTMENT_NOT_FOUND`, exactly
like an id that doesn't exist, so appointment ids can't be probed.

### Main shapes

```jsonc
// user
{ "id": "uuid", "email": "patient1@clinic.test", "role": "patient",
  "displayName": "Patient One", "patientId": "uuid" }   // patientId is null for admins

// slot
{ "id": "uuid", "doctor": { "id": "uuid", "fullName": "Dr. Ana López", "specialty": "Dermatology" },
  "startsAt": "2026-12-23T13:00:00.000Z", "endsAt": "2026-12-23T14:00:00.000Z",
  "localDate": "2026-12-23" }

// appointment
{ "id": "uuid", "status": "confirmed", "slot": { /* slot */ },
  "createdAt": "…", "cancelledAt": null, "cancellationReason": null }
  // cancellationReason: "patient_cancelled" or "doctor_day_off" once cancelled

// affected appointment (day-off preview and result)
{ "appointmentId": "uuid", "startsAt": "…",
  "patient": { "fullName": "Patient Two", "email": "…", "phone": "+1-555-0102" } }
```

### Notes per endpoint

- **Available slots** returns only bookable slots: not started, not booked, doctor not off.
  Filters combine with AND. Results are ordered by start time, then doctor name.
- **Booking** checks the slot again inside a transaction; a list a few seconds old can't
  produce an invalid booking. See [booking-sequence.md](booking-sequence.md).
- **Cancelling** keeps the appointment with status `cancelled` and frees the slot at once.
  Only upcoming appointments can be cancelled.
- **Day-off preview** shows what marking the day off would cancel: the doctor's confirmed
  appointments that day that haven't started yet. `alreadyOff: true` means the day is already
  off and there is nothing to confirm.
- **Marking a day off** sends back the appointment ids from the preview. If anything was booked
  since, nothing is saved and the answer is `DAY_OFF_IMPACT_CHANGED` with the current
  `affected` list, so the admin can review it and confirm again. Otherwise the day off and all
  cancellations are saved together, and `cancelled` lists who to contact.
- **Generating slots** creates a week of slots for every doctor and skips any that already
  exist, so it is safe to repeat. `created` is the number of new slots. The API also keeps
  its five-week window filled by itself, so this is a manual fallback.

## Errors

Every error is an [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) problem-details response
(`Content-Type: application/problem+json`). `code` is stable and is what clients switch on;
`detail` is a sentence a person can read; `requestId` matches the API's log line for that
request.

```http
HTTP/1.1 409 Conflict
Content-Type: application/problem+json

{
  "type": "/problems/slot-taken",
  "title": "Slot already booked",
  "status": 409,
  "code": "SLOT_TAKEN",
  "detail": "This slot was just booked by someone else.",
  "requestId": "req-1f"
}
```

| Status | Codes                                                                      | Meaning                                                                                                           |
| ------ | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR`                                                         | The request doesn't match the schema. `errors[]` lists each field: `{ path: "body.slotId", message }`.            |
| 401    | `INVALID_CREDENTIALS`                                                      | Wrong email or password. The answer is the same whichever of the two was wrong.                                   |
| 401    | `UNAUTHENTICATED`                                                          | No token, an invalid one, or an expired one (`detail` says which, so the app can say "your session has expired"). |
| 403    | `FORBIDDEN`                                                                | Signed in, but the role can't do this.                                                                            |
| 404    | `SLOT_NOT_FOUND`, `APPOINTMENT_NOT_FOUND`, `DOCTOR_NOT_FOUND`, `NOT_FOUND` | The thing doesn't exist (or, for appointments, isn't yours). `NOT_FOUND` is an unknown route.                     |
| 409    | `SLOT_TAKEN`                                                               | Someone else booked the slot first.                                                                               |
| 409    | `SLOT_UNAVAILABLE`                                                         | The doctor is off that day.                                                                                       |
| 409    | `ALREADY_CANCELLED`                                                        | The appointment was already cancelled (in another tab, or by a day off).                                          |
| 409    | `DAY_OFF_EXISTS`                                                           | The doctor is already off that date.                                                                              |
| 409    | `DAY_OFF_IMPACT_CHANGED`                                                   | Appointments were booked since the preview. `affected[]` holds the current list.                                  |
| 422    | `SLOT_IN_PAST`, `APPOINTMENT_IN_PAST`, `DATE_IN_PAST`                      | The time has passed.                                                                                              |
| 422    | `NOT_A_WORKING_DAY`                                                        | The doctor doesn't work on that weekday.                                                                          |
| 422    | `IDEMPOTENCY_KEY_REUSED`                                                   | This `Idempotency-Key` was already used to book a different slot.                                                 |
| 429    | `RATE_LIMITED`                                                             | Too many login attempts.                                                                                          |
| 500    | `INTERNAL_ERROR`                                                           | Unexpected failure. The response reveals nothing internal; the details are in the log under `requestId`.          |

## Idempotent booking

A booking request can succeed on the server while its response is lost (a dropped connection,
a timeout). If the browser then retried with a fresh request, the patient would see "slot
taken" for a slot they actually hold, or, with a different slot, end up with two bookings.

So the browser creates one `Idempotency-Key` (a UUID) when the patient opens the booking
dialog and sends the same key on every retry from that dialog.

- **First request:** books the slot and answers **201**.
- **Same key, same slot again:** books nothing and answers **200** with the original
  appointment and the header `Idempotent-Replayed: true`. This also covers a double-click
  where both requests arrive together.
- **Same key, different slot:** `422 IDEMPOTENCY_KEY_REUSED`. That is a client bug, not a
  retry.

Keys are stored per patient (`UNIQUE (patient_id, idempotency_key)`), so one patient's key can
never collide with another's.

## Authentication, CORS and limits

- **Sign-in:** `POST /api/auth/login` returns a signed token (JWT, HS256) valid for 8 hours.
  Send it as `Authorization: Bearer <token>`. Passwords are stored as bcrypt hashes.
- **Roles** come from the token, and the API checks them on every request. The web app hides
  what a role can't use, but that is only convenience; the server is the authority.
- **CORS:** only the origins in `CORS_ORIGINS` may call the API from a browser. The allowed
  request headers are `Content-Type`, `Authorization` and `Idempotency-Key`, and
  `Idempotent-Replayed` is exposed to the page.
- **Login rate limit:** 10 attempts per minute per client address (`LOGIN_ATTEMPTS_PER_MINUTE`).
  Responses carry `x-ratelimit-limit`, `x-ratelimit-remaining` and `x-ratelimit-reset`; a 429
  also carries `retry-after`. Behind Render's proxies the client address is read from
  `X-Forwarded-For`, trusting only as many entries as the host adds (`TRUST_PROXY_HOPS`; see
  [deployment.md](deployment.md)).
- **Security headers** come from Helmet. The Swagger page at `/docs` uses its own stricter
  content security policy.
- **No pagination:** lists return everything that matches. That is fine for a five-week slot
  window and one clinic; see [delivery-notes.md](delivery-notes.md).
