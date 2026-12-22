import { Alert, AlertStatus, BreachDirection, Measurement, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { MEASUREMENT_SPECS } from '../lib/units.js';
import { recordAuditLog } from '../lib/audit.js';

export interface AlertEvaluationResult {
  evaluatedThresholds: number;
  createdAlerts: Alert[];
  confirmationRequested: boolean;
}

/**
 * Evaluates a newly saved measurement against the patient's active clinician-configured thresholds.
 * - Never uses a universal hardcoded threshold.
 * - Enforces duplicate alert prevention via unique (measurementId, thresholdId) check.
 * - Does not generate diagnoses or treatment recommendations.
 */
export async function evaluateMeasurementAlerts(
  measurement: Measurement,
  options: { actorUserId?: string | null; actorRole?: string | null; ipAddress?: string | null } = {},
  tx?: Prisma.TransactionClient
): Promise<AlertEvaluationResult> {
  const db = tx ?? prisma;

  const activeThresholds = await db.threshold.findMany({
    where: {
      patientId: measurement.patientId,
      measurementType: measurement.type,
      isActive: true,
    },
  });

  if (activeThresholds.length === 0) {
    return {
      evaluatedThresholds: 0,
      createdAlerts: [],
      confirmationRequested: false,
    };
  }

  const primaryAssignment = await db.patientClinicianAssignment.findFirst({
    where: { patientId: measurement.patientId, active: true },
    orderBy: [{ isPrimary: 'desc' }, { assignedAt: 'asc' }],
  });

  const spec = MEASUREMENT_SPECS[measurement.type];
  const createdAlerts: Alert[] = [];
  let confirmationRequested = false;

  for (const threshold of activeThresholds) {
    let breachDirection: BreachDirection | null = null;
    let boundaryText = '';

    if (threshold.upperBound !== null && measurement.value > threshold.upperBound) {
      breachDirection = 'ABOVE_UPPER';
      boundaryText = `above upper configured boundary (${threshold.upperBound} ${threshold.unit})`;
    } else if (threshold.lowerBound !== null && measurement.value < threshold.lowerBound) {
      breachDirection = 'BELOW_LOWER';
      boundaryText = `below lower configured boundary (${threshold.lowerBound} ${threshold.unit})`;
    }

    if (!breachDirection) {
      continue;
    }

    // Duplicate alert guard: verify no alert exists for this (measurementId, thresholdId)
    const existing = await db.alert.findUnique({
      where: {
        measurementId_thresholdId: {
          measurementId: measurement.id,
          thresholdId: threshold.id,
        },
      },
    });

    if (existing) {
      continue;
    }

    const thresholdSummary = [
      threshold.lowerBound !== null ? `Min ${threshold.lowerBound}` : null,
      threshold.upperBound !== null ? `Max ${threshold.upperBound}` : null,
    ]
      .filter(Boolean)
      .join(' / ')
      .concat(` ${threshold.unit}`);

    const shouldRequestConfirmation = threshold.requiresConfirmation;
    const initialStatus: AlertStatus = shouldRequestConfirmation
      ? 'AWAITING_CONFIRMATION'
      : 'NEW';

    const sourceLabel =
      measurement.sourceType === 'SIMULATED_DEVICE'
        ? 'simulated device reading (DEMO DEVICE DATA)'
        : measurement.sourceType === 'DEVICE'
          ? 'device reading'
          : 'manual entry';

    const title = `${spec.shortLabel} outside configured range`;
    const message = `${spec.label} of ${measurement.value} ${measurement.unit} (${sourceLabel}) is ${boundaryText}. This notification flags a configured monitoring boundary crossing for clinician review and does not represent a medical diagnosis.`;

    const alert = await db.alert.create({
      data: {
        patientId: measurement.patientId,
        measurementId: measurement.id,
        thresholdId: threshold.id,
        assignedClinicianId: primaryAssignment?.clinicianId ?? null,
        title,
        message,
        measurementType: measurement.type,
        value: measurement.value,
        unit: measurement.unit,
        thresholdSummary,
        breachDirection,
        priority: threshold.priority,
        status: initialStatus,
      },
    });

    createdAlerts.push(alert);

    await db.measurement.update({
      where: { id: measurement.id },
      data: {
        isAbnormal: true,
        ...(shouldRequestConfirmation ? { status: 'AWAITING_CONFIRMATION' } : {}),
      },
    });

    if (shouldRequestConfirmation && !confirmationRequested) {
      const existingPending = await db.measurementConfirmation.findFirst({
        where: { measurementId: measurement.id, status: 'PENDING' },
      });
      if (!existingPending) {
        await db.measurementConfirmation.create({
          data: {
            measurementId: measurement.id,
            requestedById: options.actorUserId ?? null,
            status: 'PENDING',
            reason: `Reading crossed configured monitoring boundary (${thresholdSummary}). Please confirm whether this reading was taken accurately.`,
          },
        });
      }
      confirmationRequested = true;
    }

    await recordAuditLog(
      {
        actorUserId: options.actorUserId ?? null,
        actorRole: options.actorRole ?? 'SYSTEM',
        entityType: 'ALERT',
        entityId: alert.id,
        action: 'ALERT_CREATED',
        summary: `Alert created for ${spec.shortLabel} (${measurement.value} ${measurement.unit}) breaching configured threshold (${thresholdSummary}).`,
        metadata: {
          measurementId: measurement.id,
          thresholdId: threshold.id,
          priority: alert.priority,
          status: alert.status,
          breachDirection,
        },
        ipAddress: options.ipAddress ?? null,
      },
      db
    );
  }

  return {
    evaluatedThresholds: activeThresholds.length,
    createdAlerts,
    confirmationRequested,
  };
}
