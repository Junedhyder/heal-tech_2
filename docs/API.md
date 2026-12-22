# CareTrack REST API Documentation

Base URL (local): `http://localhost:4000/api`

All responses follow a consistent JSON envelope:

```json
{ "success": true, "data": { ... } }
```

Errors:

```json
{ "success": false, "error": { "message": "...", "code": "..." } }
```

Authentication uses an HttpOnly JWT cookie (`caretrack_token`) **or** `Authorization: Bearer <token>`.

## Health

- `GET /api/health` — Checks Express server and PostgreSQL connectivity.

## Auth

- `POST /api/auth/register` — Register a `PATIENT` or `CLINICIAN` account.
- `POST /api/auth/login` — Authenticate and receive JWT cookie + token.
- `POST /api/auth/logout` — Clear authentication cookie.
- `GET /api/auth/me` — Return the authenticated user profile.

## Patient Endpoints (`role: PATIENT`)

- `GET /api/patient/profile` — Get patient profile and assigned clinician.
- `PATCH /api/patient/profile` — Update basic contact/emergency profile info.
- `GET /api/patient/dashboard` — KPI summary, latest readings by type, pending confirmations, reminders, recent alerts.
- `POST /api/patient/measurements` — Submit single reading or combined `mode: "BP_PAIR"` reading. Evaluates active thresholds and updates reminders.
- `GET /api/patient/measurements?type=&source=&from=&to=&limit=` — Measurement history with source, alert, and confirmation state.
- `GET /api/patient/trends?granularity=daily|weekly|monthly&from=&to=` — Trend series for Recharts.
- `GET /api/patient/alerts` — Personal threshold alert history.
- `GET /api/patient/confirmations` — Pending and past verification requests.
- `POST /api/patient/measurements/:measurementId/confirm` — `{ action: "CONFIRM" | "REPORT_INCORRECT", note?: string }`. Original value is never overwritten.

## Clinician Endpoints (`role: CLINICIAN`)

Every patient-scoped endpoint enforces `PatientClinicianAssignment` checks.

- `GET /api/clinician/overview` — Caseload stats, recent measurements, recent alerts, audit logs.
- `GET /api/clinician/patients?search=&condition=&status=` — Assigned patient list.
- `GET /api/clinician/patients/:patientId` — Full patient profile, measurements, thresholds, alerts, notes, devices, reminders.
- `GET /api/clinician/patients/:patientId/measurements` — Measurement history.
- `GET /api/clinician/patients/:patientId/trends?granularity=&from=&to=` — Longitudinal trend data.
- `GET /api/clinician/patients/:patientId/thresholds` — Configured threshold rules.
- `PUT /api/clinician/patients/:patientId/thresholds` — Create or update a patient-specific threshold rule.
- `GET /api/clinician/alerts?status=&priority=&patientId=` — Filtered alert queue.
- `GET /api/clinician/alerts/:alertId/audit` — Audit log entries for an alert and linked measurement.
- `POST /api/clinician/alerts/:alertId/acknowledge` — Transition alert to `ACKNOWLEDGED`.
- `POST /api/clinician/alerts/:alertId/review` — Transition alert to `REVIEWED`.
- `POST /api/clinician/alerts/:alertId/close` — Transition alert to `CLOSED`.
- `POST /api/clinician/patients/:patientId/request-confirmation` — Create a pending confirmation request for a measurement.
- `GET /api/clinician/patients/:patientId/notes` — List follow-up notes.
- `POST /api/clinician/patients/:patientId/notes` — Add a follow-up note.

## Device Integration Endpoints (Authenticated)

- `GET /api/devices` — List simulated/registered devices scoped by user access.
- `POST /api/devices/register` — Register a simulated monitoring device.
- `POST /api/devices/ingest` — Ingest a device reading with duplicate `externalReadingId` protection (`409 DUPLICATE_READING`).
- `GET /api/devices/:deviceId/status` — Device sync status and recent ingested readings.

## Reminders Endpoints (Authenticated)

- `GET /api/reminders` — Missing, overdue, pending, awaiting confirmation, and submitted tracking (separate from clinical alerts).
- `PATCH /api/reminders/:reminderId` — Update expected frequency, dismiss, or mark reminder sent.
