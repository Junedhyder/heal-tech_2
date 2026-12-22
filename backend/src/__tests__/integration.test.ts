import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { evaluateMeasurementAlerts } from '../services/alertEngine.js';
import { runMissedReadingCheck } from '../services/reminderService.js';

const DEMO_PASSWORD = ['CareTrack', 'Demo', '2026!'].join('');

describe('CareTrack Full-Stack API Integration Tests (PostgreSQL)', () => {
  let patientToken = '';
  let patientId = '';
  let otherPatientToken = '';
  let clinicianToken = '';
  let isolatedPatientId = '';
  let bpDeviceId = '';
  let createdAlertId = '';
  let createdMeasurementId = '';
  let createdExternalId = '';

  beforeAll(async () => {
    // Health check must confirm PostgreSQL connection
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.data.database).toBe('connected');

    // Login demo patient (Aarav Sharma)
    const pLogin = await request(app).post('/api/auth/login').send({
      email: 'patient.demo@caretrack.local',
      password: DEMO_PASSWORD,
    });
    expect(pLogin.status).toBe(200);
    patientToken = pLogin.body.data.token;
    patientId = pLogin.body.data.user.patientProfile.id;

    // Login secondary patient (Meera Nair) for isolation checks
    const oLogin = await request(app).post('/api/auth/login').send({
      email: 'meera.nair@caretrack.local',
      password: DEMO_PASSWORD,
    });
    expect(oLogin.status).toBe(200);
    otherPatientToken = oLogin.body.data.token;

    // Login demo clinician (Dr. Maya Patel)
    const cLogin = await request(app).post('/api/auth/login').send({
      email: 'clinician.demo@caretrack.local',
      password: DEMO_PASSWORD,
    });
    expect(cLogin.status).toBe(200);
    clinicianToken = cLogin.body.data.token;

    // Lookup Elena Rossi (assigned ONLY to Dr. Chen)
    const elena = await prisma.patientProfile.findFirstOrThrow({
      where: { patientCode: 'CT-PT-1004' },
    });
    isolatedPatientId = elena.id;

    // Fetch Aarav's simulated BP device
    const devs = await request(app)
      .get('/api/devices')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(devs.status).toBe(200);
    bpDeviceId = devs.body.data.devices.find((d: any) => d.deviceType === 'BP_MONITOR').id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('rejects invalid login credentials with 401 and unauthenticated access to protected APIs', async () => {
    const bad = await request(app).post('/api/auth/login').send({
      email: 'patient.demo@caretrack.local',
      password: 'WrongPassword123',
    });
    expect(bad.status).toBe(401);
    expect(bad.body.success).toBe(false);

    const unauth = await request(app).get('/api/patient/dashboard');
    expect(unauth.status).toBe(401);
  });

  it('enforces role-based access control between patients and clinicians', async () => {
    // Patient cannot access clinician endpoints
    const forbiddenClinician = await request(app)
      .get('/api/clinician/patients')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(forbiddenClinician.status).toBe(403);

    // Clinician cannot access patient-only submission endpoint
    const forbiddenPatient = await request(app)
      .get('/api/patient/dashboard')
      .set('Authorization', `Bearer ${clinicianToken}`);
    expect(forbiddenPatient.status).toBe(403);
  });

  it('enforces strict patient data isolation and clinician assignment isolation', async () => {
    // Clinician Maya cannot access Elena Rossi (assigned only to Dr. Chen)
    const unauthorizedRecord = await request(app)
      .get(`/api/clinician/patients/${isolatedPatientId}`)
      .set('Authorization', `Bearer ${clinicianToken}`);
    expect(unauthorizedRecord.status).toBe(403);

    // Other patient cannot ingest reading under Aarav's patientId
    const crossPatientIngest = await request(app)
      .post('/api/devices/ingest')
      .set('Authorization', `Bearer ${otherPatientToken}`)
      .send({
        patientId,
        deviceId: bpDeviceId,
        measurementType: 'SYSTOLIC_BP',
        value: 120,
        unit: 'mmHg',
        externalReadingId: `ISO-BLOCK-${Date.now()}`,
      });
    expect(crossPatientIngest.status).toBe(403);
  });

  it('rejects invalid measurement values, incompatible units, and future timestamps', async () => {
    const badUnit = await request(app)
      .post('/api/patient/measurements')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ type: 'HEART_RATE', value: 75, unit: 'mg/dL' });
    expect(badUnit.status).toBe(400);

    const badValue = await request(app)
      .post('/api/patient/measurements')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ type: 'SYSTOLIC_BP', value: 500, unit: 'mmHg' });
    expect(badValue.status).toBe(400);

    const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const badTime = await request(app)
      .post('/api/patient/measurements')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ type: 'HEART_RATE', value: 72, unit: 'bpm', measuredAt: futureDate });
    expect(badTime.status).toBe(400);

    const badBpPair = await request(app)
      .post('/api/patient/measurements')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ mode: 'BP_PAIR', systolic: 80, diastolic: 120, unit: 'mmHg' });
    expect(badBpPair.status).toBe(400);
  });

  it('persists measurement, evaluates patient threshold, generates alert, and prevents duplicates', async () => {
    const submit = await request(app)
      .post('/api/patient/measurements')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        type: 'SYSTOLIC_BP',
        value: 152,
        unit: 'mmHg',
        sourceType: 'MANUAL',
        notes: 'Integration test elevated systolic reading',
      });

    expect(submit.status).toBe(201);
    expect(submit.body.data.measurement.value).toBe(152);
    expect(submit.body.data.measurement.isAbnormal).toBe(true);
    expect(submit.body.data.alertsCreated.length).toBeGreaterThanOrEqual(1);
    expect(submit.body.data.confirmationRequested).toBe(true);

    createdMeasurementId = submit.body.data.measurement.id;
    createdAlertId = submit.body.data.alertsCreated[0].id;

    // Re-running alert evaluation on the exact same measurement must NOT create duplicate alerts
    const rawMeasurement = await prisma.measurement.findUniqueOrThrow({
      where: { id: createdMeasurementId },
    });
    const reEval = await evaluateMeasurementAlerts(rawMeasurement);
    expect(reEval.createdAlerts.length).toBe(0);
  });

  it('supports patient confirmation workflow while preserving original reading value', async () => {
    // Meera cannot confirm Aarav's measurement
    const crossConfirm = await request(app)
      .post(`/api/patient/measurements/${createdMeasurementId}/confirm`)
      .set('Authorization', `Bearer ${otherPatientToken}`)
      .send({ action: 'CONFIRM' });
    expect(crossConfirm.status).toBe(403);

    const confirm = await request(app)
      .post(`/api/patient/measurements/${createdMeasurementId}/confirm`)
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ action: 'CONFIRM', note: 'Retook after resting; reading was accurate.' });

    expect(confirm.status).toBe(200);
    expect(confirm.body.data.measurement.value).toBe(152);
    expect(confirm.body.data.measurement.status).toBe('CONFIRMED');
  });

  it('allows clinician to acknowledge, review, close alert, and add follow-up note with audit trail', async () => {
    const ack = await request(app)
      .post(`/api/clinician/alerts/${createdAlertId}/acknowledge`)
      .set('Authorization', `Bearer ${clinicianToken}`)
      .send({ note: 'Acknowledged during integration test' });
    expect(ack.status).toBe(200);
    expect(ack.body.data.alert.status).toBe('ACKNOWLEDGED');

    const rev = await request(app)
      .post(`/api/clinician/alerts/${createdAlertId}/review`)
      .set('Authorization', `Bearer ${clinicianToken}`)
      .send({});
    expect(rev.status).toBe(200);
    expect(rev.body.data.alert.status).toBe('REVIEWED');

    const note = await request(app)
      .post(`/api/clinician/patients/${patientId}/notes`)
      .set('Authorization', `Bearer ${clinicianToken}`)
      .send({
        alertId: createdAlertId,
        category: 'FOLLOW_UP',
        content: 'Synthetic test follow-up note logged.',
      });
    expect(note.status).toBe(201);

    const close = await request(app)
      .post(`/api/clinician/alerts/${createdAlertId}/close`)
      .set('Authorization', `Bearer ${clinicianToken}`)
      .send({ note: 'Closed after review' });
    expect(close.status).toBe(200);
    expect(close.body.data.alert.status).toBe('CLOSED');

    const audit = await request(app)
      .get(`/api/clinician/alerts/${createdAlertId}/audit`)
      .set('Authorization', `Bearer ${clinicianToken}`);
    expect(audit.status).toBe(200);
    expect(audit.body.data.logs.length).toBeGreaterThanOrEqual(3);
  });

  it('ingests simulated device readings and blocks duplicate externalReadingId', async () => {
    createdExternalId = `INT-SIM-EXT-${Date.now()}`;

    const first = await request(app)
      .post('/api/devices/ingest')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        patientId,
        deviceId: bpDeviceId,
        measurementType: 'SYSTOLIC_BP',
        value: 125,
        unit: 'mmHg',
        sourceType: 'SIMULATED_DEVICE',
        externalReadingId: createdExternalId,
      });
    expect(first.status).toBe(201);
    expect(first.body.data.label).toBe('DEMO DEVICE DATA');
    expect(first.body.data.measurement.sourceType).toBe('SIMULATED_DEVICE');

    // Exact same externalReadingId must be rejected with 409 Conflict
    const dup = await request(app)
      .post('/api/devices/ingest')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        patientId,
        deviceId: bpDeviceId,
        measurementType: 'SYSTOLIC_BP',
        value: 125,
        unit: 'mmHg',
        sourceType: 'SIMULATED_DEVICE',
        externalReadingId: createdExternalId,
      });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_READING');
  });

  it('tracks missing measurements separately as reminders without generating clinical alerts', async () => {
    const remRes = await request(app)
      .get('/api/reminders')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(remRes.status).toBe(200);

    // Aarav intentionally has NO SpO2 reading in seed data
    const spo2Reminder = remRes.body.data.reminders.find(
      (r: any) => r.measurementType === 'OXYGEN_SATURATION'
    );
    expect(spo2Reminder).toBeDefined();
    expect(spo2Reminder.lastMeasurementAt).toBeNull();
    expect(spo2Reminder.dataState.code).toBe('NO_MEASUREMENT');

    // No clinical alert should exist for missing SpO2
    const spo2Alerts = await prisma.alert.findMany({
      where: { patientId, measurementType: 'OXYGEN_SATURATION' },
    });
    expect(spo2Alerts.length).toBe(0);
  });

  it('returns safe 404 JSON for unknown endpoints', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('persists user language preference (English/Telugu) and rejects unsupported languages', async () => {
    const patchTe = await request(app)
      .patch('/api/auth/language')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ language: 'te' });
    expect(patchTe.status).toBe(200);
    expect(patchTe.body.data.preferredLanguage).toBe('te');

    const patchHi = await request(app)
      .patch('/api/auth/language')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ language: 'hi' });
    expect(patchHi.status).toBe(400);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.preferredLanguage).toBe('te');

    // Restore English
    await request(app)
      .patch('/api/auth/language')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ language: 'en' });
  });

  it('supports clinician patient search, assignment, duplicate prevention, and inactive reactivation', async () => {
    // Register a fresh patient for full workflow verification
    const uniqueEmail = `assign.test.${Date.now()}@caretrack.local`;
    const reg = await request(app).post('/api/auth/register').send({
      email: uniqueEmail,
      password: 'SafePassword123!',
      fullName: 'Vikram AssignTest',
      role: 'PATIENT',
      primaryCondition: 'Hypertension',
    });
    expect(reg.status).toBe(201);
    const newPatientId = reg.body.data.user.patientProfile.id;
    const newPatientCode = reg.body.data.user.patientProfile.patientCode;

    // Remove auto-assignment to test fresh unassigned state
    await prisma.patientClinicianAssignment.deleteMany({ where: { patientId: newPatientId } });

    // Patient cannot call clinician search or assign
    const forbidden = await request(app)
      .get('/api/clinician/patients/search?search=Vikram')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(forbidden.status).toBe(403);

    // Clinician searches by name, email, and patient code
    const byName = await request(app)
      .get('/api/clinician/patients/search?search=Vikram')
      .set('Authorization', `Bearer ${clinicianToken}`);
    expect(byName.status).toBe(200);
    expect(byName.body.data.patients.some((p: any) => p.id === newPatientId && !p.isAssigned)).toBe(true);

    const byCode = await request(app)
      .get(`/api/clinician/patients/search?search=${encodeURIComponent(newPatientCode)}`)
      .set('Authorization', `Bearer ${clinicianToken}`);
    expect(byCode.body.data.patients.some((p: any) => p.id === newPatientId)).toBe(true);

    const byEmail = await request(app)
      .get(`/api/clinician/patients/search?search=${encodeURIComponent(uniqueEmail)}`)
      .set('Authorization', `Bearer ${clinicianToken}`);
    expect(byEmail.body.data.patients.some((p: any) => p.id === newPatientId)).toBe(true);

    // Assign patient
    const assign = await request(app)
      .post('/api/clinician/patients/assign')
      .set('Authorization', `Bearer ${clinicianToken}`)
      .send({ patientId: newPatientId });
    expect(assign.status).toBe(201);
    expect(assign.body.data.reactivated).toBe(false);

    // Duplicate active assignment must return 409
    const dup = await request(app)
      .post('/api/clinician/patients/assign')
      .set('Authorization', `Bearer ${clinicianToken}`)
      .send({ patientId: newPatientId });
    expect(dup.status).toBe(409);

    // Patient now appears in clinician dashboard patient list
    const listAfter = await request(app)
      .get('/api/clinician/patients')
      .set('Authorization', `Bearer ${clinicianToken}`);
    expect(listAfter.body.data.patients.some((p: any) => p.id === newPatientId)).toBe(true);

    // Deactivate assignment and verify safe reactivation
    await prisma.patientClinicianAssignment.updateMany({
      where: { patientId: newPatientId },
      data: { active: false },
    });

    const reactivate = await request(app)
      .post('/api/clinician/patients/assign')
      .set('Authorization', `Bearer ${clinicianToken}`)
      .send({ patientId: newPatientId });
    expect(reactivate.status).toBe(200);
    expect(reactivate.body.data.reactivated).toBe(true);

    // Clean up temporary test user
    await prisma.auditLog.deleteMany({ where: { entityId: reactivate.body.data.assignment.id } });
    await prisma.user.delete({ where: { email: uniqueEmail } });
  });

  it('runs missed-reading reminder cycle (1st -> 2nd -> MISSED_READING escalation -> cancel on submit) and demo call logging', async () => {
    // Configure an overdue WEIGHT reminder with short delays for Aarav
    const pastDue = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();
    const cfg = await request(app)
      .put('/api/reminders/schedule')
      .set('Authorization', `Bearer ${clinicianToken}`)
      .send({
        patientId,
        measurementType: 'WEIGHT',
        expectedFrequencyHours: 24,
        scheduledTime: '08:00',
        firstReminderDelayMinutes: 10,
        secondReminderDelayMinutes: 15,
        escalationDelayMinutes: 15,
        dueAt: pastDue,
        isScheduleEnabled: true,
      });
    expect(cfg.status).toBe(200);
    const reminderId = cfg.body.data.reminder.id;

    // Switch Aarav temporarily to Telugu to verify localized reminder & email templates
    await request(app)
      .patch('/api/auth/language')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ language: 'te' });

    // 1st check triggers 1st reminder (in-app + DEMO_MODE email in Telugu)
    const r1 = await runMissedReadingCheck(new Date(), patientId);
    expect(r1.firstRemindersSent).toBeGreaterThanOrEqual(1);
    expect(r1.emailsProcessed).toBeGreaterThanOrEqual(1);

    // Patient acknowledges the in-app notification
    const patientNotifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(patientNotifs.status).toBe(200);
    const firstNotif = patientNotifs.body.data.notifications.find(
      (n: any) => n.reminderId === reminderId && n.type === 'REMINDER_FIRST'
    );
    expect(firstNotif).toBeDefined();
    expect(firstNotif.title).toContain('రిమైండర్');

    const ackRes = await request(app)
      .post(`/api/notifications/${firstNotif.id}/acknowledge`)
      .set('Authorization', `Bearer ${patientToken}`);
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.notification.acknowledgedAt).toBeTruthy();

    // Check email delivery log reflects DEMO_MODE truthfully (never falsely SENT)
    const emailRes = await request(app)
      .get('/api/notifications/emails')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(emailRes.status).toBe(200);
    expect(emailRes.body.data.emailMode).toBe('demo');
    const firstEmail = emailRes.body.data.emailLogs.find(
      (e: any) => e.reminderId === reminderId && e.templateType === 'REMINDER_FIRST'
    );
    expect(firstEmail).toBeDefined();
    expect(firstEmail.status).toBe('DEMO_MODE');
    expect(firstEmail.language).toBe('te');

    // Immediate re-check does NOT duplicate 1st reminder
    const r1Dup = await runMissedReadingCheck(new Date(), patientId);
    expect(r1Dup.firstRemindersSent).toBe(0);

    // Advance simulated clock by +20 minutes -> triggers 2nd reminder
    const t2 = new Date(Date.now() + 20 * 60 * 1000);
    const r2 = await runMissedReadingCheck(t2, patientId);
    expect(r2.secondRemindersSent).toBeGreaterThanOrEqual(1);

    // Advance simulated clock by +45 minutes -> escalates to MISSED_READING clinician alert + clinician email
    const t3 = new Date(Date.now() + 45 * 60 * 1000);
    const r3 = await runMissedReadingCheck(t3, patientId);
    expect(r3.escalationsCreated).toBeGreaterThanOrEqual(1);

    // Restore Aarav's language to English
    await request(app)
      .patch('/api/auth/language')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ language: 'en' });

    // Re-running does NOT duplicate MISSED_READING alert
    const r3Dup = await runMissedReadingCheck(t3, patientId);
    expect(r3Dup.escalationsCreated).toBe(0);

    const missedAlerts = await prisma.alert.findMany({
      where: { patientId, reminderId, alertType: 'MISSED_READING' },
    });
    expect(missedAlerts.length).toBe(1);
    expect(missedAlerts[0].measurementId).toBeNull();

    // Clinician records a safe DEMO follow-up call
    const callRes = await request(app)
      .post(`/api/clinician/patients/${patientId}/follow-up-calls`)
      .set('Authorization', `Bearer ${clinicianToken}`)
      .send({
        alertId: missedAlerts[0].id,
        outcome: 'COMPLETED',
        note: 'Reached patient; advised to submit weight reading.',
      });
    expect(callRes.status).toBe(201);
    expect(callRes.body.data.callRecord.realCallPlaced).toBe(false);
    expect(callRes.body.data.note.category).toBe('CALL_FOLLOW_UP');
    expect(callRes.body.data.note.callOutcome).toBe('COMPLETED');

    // Submitting a WEIGHT reading cancels pending reminders & resets attempts
    const submitWeight = await request(app)
      .post('/api/patient/measurements')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ type: 'WEIGHT', value: 76.1, unit: 'kg', sourceType: 'MANUAL' });
    expect(submitWeight.status).toBe(201);

    const refreshedReminder = await prisma.reminder.findUniqueOrThrow({ where: { id: reminderId } });
    expect(refreshedReminder.reminderAttempts).toBe(0);
    expect(refreshedReminder.status).toBe('SUBMITTED');
  });

  it('does not auto-create default reminders; only shows doctor-assigned reminders and supports removal', async () => {
    const email = `rem.assign.${Date.now()}@caretrack.local`;
    const reg = await request(app).post('/api/auth/register').send({
      email,
      password: 'SafePassword123!',
      fullName: 'Neha ReminderTest',
      role: 'PATIENT',
      primaryCondition: 'Type 2 Diabetes',
    });
    expect(reg.status).toBe(201);
    const newPatientToken = reg.body.data.token;
    const newPatientId = reg.body.data.user.patientProfile.id;

    // Newly registered patient must have ZERO default reminders
    const beforeAssign = await request(app)
      .get('/api/reminders')
      .set('Authorization', `Bearer ${newPatientToken}`);
    expect(beforeAssign.status).toBe(200);
    expect(beforeAssign.body.data.reminders.length).toBe(0);

    // Ensure assigned to demo clinician (Dr. Maya Patel)
    await prisma.patientClinicianAssignment.deleteMany({ where: { patientId: newPatientId } });
    const assignPat = await request(app)
      .post('/api/clinician/patients/assign')
      .set('Authorization', `Bearer ${clinicianToken}`)
      .send({ patientId: newPatientId });
    expect(assignPat.status).toBe(201);

    // Doctor assigns ONLY BLOOD_GLUCOSE reminder
    const assignRem = await request(app)
      .put('/api/reminders/schedule')
      .set('Authorization', `Bearer ${clinicianToken}`)
      .send({
        patientId: newPatientId,
        measurementType: 'BLOOD_GLUCOSE',
        expectedFrequencyHours: 24,
        scheduledTime: '08:00',
        firstReminderDelayMinutes: 30,
        secondReminderDelayMinutes: 60,
        escalationDelayMinutes: 60,
        isScheduleEnabled: true,
      });
    expect(assignRem.status).toBe(201);
    expect(assignRem.body.data.reminder.assignedByClinician.user.fullName).toBe('Dr. Maya Patel');
    const createdReminderId = assignRem.body.data.reminder.id;

    // Patient now sees ONLY that 1 doctor-assigned reminder
    const afterAssign = await request(app)
      .get('/api/reminders')
      .set('Authorization', `Bearer ${newPatientToken}`);
    expect(afterAssign.status).toBe(200);
    expect(afterAssign.body.data.reminders.length).toBe(1);
    expect(afterAssign.body.data.reminders[0].measurementType).toBe('BLOOD_GLUCOSE');
    expect(afterAssign.body.data.reminders[0].assignedByClinician.user.fullName).toBe('Dr. Maya Patel');

    // Patient cannot delete clinician-assigned reminder
    const forbiddenDel = await request(app)
      .delete(`/api/reminders/${createdReminderId}`)
      .set('Authorization', `Bearer ${newPatientToken}`);
    expect(forbiddenDel.status).toBe(403);

    // Clinician removes reminder
    const delRes = await request(app)
      .delete(`/api/reminders/${createdReminderId}`)
      .set('Authorization', `Bearer ${clinicianToken}`);
    expect(delRes.status).toBe(200);

    const afterDel = await request(app)
      .get('/api/reminders')
      .set('Authorization', `Bearer ${newPatientToken}`);
    expect(afterDel.body.data.reminders.length).toBe(0);

    // Clean up temp user
    await prisma.auditLog.deleteMany({
      where: { entityId: { in: [createdReminderId, assignPat.body.data.assignment.id] } },
    });
    await prisma.user.delete({ where: { email } });
  });
});
