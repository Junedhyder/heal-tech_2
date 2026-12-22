import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient, MeasurementType, MeasurementSource } from '@prisma/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const prisma = new PrismaClient();

function resolveSeedPassword(): string {
  const fromEnv = process.env.DEMO_SEED_PASSWORD;
  if (fromEnv && fromEnv.length >= 8) {
    return fromEnv;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Set DEMO_SEED_PASSWORD (at least 8 characters) in your environment when seeding in production.');
  }
  throw new Error('Set DEMO_SEED_PASSWORD (at least 8 characters) in your .env file.');
}

// Never returns a future time
function daysAgo(days: number, hour = 8, minute = 30): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(hour, minute, 0, 0);
  const now = new Date();
  return d > now ? now : d;
}

const demoEmails = [
  'clinician.demo@caretrack.local',
  'dr.chen@caretrack.local',
  'patient.demo@caretrack.local',
  'meera.nair@caretrack.local',
  'rohan.verma@caretrack.local',
  'elena.rossi@caretrack.local',
  'kavya.singh@caretrack.local',
];

// Delete child records first, then parents, so the seed can be run again
async function cleanDemoData() {
  const users = await prisma.user.findMany({
    where: { email: { in: demoEmails } },
    include: { patientProfile: true, clinicianProfile: true },
  });
  const userIds = users.map((u) => u.id);
  const patientIds = users.flatMap((u) => (u.patientProfile ? [u.patientProfile.id] : []));
  const clinicianIds = users.flatMap((u) => (u.clinicianProfile ? [u.clinicianProfile.id] : []));
  const byPatient = { patientId: { in: patientIds } };

  await prisma.auditLog.deleteMany({ where: { actor: { id: { in: userIds } } } });
  await prisma.emailNotificationLog.deleteMany({
    where: {
      OR: [{ userId: { in: userIds } }, { patientId: { in: patientIds } }],
    },
  });
  await prisma.inAppNotification.deleteMany({
    where: {
      OR: [{ userId: { in: userIds } }, { patientId: { in: patientIds } }],
    },
  });
  await prisma.followUpNote.deleteMany({ where: byPatient });
  await prisma.measurementConfirmation.deleteMany({
    where: { measurement: { patientId: { in: patientIds } } },
  });
  await prisma.alert.deleteMany({ where: byPatient });
  await prisma.reminder.deleteMany({ where: byPatient });
  await prisma.measurement.deleteMany({ where: byPatient });
  await prisma.threshold.deleteMany({ where: byPatient });
  await prisma.device.deleteMany({ where: byPatient });
  await prisma.patientClinicianAssignment.deleteMany({ where: byPatient });
  await prisma.patientProfile.deleteMany({ where: { id: { in: patientIds } } });
  await prisma.clinicianProfile.deleteMany({ where: { id: { in: clinicianIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

async function seed() {
  console.log('Seeding CareTrack synthetic demonstration database...');

  // Imported here so that .env is already loaded
  const { hashPassword } = await import('../lib/auth.js');
  const { evaluateMeasurementAlerts } = await import('../services/alertEngine.js');
  const { syncPatientReminders } = await import('../services/reminderService.js');

  const passwordHash = await hashPassword(resolveSeedPassword());
  await cleanDemoData();

  // 1. Clinicians
  async function createClinician(
    email: string, fullName: string, phone: string, code: string,
    specialty: string, department: string, license: string,
  ) {
    const user = await prisma.user.create({
      data: {
        email, passwordHash, fullName, phone, role: 'CLINICIAN', isDemo: true,
        clinicianProfile: {
          create: { clinicianCode: code, specialty, department, title: 'Dr.', licenseNumber: license },
        },
      },
      include: { clinicianProfile: true },
    });
    return user.clinicianProfile!;
  }

  const mayaProfile = await createClinician('clinician.demo@caretrack.local', 'Dr. Maya Patel', '+1-555-0101',
    'CT-CL-2001', 'Cardiology & Chronic Care', 'Remote Monitoring Unit', 'DEMO-MD-2001');
  const chenProfile = await createClinician('dr.chen@caretrack.local', 'Dr. Daniel Chen', '+1-555-0102',
    'CT-CL-2002', 'Internal Medicine', 'Outpatient Clinic B', 'DEMO-MD-2002');

  // 2. Patients
  async function createPatient(
    email: string, fullName: string, phone: string,
    profile: {
      patientCode: string; dateOfBirth: Date; sex: string; primaryCondition: string;
      conditions: string[]; address: string; emergencyContact: string; monitoringPlanNotes: string;
    },
  ) {
    const user = await prisma.user.create({
      data: {
        email, passwordHash, fullName, phone, role: 'PATIENT', isDemo: true,
        patientProfile: { create: profile },
      },
      include: { patientProfile: true },
    });
    return { userId: user.id, id: user.patientProfile!.id };
  }

  const aarav = await createPatient('patient.demo@caretrack.local', 'Aarav Sharma', '+1-555-0201', {
    patientCode: 'CT-PT-1001', dateOfBirth: new Date('1978-04-14T00:00:00.000Z'), sex: 'Male',
    primaryCondition: 'Hypertension & Type 2 Diabetes', conditions: ['Hypertension', 'Type 2 Diabetes'],
    address: '42 Demo Park Avenue (Synthetic)', emergencyContact: 'Priya Sharma — +1-555-0299',
    monitoringPlanNotes: 'SYNTHETIC DEMO PLAN: Log daily blood pressure, blood glucose, and resting heart rate. Demo thresholds are not clinical advice.',
  });
  const meera = await createPatient('meera.nair@caretrack.local', 'Meera Nair', '+1-555-0202', {
    patientCode: 'CT-PT-1002', dateOfBirth: new Date('1966-11-03T00:00:00.000Z'), sex: 'Female',
    primaryCondition: 'Chronic Heart Failure', conditions: ['Chronic Heart Failure', 'Hypertension'],
    address: '18 Harborview Lane (Synthetic)', emergencyContact: 'Arjun Nair — +1-555-0298',
    monitoringPlanNotes: 'SYNTHETIC DEMO PLAN: Monitor daily weight, blood pressure, heart rate, and SpO2.',
  });
  const rohan = await createPatient('rohan.verma@caretrack.local', 'Rohan Verma', '+1-555-0203', {
    patientCode: 'CT-PT-1003', dateOfBirth: new Date('1984-07-22T00:00:00.000Z'), sex: 'Male',
    primaryCondition: 'Type 2 Diabetes', conditions: ['Type 2 Diabetes'],
    address: '90 Cedar Court (Synthetic)', emergencyContact: 'Neha Verma — +1-555-0297',
    monitoringPlanNotes: 'SYNTHETIC DEMO PLAN: Track fasting blood glucose and weekly weight.',
  });
  const elena = await createPatient('elena.rossi@caretrack.local', 'Elena Rossi', '+1-555-0204', {
    patientCode: 'CT-PT-1004', dateOfBirth: new Date('1972-02-19T00:00:00.000Z'), sex: 'Female',
    primaryCondition: 'Hypertension', conditions: ['Hypertension'],
    address: '15 Oak Terrace (Synthetic)', emergencyContact: 'Marco Rossi — +1-555-0296',
    monitoringPlanNotes: 'SYNTHETIC DEMO PLAN: Assigned to Dr. Chen only.',
  });

  // 3. Assignments (Elena only to Dr. Chen, for isolation testing)
  await prisma.patientClinicianAssignment.createMany({
    data: [
      { patientId: aarav.id, clinicianId: mayaProfile.id, isPrimary: true, active: true },
      { patientId: meera.id, clinicianId: mayaProfile.id, isPrimary: true, active: true },
      { patientId: rohan.id, clinicianId: mayaProfile.id, isPrimary: true, active: true },
      { patientId: elena.id, clinicianId: chenProfile.id, isPrimary: true, active: true },
    ],
  });

  // 4. Simulated devices for Aarav
  const simDevice = {
    patientId: aarav.id, manufacturer: 'CareTrack SimLab (DEMO)',
    status: 'SIMULATED' as const, isSimulated: true,
  };
  const bpDevice = await prisma.device.create({
    data: { ...simDevice, deviceCode: 'SIM-BP-1001', name: 'Simulated Blood Pressure Monitor', model: 'SimCuff-BP200', deviceType: 'BP_MONITOR', lastSyncAt: daysAgo(1, 9, 0) },
  });
  const glucoseDevice = await prisma.device.create({
    data: { ...simDevice, deviceCode: 'SIM-GLU-1001', name: 'Simulated Glucose Meter', model: 'SimGluco-G5', deviceType: 'GLUCOSE_METER', lastSyncAt: daysAgo(1, 7, 30) },
  });
  const hrDevice = await prisma.device.create({
    data: { ...simDevice, deviceCode: 'SIM-HR-1001', name: 'Simulated Heart Rate Device', model: 'SimPulse-HR3', deviceType: 'HEART_RATE_MONITOR', lastSyncAt: daysAgo(0, 7, 15) },
  });

  // 5. Per-patient demo thresholds
  type Priority = 'LOW' | 'MODERATE' | 'HIGH' | 'URGENT';
  const threshold = (
    patientId: typeof aarav.id, configuredById: typeof mayaProfile.id,
    measurementType: MeasurementType, lowerBound: number | null, upperBound: number | null,
    unit: string, priority: Priority, label: string, requiresConfirmation = false,
  ) => ({
    patientId, configuredById, measurementType, lowerBound, upperBound,
    unit, priority, label, requiresConfirmation, isActive: true, isDemoDefault: true,
  });
  const maya = mayaProfile.id;

  await prisma.threshold.createMany({
    data: [
      threshold(aarav.id, maya, 'SYSTOLIC_BP', 95, 138, 'mmHg', 'HIGH', 'Demo BP Monitoring Range (Systolic)', true),
      threshold(aarav.id, maya, 'DIASTOLIC_BP', 60, 88, 'mmHg', 'MODERATE', 'Demo BP Monitoring Range (Diastolic)'),
      threshold(aarav.id, maya, 'BLOOD_GLUCOSE', 75, 165, 'mg/dL', 'HIGH', 'Demo Glucose Monitoring Range'),
      threshold(aarav.id, maya, 'HEART_RATE', 52, 100, 'bpm', 'MODERATE', 'Demo Resting Heart Rate Range'),
      threshold(aarav.id, maya, 'OXYGEN_SATURATION', 93, null, '%', 'URGENT', 'Demo SpO2 Lower Boundary', true),
      threshold(meera.id, maya, 'SYSTOLIC_BP', 90, 130, 'mmHg', 'HIGH', 'Demo Heart-Care Systolic Range'),
      threshold(meera.id, maya, 'HEART_RATE', 55, 95, 'bpm', 'HIGH', 'Demo Heart-Care HR Range'),
      threshold(meera.id, maya, 'OXYGEN_SATURATION', 94, null, '%', 'URGENT', 'Demo Heart-Care SpO2 Boundary', true),
      threshold(rohan.id, maya, 'BLOOD_GLUCOSE', 80, 155, 'mg/dL', 'MODERATE', 'Demo Glucose Target Window'),
      threshold(elena.id, chenProfile.id, 'SYSTOLIC_BP', 95, 135, 'mmHg', 'MODERATE', 'Demo Isolated Patient Range'),
    ],
  });

  // Create a reading and (by default) run the alert engine on it
  async function addReading(
    patient: typeof aarav, type: MeasurementType, value: number, unit: string,
    measuredAt: Date, sourceType: MeasurementSource,
    extra: { deviceId?: typeof bpDevice.id; externalReadingId?: string; notes?: string; readingGroupId?: string } = {},
    evaluate = true,
  ) {
    const m = await prisma.measurement.create({
      data: {
        patientId: patient.id, recordedByUserId: patient.userId,
        type, value, unit, measuredAt, sourceType, isDemoData: true, ...extra,
      },
    });
    if (evaluate) {
      await evaluateMeasurementAlerts(m, { actorUserId: patient.userId, actorRole: 'PATIENT' });
    }
  }

  // 6. Aarav: blood pressure [daysAgo, systolic, diastolic, fromDevice]
  const bpSeries: Array<[number, number, number, boolean]> = [
    [13, 124, 78, false], [12, 128, 80, true], [10, 126, 79, true],
    [9, 131, 82, false], [7, 129, 81, true], [6, 134, 83, true],
    [4, 127, 79, false], [2, 132, 82, true], [1, 146, 92, true], // last one crosses the limit
  ];
  for (const [i, [d, sys, dia, isSim]] of bpSeries.entries()) {
    const measuredAt = daysAgo(d, 8, 30);
    const source: MeasurementSource = isSim ? 'SIMULATED_DEVICE' : 'MANUAL';
    for (const [type, value, code] of [['SYSTOLIC_BP', sys, 'SYS'], ['DIASTOLIC_BP', dia, 'DIA']] as const) {
      await addReading(aarav, type, value, 'mmHg', measuredAt, source, {
        deviceId: isSim ? bpDevice.id : undefined,
        externalReadingId: isSim ? `SIM-DEMO-${code}-${i}` : undefined,
        notes: isSim ? 'DEMO DEVICE DATA — synthetic reading' : 'Synthetic morning reading',
        readingGroupId: `demo-bp-aarav-${i}`,
      });
    }
  }

  // 7. Aarav: glucose [daysAgo, value, fromDevice]
  const glucoseSeries: Array<[number, number, boolean]> = [
    [13, 118, false], [11, 126, true], [9, 132, true], [7, 121, false],
    [5, 145, true], [3, 178, true], [1, 134, false],
  ];
  for (const [i, [d, val, isSim]] of glucoseSeries.entries()) {
    await addReading(aarav, 'BLOOD_GLUCOSE', val, 'mg/dL', daysAgo(d, 7, 15), isSim ? 'SIMULATED_DEVICE' : 'MANUAL', {
      deviceId: isSim ? glucoseDevice.id : undefined,
      externalReadingId: isSim ? `SIM-DEMO-GLU-${i}` : undefined,
      notes: isSim ? 'DEMO DEVICE DATA — fasting synthetic log' : 'Synthetic fasting glucose',
    });
  }

  // 8. Aarav: heart rate
  const hrSeries = [70, 74, 68, 76, 72, 79, 73, 71];
  for (const [i, value] of hrSeries.entries()) {
    const isSim = i % 2 === 0;
    await addReading(aarav, 'HEART_RATE', value, 'bpm', daysAgo((hrSeries.length - 1 - i) * 2, 9, 0),
      isSim ? 'SIMULATED_DEVICE' : 'MANUAL', {
        deviceId: isSim ? hrDevice.id : undefined,
        externalReadingId: isSim ? `SIM-DEMO-HR-${i}` : undefined,
        notes: isSim ? 'DEMO DEVICE DATA — resting pulse' : 'Synthetic manual pulse check',
      });
  }

  // Old weight reading (shows OVERDUE); no SpO2 on purpose (shows missing data)
  await addReading(aarav, 'WEIGHT', 76.4, 'kg', daysAgo(6, 7, 0), 'MANUAL', { notes: 'Synthetic baseline weight' }, false);

  // 9. Acknowledge the glucose alert to show workflow states
  const oldGlucoseAlert = await prisma.alert.findFirst({
    where: { patientId: aarav.id, measurementType: 'BLOOD_GLUCOSE' },
  });
  if (oldGlucoseAlert) {
    await prisma.alert.update({
      where: { id: oldGlucoseAlert.id },
      data: {
        status: 'ACKNOWLEDGED',
        acknowledgedAt: daysAgo(2, 11, 0),
        acknowledgedById: mayaProfile.id,
        resolutionNote: 'Monitoring synthetic trend; patient asked to log next morning fasting reading.',
      },
    });
    await prisma.followUpNote.create({
      data: {
        patientId: aarav.id,
        clinicianId: mayaProfile.id,
        alertId: oldGlucoseAlert.id,
        category: 'FOLLOW_UP',
        content: 'Synthetic follow-up note: Reviewed elevated demo glucose entry. Next reading returned closer to configured demonstration window.',
      },
    });
  }

  // 10. Other patients
  await addReading(meera, 'SYSTOLIC_BP', 142, 'mmHg', daysAgo(1, 10, 0), 'MANUAL', { notes: 'Synthetic demo reading' });
  await addReading(meera, 'HEART_RATE', 82, 'bpm', daysAgo(1, 10, 5), 'MANUAL', {}, false);
  await addReading(rohan, 'BLOOD_GLUCOSE', 118, 'mg/dL', daysAgo(3, 7, 45), 'MANUAL', { notes: 'Synthetic demo reading' }, false);
  await addReading(elena, 'SYSTOLIC_BP', 148, 'mmHg', daysAgo(1, 8, 0), 'MANUAL', { notes: 'Synthetic isolated patient reading' });

  // 11. Doctor-assigned measurement reminders (per-patient, NOT universal defaults!)
  const assignReminder = async (
    patientId: string,
    clinicianId: string,
    measurementType: MeasurementType,
    expectedFrequencyHours: number,
    scheduledTime: string
  ) => {
    await prisma.reminder.create({
      data: {
        patientId,
        assignedByClinicianId: clinicianId,
        measurementType,
        expectedFrequencyHours,
        scheduledTime,
        dueAt: new Date(),
        status: 'PENDING',
        isScheduleEnabled: true,
        message: `Scheduled ${measurementType} reading every ${expectedFrequencyHours}h.`,
      },
    });
  };

  // Aarav Sharma (assigned by Dr. Maya Patel)
  await assignReminder(aarav.id, mayaProfile.id, 'SYSTOLIC_BP', 24, '08:30');
  await assignReminder(aarav.id, mayaProfile.id, 'BLOOD_GLUCOSE', 24, '07:30');
  await assignReminder(aarav.id, mayaProfile.id, 'HEART_RATE', 24, '09:00');
  await assignReminder(aarav.id, mayaProfile.id, 'WEIGHT', 72, '07:00');
  await assignReminder(aarav.id, mayaProfile.id, 'OXYGEN_SATURATION', 48, '09:00');

  // Meera Nair (Chronic Heart Failure — assigned by Dr. Maya Patel)
  await assignReminder(meera.id, mayaProfile.id, 'SYSTOLIC_BP', 24, '09:00');
  await assignReminder(meera.id, mayaProfile.id, 'HEART_RATE', 24, '09:00');
  await assignReminder(meera.id, mayaProfile.id, 'WEIGHT', 24, '07:00');
  await assignReminder(meera.id, mayaProfile.id, 'OXYGEN_SATURATION', 24, '20:00');

  // Rohan Verma (Type 2 Diabetes — assigned by Dr. Maya Patel)
  await assignReminder(rohan.id, mayaProfile.id, 'BLOOD_GLUCOSE', 24, '07:45');
  await assignReminder(rohan.id, mayaProfile.id, 'WEIGHT', 72, '07:30');

  // Elena Rossi (Hypertension — assigned by Dr. Daniel Chen)
  await assignReminder(elena.id, chenProfile.id, 'SYSTOLIC_BP', 24, '08:00');
  await assignReminder(elena.id, chenProfile.id, 'DIASTOLIC_BP', 24, '08:00');

  for (const p of [aarav, meera, rohan, elena]) {
    await syncPatientReminders(p.id);
  }
  const { runMissedReadingCheck } = await import('../services/reminderService.js');
  await runMissedReadingCheck(new Date());

  // Also seed an unassigned synthetic patient so judges can test Search -> Assign immediately
  const unassignedUser = await prisma.user.create({
    data: {
      email: 'kavya.singh@caretrack.local',
      passwordHash,
      fullName: 'Kavya Singh',
      phone: '+1-555-0205',
      role: 'PATIENT',
      isDemo: true,
      patientProfile: {
        create: {
          patientCode: 'CT-PT-1005',
          dateOfBirth: new Date('1989-09-12T00:00:00.000Z'),
          sex: 'Female',
          primaryCondition: 'Hypertension',
          conditions: ['Hypertension'],
          address: '77 Lakeview Drive (Synthetic)',
          emergencyContact: 'Vikram Singh — +1-555-0295',
          monitoringPlanNotes: 'SYNTHETIC UNASSIGNED DEMO PATIENT: Ready to be searched and assigned by a clinician.',
        },
      },
    },
  });
  void unassignedUser;

  console.log('Seed complete! Created 2 clinicians, 5 patients (1 unassigned for assignment demo) and their demo data.');
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });