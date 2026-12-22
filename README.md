# CareTrack – Remote Patient Monitoring for Chronic Conditions

> **Demonstration Disclaimer:** CareTrack is a college exhibition / hackathon full-stack prototype designed to support continuity of care, measurement logging, trend visibility, and follow-up coordination. It does **not** diagnose diseases, prescribe medication, or replace clinical assessment. All seeded patient accounts, readings, devices, and thresholds are **synthetic demonstration data**.

## 1. Problem Statement

People managing chronic conditions such as diabetes, hypertension, and heart-related conditions often record measurements inconsistently across notebooks or isolated apps. Care teams lack a unified, structured view that separates manual entries from device readings, tracks overdue measurements honestly (without treating missing data as zero), verifies unusual values without overwriting history, and provides an auditable threshold-based follow-up workflow.

## 2. Proposed Solution

**CareTrack** delivers a full-stack remote patient monitoring platform built with React, TypeScript, Express, Prisma ORM, and PostgreSQL. It connects two strictly separated role workspaces:

- **Patient Portal** for recording readings, viewing longitudinal trends, receiving reminders for missing logs, confirming flagged values, and testing simulated device ingestion.
- **Clinician Dashboard** for managing assigned patients, configuring patient-specific monitoring thresholds, reviewing and transitioning alerts with an immutable audit trail, requesting reading verification, monitoring overdue entries, and documenting follow-up notes.

## 3. Main Features

- Real JWT-based authentication (HttpOnly cookie + Bearer token support) with `bcryptjs` password hashing.
- Strict backend Role-Based Access Control (RBAC) with **patient ownership** and **clinician assignment isolation**.
- Health measurement logging (Systolic BP, Diastolic BP, Combined BP Pair, Blood Glucose, Heart Rate, Weight, SpO2) with backend unit conversion (`mmol/L` → `mg/dL`, `lb` → `kg`) and sanity validation.
- Patient-specific clinician-configured threshold management (no hardcoded universal threshold).
- Real backend Alert Management Engine with statuses (`NEW`, `AWAITING_CONFIRMATION`, `ACKNOWLEDGED`, `REVIEWED`, `CLOSED`), duplicate-alert prevention (`@@unique([measurementId, thresholdId])`), and full `AuditLog` tracking.
- Reading Confirmation workflow preserving original measurement values untouched.
- Separate Missing Data & Reminder workflow (never treats missing values as zero or normal, never raises clinical alerts for missing logs).
- Integration-ready Device Ingestion API (`POST /api/devices/ingest`) with simulated devices clearly labelled `DEMO DEVICE DATA` and duplicate `externalReadingId` protection.
- Interactive Recharts trend visualisations (Daily / Weekly / Monthly, date range filters, threshold lines, source tooltips, empty states).
- Rate limiting, Helmet headers, CORS controls, Zod request validation, and centralised safe error handling.

## 4. Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, Recharts, React Router v6, Lucide React |
| **Backend** | Node.js, Express.js, TypeScript, REST API, Zod, JWT, bcryptjs, Helmet, express-rate-limit |
| **Database** | PostgreSQL 16, Prisma ORM |
| **Testing & Quality** | Vitest, Supertest, React Testing Library, ESLint, Prettier |
| **Deployment Ready** | Docker Compose (local Postgres), Vercel-ready frontend, Render/Node-ready backend |

## 5. System Architecture

```mermaid
flowchart LR
  subgraph Client["Frontend (React + TypeScript + Vite)"]
    P["Patient Portal"]
    C["Clinician Dashboard"]
    CH["Recharts Trends"]
  end

  subgraph API["Backend (Express + TypeScript)"]
    MW["Auth, RBAC, Rate Limit, Helmet, Zod"]
    MS["Measurement Service"]
    AE["Alert Engine"]
    RS["Reminder Service"]
    TS["Trend Service"]
    DI["Device Ingestion API"]
  end

  subgraph DB["PostgreSQL + Prisma ORM"]
    PG[("Users, Profiles, Measurements,\nThresholds, Alerts, Confirmations,\nDevices, Reminders, FollowUpNotes, AuditLogs")]
  end

  SIM["Simulated Device Mode\n(DEMO DEVICE DATA)"]

  P --> MW
  C --> MW
  CH --> MW
  SIM --> DI
  DI --> MS
  MW --> MS
  MW --> TS
  MW --> RS
  MS --> AE
  MS --> RS
  MS --> PG
  AE --> PG
  RS --> PG
  TS --> PG
```

## 6. Repository Structure

```text
caretrack-remote-patient-monitoring/
  frontend/
    src/
      components/
        charts/TrendCharts.tsx
        layout/DashboardLayout.tsx
        ui/Badge.tsx
        ui/Common.tsx
      context/AuthContext.tsx
      lib/api.ts
      lib/utils.ts
      pages/
        LandingPage.tsx
        LoginPage.tsx
        RegisterPage.tsx
        patient/
        clinician/
      types/index.ts
      __tests__/
  backend/
    src/
      config/env.ts
      db/seed.ts
      lib/
      middleware/
      routes/
      services/
      app.ts
      server.ts
      __tests__/
  prisma/
    schema.prisma
  docs/
    API.md
    DATABASE.md
  screenshots/
  .env.example
  .gitignore
  docker-compose.yml
  LICENSE
  README.md
```

