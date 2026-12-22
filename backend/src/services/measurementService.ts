import { MeasurementSource, MeasurementType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { validateAndNormalizeMeasurement } from '../lib/units.js';
import { recordAuditLog } from '../lib/audit.js';
import { AppError } from '../middleware/errorHandler.js';
import { evaluateMeasurementAlerts } from './alertEngine.js';
import { syncPatientReminders } from './reminderService.js';

export interface CreateMeasurementInput {
  patientId: string;
  type: MeasurementType;
  value: number;
  unit: string;
  measuredAt: Date;
  sourceType: MeasurementSource;
  deviceId?: string | null;
  externalReadingId?: string | null;
  notes?: string | null;
  readingGroupId?: string | null;
  isDemoData?: boolean;
  recordedByUserId?: string | null;
  actorRole?: string | null;
  ipAddress?: string | null;
}

export async function createMeasurementWithEvaluation(input: CreateMeasurementInput) {
  const validated = validateAndNormalizeMeasurement(input.type, input.value, input.unit);
  if (validated.error) {
    throw new AppError(400, validated.error, 'INVALID_MEASUREMENT');
  }

  // Prevent future-dated readings beyond a small clock skew tolerance (10 minutes)
  if (input.measuredAt.getTime() > Date.now() + 10 * 60 * 1000) {
    throw new AppError(400, 'Measurement timestamp cannot be in the future.', 'INVALID_TIMESTAMP');
  }

  // Duplicate external reading check for device ingestion
  if (input.externalReadingId) {
    const duplicate = await prisma.measurement.findUnique({
      where: { externalReadingId: input.externalReadingId },
    });
    if (duplicate) {
      throw new AppError(
        409,
        `Duplicate reading ignored: externalReadingId "${input.externalReadingId}" has already been ingested.`,
        'DUPLICATE_READING',
        { existingMeasurementId: duplicate.id }
      );
    }
  }

  const measurement = await prisma.measurement.create({
    data: {
      patientId: input.patientId,
      deviceId: input.deviceId ?? null,
      recordedByUserId: input.recordedByUserId ?? null,
      type: input.type,
      value: validated.value,
      unit: validated.unit,
      measuredAt: input.measuredAt,
      sourceType: input.sourceType,
      externalReadingId: input.externalReadingId ?? null,
      notes: input.notes?.trim() || null,
      readingGroupId: input.readingGroupId ?? null,
      isDemoData: input.isDemoData ?? input.sourceType === 'SIMULATED_DEVICE',
      status: 'SUBMITTED',
    },
    include: {
      device: {
        select: { id: true, deviceCode: true, name: true, deviceType: true, isSimulated: true },
      },
    },
  });

  if (input.deviceId) {
    await prisma.device.update({
      where: { id: input.deviceId },
      data: { lastSyncAt: input.measuredAt },
    });
  }

  await recordAuditLog({
    actorUserId: input.recordedByUserId ?? null,
    actorRole: input.actorRole ?? 'SYSTEM',
    entityType: 'MEASUREMENT',
    entityId: measurement.id,
    action: input.sourceType === 'MANUAL' ? 'MEASUREMENT_CREATED' : 'DEVICE_MEASUREMENT_INGESTED',
    summary: `Recorded ${measurement.type} reading of ${measurement.value} ${measurement.unit} (${measurement.sourceType}).`,
    metadata: {
      patientId: measurement.patientId,
      type: measurement.type,
      value: measurement.value,
      unit: measurement.unit,
      sourceType: measurement.sourceType,
      externalReadingId: measurement.externalReadingId,
    },
    ipAddress: input.ipAddress ?? null,
  });

  const evaluation = await evaluateMeasurementAlerts(measurement, {
    actorUserId: input.recordedByUserId ?? null,
    actorRole: input.actorRole ?? 'SYSTEM',
    ipAddress: input.ipAddress ?? null,
  });

  // Refresh measurement to reflect updated isAbnormal / status fields
  const freshMeasurement = await prisma.measurement.findUniqueOrThrow({
    where: { id: measurement.id },
    include: {
      device: {
        select: { id: true, deviceCode: true, name: true, deviceType: true, isSimulated: true },
      },
      alerts: {
        orderBy: { createdAt: 'desc' },
      },
      confirmations: {
        orderBy: { requestedAt: 'desc' },
      },
    },
  });

  // Reconcile reminders separately (never creates a clinical alert)
  await syncPatientReminders(input.patientId);

  return {
    measurement: freshMeasurement,
    alertsCreated: evaluation.createdAlerts,
    confirmationRequested: evaluation.confirmationRequested,
  };
}
