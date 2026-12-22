import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { MeasurementType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { MEASUREMENT_SPECS } from '../lib/units.js';
import { recordAuditLog } from '../lib/audit.js';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { createMeasurementWithEvaluation } from '../services/measurementService.js';
import { getPatientTrends, Granularity } from '../services/trendService.js';
import { classifyMeasurementDataState, syncPatientReminders } from '../services/reminderService.js';
import { getEmailMode } from '../services/emailService.js';

export const patientRouter = Router();

patientRouter.use(requireAuth, requireRole('PATIENT'));

const updateProfileSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  phone: z.string().max(30).nullable().optional(),
  address: z.string().max(250).nullable().optional(),
  emergencyContact: z.string().max(150).nullable().optional(),
  dateOfBirth: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).nullable().optional(),
  sex: z.string().max(30).nullable().optional(),
});

const singleMeasurementSchema = z.object({
  type: z.nativeEnum(MeasurementType),
  value: z.coerce.number({ invalid_type_error: 'Measurement value must be a number.' }),
  unit: z.string().min(1, 'Unit is required.').max(20),
  measuredAt: z.string().datetime().or(z.string().min(1)).optional(),
  sourceType: z.enum(['MANUAL', 'SIMULATED_DEVICE']).default('MANUAL'),
  deviceId: z.string().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

const bpPairSchema = z.object({
  mode: z.literal('BP_PAIR'),
  systolic: z.coerce.number({ invalid_type_error: 'Systolic value must be a number.' }),
  diastolic: z.coerce.number({ invalid_type_error: 'Diastolic value must be a number.' }),
  unit: z.string().default('mmHg'),
  measuredAt: z.string().optional(),
  sourceType: z.enum(['MANUAL', 'SIMULATED_DEVICE']).default('MANUAL'),
  deviceId: z.string().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

const confirmReadingSchema = z.object({
  action: z.enum(['CONFIRM', 'REPORT_INCORRECT']),
  note: z.string().max(500).optional().nullable(),
});

function getPatientIdOrThrow(req: AuthenticatedRequest): string {
  const patientId = req.user?.patientProfileId;
  if (!patientId) {
    throw new AppError(404, 'Patient profile not found for this account.');
  }
  return patientId;
}

patientRouter.get('/profile', async (req: AuthenticatedRequest, res, next) => {
  try {
    const patientId = getPatientIdOrThrow(req);
    const profile = await prisma.patientProfile.findUniqueOrThrow({
      where: { id: patientId },
      include: {
        user: {
          select: { id: true, email: true, fullName: true, phone: true, role: true, isDemo: true },
        },
        assignments: {
          where: { active: true },
          orderBy: [{ isPrimary: 'desc' }, { assignedAt: 'desc' }],
          include: {
            clinician: {
              include: {
                user: { select: { fullName: true, email: true } },
              },
            },
          },
        },
      },
    });

    res.json({ success: true, data: { profile } });
  } catch (err) {
    next(err);
  }
});

patientRouter.patch('/profile', async (req: AuthenticatedRequest, res, next) => {
  try {
    const patientId = getPatientIdOrThrow(req);
    const input = updateProfileSchema.parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      if (input.fullName !== undefined || input.phone !== undefined) {
        await tx.user.update({
          where: { id: req.user!.userId },
          data: {
            ...(input.fullName !== undefined ? { fullName: input.fullName.trim() } : {}),
            ...(input.phone !== undefined ? { phone: input.phone?.trim() || null } : {}),
          },
        });
      }

      const profile = await tx.patientProfile.update({
        where: { id: patientId },
        data: {
          ...(input.address !== undefined ? { address: input.address?.trim() || null } : {}),
          ...(input.emergencyContact !== undefined
            ? { emergencyContact: input.emergencyContact?.trim() || null }
            : {}),
          ...(input.sex !== undefined ? { sex: input.sex?.trim() || null } : {}),
          ...(input.dateOfBirth !== undefined
            ? { dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null }
            : {}),
        },
        include: {
          user: {
            select: { id: true, email: true, fullName: true, phone: true, role: true, isDemo: true },
          },
        },
      });

      await recordAuditLog(
        {
          actorUserId: req.user!.userId,
          actorRole: req.user!.role,
          entityType: 'PROFILE',
          entityId: patientId,
          action: 'PATIENT_PROFILE_UPDATED',
          summary: 'Patient updated basic profile information.',
          ipAddress: req.ip,
        },
        tx
      );

      return profile;
    });

    res.json({ success: true, data: { profile: updated } });
  } catch (err) {
    next(err);
  }
});

patientRouter.get('/dashboard', async (req: AuthenticatedRequest, res, next) => {
  try {
    const patientId = getPatientIdOrThrow(req);
    const reminders = await syncPatientReminders(patientId);

    const [
      profile,
      latestByTypeRows,
      recentMeasurements,
      pendingConfirmations,
      recentAlerts,
      thresholds,
      latestOverall,
      notifications,
      recentFollowUpNotes,
      recentEmailLogs,
    ] = await Promise.all([
        prisma.patientProfile.findUniqueOrThrow({
          where: { id: patientId },
          include: {
            user: { select: { id: true, fullName: true, email: true, phone: true, isDemo: true } },
            assignments: {
              where: { active: true },
              orderBy: [{ isPrimary: 'desc' }, { assignedAt: 'desc' }],
              include: {
                clinician: {
                  select: {
                    id: true,
                    clinicianCode: true,
                    specialty: true,
                    department: true,
                    title: true,
                    user: { select: { fullName: true, email: true, phone: true } },
                  },
                },
              },
            },
          },
        }),
        prisma.measurement.findMany({
          where: { patientId },
          orderBy: { measuredAt: 'desc' },
          distinct: ['type'],
          include: {
            device: { select: { name: true, deviceCode: true, isSimulated: true } },
          },
        }),
        prisma.measurement.findMany({
          where: { patientId },
          orderBy: { measuredAt: 'desc' },
          take: 6,
          include: {
            device: { select: { name: true, deviceCode: true, isSimulated: true } },
          },
        }),
        prisma.measurementConfirmation.findMany({
          where: {
            status: 'PENDING',
            measurement: { patientId },
          },
          include: {
            measurement: {
              include: { device: { select: { name: true, deviceCode: true } } },
            },
            requestedBy: { select: { fullName: true, role: true } },
          },
          orderBy: { requestedAt: 'desc' },
        }),
        prisma.alert.findMany({
          where: { patientId },
          orderBy: { createdAt: 'desc' },
          take: 6,
          include: {
            measurement: { select: { measuredAt: true, sourceType: true, status: true } },
          },
        }),
        prisma.threshold.findMany({
          where: { patientId, isActive: true },
        }),
        prisma.measurement.findFirst({
          where: { patientId },
          orderBy: { measuredAt: 'desc' },
          include: {
            device: { select: { name: true, deviceCode: true, isSimulated: true } },
          },
        }),
        prisma.inAppNotification.findMany({
          where: {
            userId: req.user!.userId,
            cancelled: false,
          },
          orderBy: { createdAt: 'desc' },
          take: 15,
        }),
        prisma.followUpNote.findMany({
          where: { patientId },
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: {
            clinician: {
              select: {
                specialty: true,
                user: { select: { fullName: true } },
              },
            },
          },
        }),
        prisma.emailNotificationLog.findMany({
          where: { userId: req.user!.userId },
          orderBy: { createdAt: 'desc' },
          take: 5,
        }),
      ]);

    const latestByType = Object.fromEntries(latestByTypeRows.map((m) => [m.type, m]));
    const reminderSummary = reminders.map((r) => ({
      ...r,
      dataState: classifyMeasurementDataState(r),
    }));
    const missingCount = reminderSummary.filter(
      (r) => !r.lastMeasurementAt && r.status !== 'DISMISSED'
    ).length;
    const overdueCount = reminderSummary.filter(
      (r) => Boolean(r.lastMeasurementAt) && r.status === 'OVERDUE'
    ).length;
    const pendingDueCount = reminderSummary.filter((r) => r.status === 'PENDING').length;
    const missingOrOverdueCount = missingCount + overdueCount;

    res.json({
      success: true,
      data: {
        profile,
        latestOverall,
        latestByType,
        recentMeasurements,
        pendingConfirmationsCount: pendingConfirmations.length,
        pendingConfirmations,
        missingCount,
        overdueCount,
        pendingDueCount,
        missingOrOverdueCount,
        reminders: reminderSummary,
        recentAlerts,
        recentFollowUpNotes,
        recentEmailLogs,
        emailMode: getEmailMode(),
        thresholds,
        notifications,
        unreadNotificationsCount: notifications.filter((n) => !n.isRead).length,
        measurementSpecs: MEASUREMENT_SPECS,
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

patientRouter.post('/measurements', async (req: AuthenticatedRequest, res, next) => {
  try {
    const patientId = getPatientIdOrThrow(req);

    // Combined blood pressure pair submission (systolic + diastolic together)
    if (req.body?.mode === 'BP_PAIR') {
      const input = bpPairSchema.parse(req.body);
      if (input.systolic <= input.diastolic) {
        throw new AppError(
          400,
          'Systolic blood pressure must be higher than diastolic blood pressure.',
          'INVALID_BP_PAIR'
        );
      }
      const measuredAt = input.measuredAt ? new Date(input.measuredAt) : new Date();
      if (Number.isNaN(measuredAt.getTime())) {
        throw new AppError(400, 'Invalid measurement date and time.', 'INVALID_TIMESTAMP');
      }

      if (input.deviceId) {
        const device = await prisma.device.findFirst({
          where: { id: input.deviceId, patientId },
        });
        if (!device) {
          throw new AppError(404, 'Selected device was not found for this patient.');
        }
      }

      const readingGroupId = crypto.randomUUID();
      const sysResult = await createMeasurementWithEvaluation({
        patientId,
        type: 'SYSTOLIC_BP',
        value: input.systolic,
        unit: input.unit,
        measuredAt,
        sourceType: input.sourceType,
        deviceId: input.deviceId ?? null,
        notes: input.notes ?? null,
        readingGroupId,
        recordedByUserId: req.user!.userId,
        actorRole: req.user!.role,
        ipAddress: req.ip,
      });

      const diaResult = await createMeasurementWithEvaluation({
        patientId,
        type: 'DIASTOLIC_BP',
        value: input.diastolic,
        unit: input.unit,
        measuredAt,
        sourceType: input.sourceType,
        deviceId: input.deviceId ?? null,
        notes: input.notes ?? null,
        readingGroupId,
        recordedByUserId: req.user!.userId,
        actorRole: req.user!.role,
        ipAddress: req.ip,
      });

      res.status(201).json({
        success: true,
        data: {
          measurements: [sysResult.measurement, diaResult.measurement],
          alertsCreated: [...sysResult.alertsCreated, ...diaResult.alertsCreated],
          confirmationRequested: sysResult.confirmationRequested || diaResult.confirmationRequested,
        },
      });
      return;
    }

    const input = singleMeasurementSchema.parse(req.body);
    const measuredAt = input.measuredAt ? new Date(input.measuredAt) : new Date();
    if (Number.isNaN(measuredAt.getTime())) {
      throw new AppError(400, 'Invalid measurement date and time.', 'INVALID_TIMESTAMP');
    }

    if (input.deviceId) {
      const device = await prisma.device.findFirst({
        where: { id: input.deviceId, patientId },
      });
      if (!device) {
        throw new AppError(404, 'Selected device was not found for this patient.');
      }
    }

    const result = await createMeasurementWithEvaluation({
      patientId,
      type: input.type,
      value: input.value,
      unit: input.unit,
      measuredAt,
      sourceType: input.sourceType,
      deviceId: input.deviceId ?? null,
      notes: input.notes ?? null,
      recordedByUserId: req.user!.userId,
      actorRole: req.user!.role,
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      data: {
        measurements: [result.measurement],
        measurement: result.measurement,
        alertsCreated: result.alertsCreated,
        confirmationRequested: result.confirmationRequested,
      },
    });
  } catch (err) {
    next(err);
  }
});

patientRouter.get('/measurements', async (req: AuthenticatedRequest, res, next) => {
  try {
    const patientId = getPatientIdOrThrow(req);
    const typeParam = typeof req.query.type === 'string' && req.query.type !== 'ALL'
      ? (req.query.type as MeasurementType)
      : undefined;
    const sourceParam = typeof req.query.source === 'string' && req.query.source !== 'ALL'
      ? req.query.source
      : undefined;
    const fromParam = typeof req.query.from === 'string' && req.query.from ? new Date(req.query.from) : undefined;
    const toParam = typeof req.query.to === 'string' && req.query.to ? new Date(req.query.to) : undefined;
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));

    if (typeParam && !Object.values(MeasurementType).includes(typeParam)) {
      throw new AppError(400, 'Invalid measurement type filter.');
    }

    const measurements = await prisma.measurement.findMany({
      where: {
        patientId,
        ...(typeParam ? { type: typeParam } : {}),
        ...(sourceParam ? { sourceType: sourceParam as any } : {}),
        ...(fromParam || toParam
          ? {
              measuredAt: {
                ...(fromParam && !Number.isNaN(fromParam.getTime()) ? { gte: fromParam } : {}),
                ...(toParam && !Number.isNaN(toParam.getTime()) ? { lte: toParam } : {}),
              },
            }
          : {}),
      },
      orderBy: { measuredAt: 'desc' },
      take: limit,
      include: {
        device: { select: { id: true, deviceCode: true, name: true, isSimulated: true } },
        alerts: { select: { id: true, status: true, priority: true, thresholdSummary: true } },
        confirmations: {
          orderBy: { requestedAt: 'desc' },
          take: 1,
        },
      },
    });

    res.json({ success: true, data: { measurements } });
  } catch (err) {
    next(err);
  }
});

patientRouter.get('/trends', async (req: AuthenticatedRequest, res, next) => {
  try {
    const patientId = getPatientIdOrThrow(req);
    const granularityRaw = String(req.query.granularity ?? 'daily').toLowerCase();
    const granularity: Granularity =
      granularityRaw === 'weekly' || granularityRaw === 'monthly' ? granularityRaw : 'daily';

    const from =
      typeof req.query.from === 'string' && req.query.from ? new Date(req.query.from) : undefined;
    const to =
      typeof req.query.to === 'string' && req.query.to ? new Date(req.query.to) : undefined;

    const trends = await getPatientTrends({
      patientId,
      granularity,
      from: from && !Number.isNaN(from.getTime()) ? from : undefined,
      to: to && !Number.isNaN(to.getTime()) ? to : undefined,
    });

    res.json({ success: true, data: trends });
  } catch (err) {
    next(err);
  }
});

patientRouter.get('/alerts', async (req: AuthenticatedRequest, res, next) => {
  try {
    const patientId = getPatientIdOrThrow(req);
    const alerts = await prisma.alert.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      include: {
        measurement: {
          include: {
            confirmations: { orderBy: { requestedAt: 'desc' }, take: 1 },
          },
        },
        assignedClinician: {
          include: { user: { select: { fullName: true } } },
        },
      },
    });

    res.json({ success: true, data: { alerts } });
  } catch (err) {
    next(err);
  }
});

patientRouter.get('/confirmations', async (req: AuthenticatedRequest, res, next) => {
  try {
    const patientId = getPatientIdOrThrow(req);
    const confirmations = await prisma.measurementConfirmation.findMany({
      where: { measurement: { patientId } },
      orderBy: { requestedAt: 'desc' },
      include: {
        measurement: {
          include: {
            device: { select: { name: true, deviceCode: true, isSimulated: true } },
          },
        },
        requestedBy: { select: { fullName: true, role: true } },
      },
    });

    res.json({ success: true, data: { confirmations } });
  } catch (err) {
    next(err);
  }
});

patientRouter.post(
  '/measurements/:measurementId/confirm',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const patientId = getPatientIdOrThrow(req);
      const measurementId = String(req.params.measurementId);
      const input = confirmReadingSchema.parse(req.body);

      const measurement = await prisma.measurement.findUnique({
        where: { id: measurementId },
      });

      if (!measurement) {
        throw new AppError(404, 'Measurement not found.');
      }

      if (measurement.patientId !== patientId) {
        throw new AppError(403, 'Patients may only confirm their own measurements.');
      }

      const result = await prisma.$transaction(async (tx) => {
        const pending = await tx.measurementConfirmation.findFirst({
          where: { measurementId, status: 'PENDING' },
          orderBy: { requestedAt: 'desc' },
        });

        const confirmationStatus =
          input.action === 'CONFIRM' ? 'CONFIRMED' : 'REPORTED_INCORRECT';
        const measurementStatus = input.action === 'CONFIRM' ? 'CONFIRMED' : 'DISPUTED';

        const confirmation = pending
          ? await tx.measurementConfirmation.update({
              where: { id: pending.id },
              data: {
                status: confirmationStatus,
                respondedById: req.user!.userId,
                patientResponseNote: input.note?.trim() || null,
                respondedAt: new Date(),
              },
            })
          : await tx.measurementConfirmation.create({
              data: {
                measurementId,
                requestedById: req.user!.userId,
                respondedById: req.user!.userId,
                status: confirmationStatus,
                patientResponseNote: input.note?.trim() || null,
                respondedAt: new Date(),
                reason: 'Patient self-verification',
              },
            });

        // Never overwrite original measurement value/unit/timestamp — update status only
        const updatedMeasurement = await tx.measurement.update({
          where: { id: measurementId },
          data: { status: measurementStatus },
        });

        // Move linked AWAITING_CONFIRMATION alerts back to NEW so clinician sees verification outcome
        await tx.alert.updateMany({
          where: {
            measurementId,
            status: 'AWAITING_CONFIRMATION',
          },
          data: {
            status: 'NEW',
          },
        });

        await recordAuditLog(
          {
            actorUserId: req.user!.userId,
            actorRole: req.user!.role,
            entityType: 'CONFIRMATION',
            entityId: confirmation.id,
            action:
              input.action === 'CONFIRM'
                ? 'READING_CONFIRMED_BY_PATIENT'
                : 'READING_DISPUTED_BY_PATIENT',
            summary:
              input.action === 'CONFIRM'
                ? `Patient confirmed reading ${measurement.value} ${measurement.unit} (${measurement.type}). Original value preserved.`
                : `Patient reported reading ${measurement.value} ${measurement.unit} (${measurement.type}) may be incorrect. Original value preserved.`,
            metadata: {
              measurementId,
              originalValue: measurement.value,
              unit: measurement.unit,
              note: input.note ?? null,
            },
            ipAddress: req.ip,
          },
          tx
        );

        return { confirmation, measurement: updatedMeasurement };
      });

      await syncPatientReminders(patientId);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
);
