# CareTrack Database Schema Guide

Database engine: **PostgreSQL** managed via **Prisma ORM** (`prisma/schema.prisma`).

## Models

| Model | Purpose | Key Constraints & Indexes |
| --- | --- | --- |
| `User` | Core authentication account (`PATIENT` or `CLINICIAN`). | Unique `email`, indexed `role`, `isDemo`. |
| `PatientProfile` | Patient metadata (`patientCode`, conditions, contact info). | Unique `userId`, unique `patientCode`. |
| `ClinicianProfile` | Clinician metadata (`clinicianCode`, specialty, department). | Unique `userId`, unique `clinicianCode`. |
| `PatientClinicianAssignment` | Maps patients to authorised clinicians for strict RBAC isolation. | Unique `(patientId, clinicianId)`. |
| `Device` | Registered monitoring devices (`isSimulated` flags demo units). | Unique `deviceCode`. |
| `Measurement` | Stored health readings with source (`MANUAL` / `DEVICE` / `SIMULATED_DEVICE`). | Unique nullable `externalReadingId` (duplicate ingestion guard), indexed `(patientId, type, measuredAt)`. |
| `Threshold` | Patient-specific clinician-configured boundaries. | Unique `(patientId, measurementType)`. |
| `Alert` | Threshold-crossing notifications with lifecycle status & actors. | Unique `(measurementId, thresholdId)` (duplicate alert guard). |
| `MeasurementConfirmation` | Verification requests & patient responses; original reading stays intact. | Indexed `(measurementId, status)`. |
| `FollowUpNote` | Clinician follow-up and outreach notes. | Indexed `(patientId, createdAt)`. |
| `AuditLog` | Immutable trail of alert, threshold, confirmation, reminder, device & auth actions. | Indexed `(entityType, entityId)`, `createdAt`. |
| `Reminder` | Tracks missing/overdue expected measurements separately from alerts. | Unique `(patientId, measurementType)`. |