## 7. Database Schema Overview

See [docs/DATABASE.md](docs/DATABASE.md) for full model documentation. Key Prisma models:

- `User`, `PatientProfile`, `ClinicianProfile`, `PatientClinicianAssignment`
- `Device`, `Measurement`, `Threshold`, `Alert`
- `MeasurementConfirmation`, `FollowUpNote`, `AuditLog`, `Reminder`

## 8. API Documentation

See [docs/API.md](docs/API.md) for complete endpoint specs, HTTP status codes, and example payloads.

## 9. Installation & Local Setup

### Prerequisites
- Node.js `>= 20.x`
- npm
- PostgreSQL 14+ (or Docker to run `docker-compose.yml`)

### Step 1: Clone and configure environment
```bash
git clone <your-repo-url>
cd caretrack-remote-patient-monitoring
cp .env.example .env
```
Update `DATABASE_URL`, `JWT_SECRET`, and `CORS_ORIGIN` in `.env`.

### Step 2: Start PostgreSQL
With Docker:
```bash
docker compose up -d
```
Or **without Docker** (uses the included `embedded-postgres` dev helper):
```bash
npm run db:local --prefix backend
```
Or point `DATABASE_URL` in `.env` to any local/hosted PostgreSQL instance.

### Step 3: Install dependencies
```bash
npm run install:all
```

### Step 4: Generate Prisma client, push/migrate schema, and seed synthetic demo data
```bash
npm run db:generate
npm run db:push
npm run db:seed
```
For production migrations:
```bash
npm run db:migrate --prefix backend
```

### Step 5: Start backend and frontend
In terminal 1:
```bash
npm run dev:backend
```
In terminal 2:
```bash
npm run dev:frontend
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000`
- Health Check: `http://localhost:4000/api/health`

## 10. Demo Account Instructions (Local Exhibition Only)

> These synthetic accounts are created by `npm run db:seed` for local demonstration and judging. Change or disable them in production.

| Role | Email | Password | Notes |
| --- | --- | --- | --- |
| **Demo Patient** | `patient.demo@caretrack.local` | `CareTrackDemo2026!` | Aarav Sharma (`CT-PT-1001`) — 14 days synthetic readings, simulated devices, 1 pending confirmation, missing SpO2 |
| **Demo Clinician** | `clinician.demo@caretrack.local` | `CareTrackDemo2026!` | Dr. Maya Patel (`CT-CL-2001`) — assigned 3 demo patients (cannot access Elena Rossi) |
| **Secondary Patient** | `meera.nair@caretrack.local` | `CareTrackDemo2026!` | Meera Nair (`CT-PT-1002`) — assigned to Dr. Patel |
| **Isolated Patient** | `elena.rossi@caretrack.local` | `CareTrackDemo2026!` | Elena Rossi (`CT-PT-1004`) — assigned only to Dr. Daniel Chen |

### Suggested Judge Demo Flow
1. Log in as **Demo Patient** (`patient.demo@caretrack.local`).
2. Confirm or inspect the pending blood pressure verification banner.
3. Submit a BP reading of `148 / 92 mmHg` under **Log Measurement** — watch the backend generate a threshold alert.
4. Visit **History & Trends** to view the new reading on the Recharts graphs.
5. Visit **Reminders & Devices** to push a `DEMO DEVICE DATA` reading and test duplicate reading-ID rejection.
6. Sign out and log in as **Demo Clinician** (`clinician.demo@caretrack.local`).
7. Open **Alert Management**, acknowledge and mark the new alert reviewed, and inspect the **Audit Trail**.
8. Configure a patient-specific rule in **Thresholds** and inspect overdue logs in **Missing Data**.

## 11. Running Tests & Builds

```bash
npm run test:backend
npm run test:frontend
npm run build
```

## 12. Deployment Notes

- **Frontend (Vercel):** Set root directory to `frontend`, build command `npm run build`, output directory `dist`, and `VITE_API_URL=https://<your-backend-url>/api`.
- **Backend (Render / Railway):** Set root directory to `backend`, build command `npm run db:generate && npm run build`, start command `npm start`, and configure `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGIN`, `COOKIE_SECURE=true`, `NODE_ENV=production`.
- **Database:** Any managed PostgreSQL 14+ service (Neon, Supabase, Render Postgres, RDS).

## 13. Limitations

- Hardware integration is implemented via a clearly labelled **simulated device mode** (`DEMO DEVICE DATA`); no physical Bluetooth/USB medical devices are connected.
- Reminder delivery is tracked in-app rather than via external SMS/email providers.
- Not HIPAA/GDPR certified for production clinical deployment; intended strictly as an educational/hackathon demonstration using synthetic data.

## 14. Future Improvements

- Real wearable/BLE/FHIR device connectors with OAuth2 vendor callbacks.
- Optional email/SMS notification adapter for patient reminders and care-team escalations.
- Exportable PDF/CSV clinical summary reports.
- Multi-clinician care-team escalations and shift handover workflows.

## License

MIT License — see [LICENSE](LICENSE).
