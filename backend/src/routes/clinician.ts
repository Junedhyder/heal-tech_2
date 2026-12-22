import { Router } from 'express';
import { z } from 'zod';
import {
  AlertPriority,
  AlertStatus,
  FollowUpCategory,
  MeasurementType,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { MEASUREMENT_SPECS } from '../lib/units.js';
import { recordAuditLog } from '../lib/audit.js';
import {
  assertClinicianAssignedToPatient,
  AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { getPatientTrends, Granularity } from '../services/trendService.js';
import { classifyMeasurementDataState, syncPatientReminders } from '../services/reminderService.js';
import { getEmailMode } from '../services/emailService.js';

export const clinicianRouter = Router();

clinicianRouter.use(requireAuth, requireRole('CLINICIAN'));

const upsertThresholdSchema = z.object({
  measurementType: z.nativeEnum(MeasurementType),
  lowerBound: z.coerce.number().nullable().optional(),
  upperBound: z.coerce.number().nullable().optional(),
  unit: z.string().min(1).max(20).optional(),
  priority: z.nativeEnum(AlertPriority).default('MODERATE'),
  label: z.string().max(120).nullable().optional(),
  requiresConfirmation: z.boolean().default(false),
  isActive: z.boolean().default(true),
  isDemoDefault: z.boolean().default(false),
});

const alertActionNoteSchema = z.object({
  note: z.string().max(600).optional().nullable(),
});

const requestConfirmationSchema = z.object({
  measurementId: z.string().min(1),
  reason: z.string().max(400).optional().nullable(),
});

const followUpNoteSchema = z.object({
  alertId: z.string().optional().nullable(),
  category: z.nativeEnum(FollowUpCategory).default('FOLLOW_UP'),
  content: z.string().min(2, 'Follow-up note content is required.').max(1500),
});

const assignPatientSchema = z.object({
  patientId: z.string().min(1, 'patientId is required.'),
  isPrimary: z.boolean().optional().default(true),
});

const followUpCallSchema = z.object({
  alertId: z.string().optional().nullable(),
  outcome: z.enum(['ATTEMPTED', 'COMPLETED', 'UNSUCCESSFUL']),
  note: z.string().max(1000).optional().nullable(),
});

function getClinicianIdOrThrow(req: AuthenticatedRequest): string {
  const id = req.user?.clinicianProfileId;
  if (!id) {
    throw new AppError(404, 'Clinician profile not found.');
  }
  return id;
}

clinicianRouter.get('/overview', async (req: AuthenticatedRequest, res, next) => {
  try {
    const clinicianId = getClinicianIdOrThrow(req);

    const assignments = await prisma.patientClinicianAssignment.findMany({
      where: { clinicianId, active: true },
      select: { patientId: true },
    });
    const patientIds = assignments.map((a) => a.patientId);

    for (const pid of patientIds) {
      await syncPatientReminders(pid);
    }

    const [
      alertsAwaitingReview,
      pendingAlertsByPatient,
      missingByPatient,
      recentMeasurements,
      recentAlerts,
      recentAuditLogs,
      notifications,
      recentEmailLogs,
    ] = await Promise.all([
      prisma.alert.count({
        where: {
          patientId: { in: patientIds },
          status: { in: ['NEW', 'AWAITING_CONFIRMATION', 'ACKNOWLEDGED'] },
        },
      }),
      prisma.alert.groupBy({
        by: ['patientId'],
        where: {
          patientId: { in: patientIds },
          status: { in: ['NEW', 'AWAITING_CONFIRMATION', 'ACKNOWLEDGED'] },
        },
        _count: { _all: true },
      }),
      prisma.reminder.groupBy({
        by: ['patientId'],
        where: {
          patientId: { in: patientIds },
          status: { in: ['OVERDUE'] },
        },
        _count: { _all: true },
      }),
      prisma.measurement.findMany({
        where: { patientId: { in: patientIds } },
        orderBy: { measuredAt: 'desc' },
        take: 10,
        include: {
          patient: {
            include: { user: { select: { fullName: true } } },
          },
          device: { select: { name: true, deviceCode: true, isSimulated: true } },
        },
      }),
      prisma.alert.findMany({
        where: { patientId: { in: patientIds } },
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: {
          patient: {
            include: { user: { select: { fullName: true } } },
          },
        },
      }),
      prisma.auditLog.findMany({
        where: {
          entityType: {
            in: ['ALERT', 'CONFIRMATION', 'THRESHOLD', 'REMINDER', 'ASSIGNMENT', 'EMAIL', 'CALL_FOLLOW_UP'],
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 12,
        include: {
          actor: { select: { fullName: true, role: true } },
        },
      }),
      prisma.inAppNotification.findMany({
        where: { userId: req.user!.userId, cancelled: false },
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
      prisma.emailNotificationLog.findMany({
        where: {
          OR: [{ userId: req.user!.userId }, { patientId: { in: patientIds } }],
        },
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: {
          patient: { select: { id: true, patientCode: true, user: { select: { fullName: true } } } },
        },
      }),
    ]);

    res.json({
      success: true,
      data: {
        stats: {
          totalAssignedPatients: patientIds.length,
          patientsWithPendingAlerts: pendingAlertsByPatient.length,
          patientsWithMissingMeasurements: missingByPatient.length,
          alertsAwaitingReview,
        },
        emailMode: getEmailMode(),
        recentMeasurements,
        recentAlerts,
        recentAuditLogs,
        notifications,
        recentEmailLogs,
      },
    });
  } catch (err) {
    next(err);
  }
});

clinicianRouter.get('/patients', async (req: AuthenticatedRequest, res, next) => {
  try {
    const clinicianId = getClinicianIdOrThrow(req);
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const conditionFilter =
      typeof req.query.condition === 'string' && req.query.condition !== 'ALL'
        ? req.query.condition.trim().toLowerCase()
        : '';
    const statusFilter =
      typeof req.query.status === 'string' && req.query.status !== 'ALL'
        ? req.query.status.toUpperCase()
        : '';

    const assignments = await prisma.patientClinicianAssignment.findMany({
      where: { clinicianId, active: true },
      include: {
        patient: {
          include: {
            user: { select: { id: true, fullName: true, email: true, phone: true, isDemo: true } },
            measurements: {
              orderBy: { measuredAt: 'desc' },
              take: 1,
            },
            alerts: {
              where: { status: { in: ['NEW', 'AWAITING_CONFIRMATION', 'ACKNOWLEDGED'] } },
              select: { id: true, status: true, priority: true },
            },
            reminders: {
              select: { status: true },
            },
          },
        },
      },
    });

    const enriched = assignments.map((a) => {
      const p = a.patient;
      const latest = p.measurements[0] ?? null;
      const pendingAlertCount = p.alerts.length;
      const overdueCount = p.reminders.filter((r) => r.status === 'OVERDUE').length;
      const awaitingConfirmationCount = p.alerts.filter(
        (al) => al.status === 'AWAITING_CONFIRMATION'
      ).length;

      let latestStatus: 'PENDING_ALERT' | 'AWAITING_CONFIRMATION' | 'MISSING_DATA' | 'NO_DATA' | 'WITHIN_RANGE' =
        'WITHIN_RANGE';
      if (!latest) latestStatus = 'NO_DATA';
      else if (awaitingConfirmationCount > 0) latestStatus = 'AWAITING_CONFIRMATION';
      else if (pendingAlertCount > 0) latestStatus = 'PENDING_ALERT';
      else if (overdueCount > 0) latestStatus = 'MISSING_DATA';

      return {
        id: p.id,
        patientCode: p.patientCode,
        fullName: p.user.fullName,
        email: p.user.email,
        phone: p.user.phone,
        isDemo: p.user.isDemo,
        primaryCondition: p.primaryCondition,
        conditions: p.conditions,
        lastReadingAt: latest?.measuredAt ?? null,
        lastReadingSummary: latest
          ? `${MEASUREMENT_SPECS[latest.type].shortLabel}: ${latest.value} ${latest.unit}`
          : null,
        lastReadingSource: latest?.sourceType ?? null,
        pendingAlertCount,
        overdueCount,
        latestStatus,
      };
    });

    const filtered = enriched.filter((p) => {
      if (search) {
        const hay = `${p.fullName} ${p.patientCode} ${p.primaryCondition} ${p.email}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      if (conditionFilter) {
        const matches =
          p.primaryCondition.toLowerCase().includes(conditionFilter) ||
          p.conditions.some((c) => c.toLowerCase().includes(conditionFilter));
        if (!matches) return false;
      }
      if (statusFilter === 'ALERTS' && p.pendingAlertCount === 0) return false;
      if (statusFilter === 'MISSING' && p.overdueCount === 0) return false;
      if (statusFilter === 'CONFIRMATION' && p.latestStatus !== 'AWAITING_CONFIRMATION') return false;
      return true;
    });

    res.json({ success: true, data: { patients: filtered } });
  } catch (err) {
    next(err);
  }
});

// Search ALL registered patients, including unassigned patients
clinicianRouter.get('/patients/search', async (req: AuthenticatedRequest, res, next) => {
  try {
    const clinicianId = getClinicianIdOrThrow(req);
    const search =
      typeof req.query.search === 'string' ? req.query.search.trim() : '';

    if (search.length < 1) {
      res.json({ success: true, data: { patients: [] } });
      return;
    }

    const patients = await prisma.patientProfile.findMany({
      where: {
        OR: [
          {
            user: {
              fullName: { contains: search, mode: 'insensitive' },
            },
          },
          {
            user: {
              email: { contains: search, mode: 'insensitive' },
            },
          },
          {
            patientCode: { contains: search, mode: 'insensitive' },
          },
        ],
      },
      take: 30,
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            isDemo: true,
          },
        },
        assignments: {
          where: { clinicianId },
          select: { id: true, active: true, isPrimary: true, assignedAt: true },
        },
      },
    });

    res.json({
      success: true,
      data: {
        patients: patients.map((p) => {
          const mine = p.assignments[0] ?? null;
          return {
            id: p.id,
            patientCode: p.patientCode,
            fullName: p.user.fullName,
            email: p.user.email,
            phone: p.user.phone,
            isDemo: p.user.isDemo,
            primaryCondition: p.primaryCondition,
            isAssigned: Boolean(mine && mine.active),
            hasInactiveAssignment: Boolean(mine && !mine.active),
          };
        }),
      },
    });
  } catch (err) {
    next(err);
  }
});

// Assign a registered patient to the authenticated clinician
clinicianRouter.post('/patients/assign', async (req: AuthenticatedRequest, res, next) => {
  try {
    const clinicianId = getClinicianIdOrThrow(req);
    const input = assignPatientSchema.parse(req.body);

    const patient = await prisma.patientProfile.findUnique({
      where: { id: input.patientId },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
      },
    });

    if (!patient) {
      throw new AppError(404, 'Patient record not found.', 'PATIENT_NOT_FOUND');
    }

    const existing = await prisma.patientClinicianAssignment.findUnique({
      where: {
        patientId_clinicianId: {
          patientId: patient.id,
          clinicianId,
        },
      },
    });

    if (existing && existing.active) {
      throw new AppError(
        409,
        'This patient is already assigned to you.',
        'DUPLICATE_ASSIGNMENT'
      );
    }

    let assignment;
    let reactivated = false;

    if (existing && !existing.active) {
      assignment = await prisma.patientClinicianAssignment.update({
        where: { id: existing.id },
        data: {
          active: true,
          isPrimary: input.isPrimary,
          assignedAt: new Date(),
        },
      });
      reactivated = true;
    } else {
      assignment = await prisma.patientClinicianAssignment.create({
        data: {
          patientId: patient.id,
          clinicianId,
          isPrimary: input.isPrimary,
          active: true,
        },
      });
    }

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      entityType: 'ASSIGNMENT',
      entityId: assignment.id,
      action: reactivated ? 'PATIENT_ASSIGNMENT_REACTIVATED' : 'PATIENT_ASSIGNED',
      summary: reactivated
        ? `Reactivated assignment of patient ${patient.patientCode} (${patient.user.fullName}) to clinician.`
        : `Assigned patient ${patient.patientCode} (${patient.user.fullName}) to clinician.`,
      metadata: {
        patientId: patient.id,
        patientCode: patient.patientCode,
        clinicianId,
        reactivated,
      },
      ipAddress: req.ip,
    });

    // Ensure patient reminder schedules are initialized for the clinician view
    await syncPatientReminders(patient.id);

    res.status(reactivated ? 200 : 201).json({
      success: true,
      data: {
        assignment,
        reactivated,
        patient: {
          id: patient.id,
          patientCode: patient.patientCode,
          fullName: patient.user.fullName,
          email: patient.user.email,
          primaryCondition: patient.primaryCondition,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});


clinicianRouter.get('/patients/:patientId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const clinicianId = getClinicianIdOrThrow(req);
    const patientId = String(req.params.patientId);
    await assertClinicianAssignedToPatient(clinicianId, patientId);

    const reminders = await syncPatientReminders(patientId);

    const [patient, measurements, thresholds, alerts, followUpNotes, devices] = await Promise.all([
      prisma.patientProfile.findUniqueOrThrow({
        where: { id: patientId },
        include: {
          user: { select: { id: true, fullName: true, email: true, phone: true, isDemo: true } },
        },
      }),
      prisma.measurement.findMany({
        where: { patientId },
        orderBy: { measuredAt: 'desc' },
        take: 100,
        include: {
          device: { select: { name: true, deviceCode: true, isSimulated: true } },
          alerts: { select: { id: true, status: true, priority: true } },
          confirmations: { orderBy: { requestedAt: 'desc' }, take: 1 },
        },
      }),
      prisma.threshold.findMany({
        where: { patientId },
        orderBy: { measurementType: 'asc' },
        include: {
          configuredBy: {
            include: { user: { select: { fullName: true } } },
          },
        },
      }),
      prisma.alert.findMany({
        where: { patientId },
        orderBy: { createdAt: 'desc' },
        include: {
          measurement: {
            include: { confirmations: { orderBy: { requestedAt: 'desc' }, take: 1 } },
          },
          acknowledgedBy: { include: { user: { select: { fullName: true } } } },
          reviewedBy: { include: { user: { select: { fullName: true } } } },
          closedBy: { include: { user: { select: { fullName: true } } } },
        },
      }),
      prisma.followUpNote.findMany({
        where: { patientId },
        orderBy: { createdAt: 'desc' },
        include: {
          clinician: { include: { user: { select: { fullName: true } } } },
          alert: { select: { id: true, title: true, status: true } },
        },
      }),
      prisma.device.findMany({
        where: { patientId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    res.json({
      success: true,
      data: {
        patient,
        measurements,
        thresholds,
        alerts,
        followUpNotes,
        devices,
        reminders: reminders.map((r) => ({
          ...r,
          dataState: classifyMeasurementDataState(r),
        })),
        measurementSpecs: MEASUREMENT_SPECS,
      },
    });
  } catch (err) {
    next(err);
  }
});

clinicianRouter.get(
  '/patients/:patientId/measurements',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const clinicianId = getClinicianIdOrThrow(req);
      const patientId = String(req.params.patientId);
      await assertClinicianAssignedToPatient(clinicianId, patientId);

      const typeParam =
        typeof req.query.type === 'string' && req.query.type !== 'ALL'
          ? (req.query.type as MeasurementType)
          : undefined;

      const measurements = await prisma.measurement.findMany({
        where: { patientId, ...(typeParam ? { type: typeParam } : {}) },
        orderBy: { measuredAt: 'desc' },
        take: 200,
        include: {
          device: { select: { name: true, deviceCode: true, isSimulated: true } },
          alerts: { select: { id: true, status: true, priority: true } },
          confirmations: { orderBy: { requestedAt: 'desc' }, take: 1 },
        },
      });

      res.json({ success: true, data: { measurements } });
    } catch (err) {
      next(err);
    }
  }
);

clinicianRouter.get('/patients/:patientId/trends', async (req: AuthenticatedRequest, res, next) => {
  try {
    const clinicianId = getClinicianIdOrThrow(req);
    const patientId = String(req.params.patientId);
    await assertClinicianAssignedToPatient(clinicianId, patientId);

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

clinicianRouter.get(
  '/patients/:patientId/thresholds',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const clinicianId = getClinicianIdOrThrow(req);
      const patientId = String(req.params.patientId);
      await assertClinicianAssignedToPatient(clinicianId, patientId);

      const thresholds = await prisma.threshold.findMany({
        where: { patientId },
        orderBy: { measurementType: 'asc' },
        include: {
          configuredBy: { include: { user: { select: { fullName: true } } } },
        },
      });

      res.json({
        success: true,
        data: { thresholds, measurementSpecs: MEASUREMENT_SPECS },
      });
    } catch (err) {
      next(err);
    }
  }
);

clinicianRouter.put(
  '/patients/:patientId/thresholds',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const clinicianId = getClinicianIdOrThrow(req);
      const patientId = String(req.params.patientId);
      await assertClinicianAssignedToPatient(clinicianId, patientId);

      const input = upsertThresholdSchema.parse(req.body);
      const spec = MEASUREMENT_SPECS[input.measurementType];
      const lower = input.lowerBound ?? null;
      const upper = input.upperBound ?? null;

      if (lower === null && upper === null) {
        throw new AppError(
          400,
          'Please configure at least a lower boundary or an upper boundary.'
        );
      }

      if (lower !== null && upper !== null && lower >= upper) {
        throw new AppError(400, 'Lower boundary must be strictly less than upper boundary.');
      }

      const unit = input.unit ?? spec.canonicalUnit;

      const threshold = await prisma.threshold.upsert({
        where: {
          patientId_measurementType: {
            patientId,
            measurementType: input.measurementType,
          },
        },
        create: {
          patientId,
          measurementType: input.measurementType,
          lowerBound: lower,
          upperBound: upper,
          unit,
          priority: input.priority,
          label: input.label?.trim() || `${spec.shortLabel} monitoring boundary`,
          requiresConfirmation: input.requiresConfirmation,
          isActive: input.isActive,
          isDemoDefault: input.isDemoDefault,
          configuredById: clinicianId,
        },
        update: {
          lowerBound: lower,
          upperBound: upper,
          unit,
          priority: input.priority,
          ...(input.label !== undefined ? { label: input.label?.trim() || null } : {}),
          requiresConfirmation: input.requiresConfirmation,
          isActive: input.isActive,
          isDemoDefault: false,
          configuredById: clinicianId,
        },
        include: {
          configuredBy: { include: { user: { select: { fullName: true } } } },
        },
      });

      await recordAuditLog({
        actorUserId: req.user!.userId,
        actorRole: req.user!.role,
        entityType: 'THRESHOLD',
        entityId: threshold.id,
        action: 'THRESHOLD_CONFIGURED',
        summary: `Configured ${spec.shortLabel} threshold (min: ${lower ?? 'none'}, max: ${upper ?? 'none'} ${unit}, active: ${threshold.isActive}).`,
        metadata: {
          patientId,
          measurementType: input.measurementType,
          lowerBound: lower,
          upperBound: upper,
          priority: threshold.priority,
          isActive: threshold.isActive,
          requiresConfirmation: threshold.requiresConfirmation,
        },
        ipAddress: req.ip,
      });

      res.json({ success: true, data: { threshold } });
    } catch (err) {
      next(err);
    }
  }
);

clinicianRouter.get('/alerts', async (req: AuthenticatedRequest, res, next) => {
  try {
    const clinicianId = getClinicianIdOrThrow(req);
    const statusParam =
      typeof req.query.status === 'string' && req.query.status !== 'ALL'
        ? (req.query.status as AlertStatus)
        : undefined;
    const priorityParam =
      typeof req.query.priority === 'string' && req.query.priority !== 'ALL'
        ? (req.query.priority as AlertPriority)
        : undefined;
    const patientIdParam =
      typeof req.query.patientId === 'string' && req.query.patientId
        ? req.query.patientId
        : undefined;

    const assignments = await prisma.patientClinicianAssignment.findMany({
      where: { clinicianId, active: true },
      select: { patientId: true },
    });
    const assignedIds = assignments.map((a) => a.patientId);

    if (patientIdParam && !assignedIds.includes(patientIdParam)) {
      throw new AppError(403, 'You are not authorised to view alerts for this patient.');
    }

    const alertTypeParam =
      typeof req.query.alertType === 'string' && req.query.alertType !== 'ALL'
        ? (req.query.alertType as 'THRESHOLD_BREACH' | 'MISSED_READING')
        : undefined;

    const alerts = await prisma.alert.findMany({
      where: {
        patientId: patientIdParam ? patientIdParam : { in: assignedIds },
        ...(statusParam ? { status: statusParam } : {}),
        ...(priorityParam ? { priority: priorityParam } : {}),
        ...(alertTypeParam ? { alertType: alertTypeParam } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        patient: {
          include: { user: { select: { fullName: true, email: true, phone: true } } },
        },
        reminder: {
          select: {
            id: true,
            measurementType: true,
            dueAt: true,
            reminderAttempts: true,
            firstRemindedAt: true,
            secondRemindedAt: true,
            escalatedAt: true,
            scheduledTime: true,
            status: true,
          },
        },
        measurement: {
          include: {
            device: { select: { name: true, deviceCode: true, isSimulated: true } },
            confirmations: { orderBy: { requestedAt: 'desc' }, take: 1 },
          },
        },
        acknowledgedBy: { include: { user: { select: { fullName: true } } } },
        reviewedBy: { include: { user: { select: { fullName: true } } } },
        closedBy: { include: { user: { select: { fullName: true } } } },
      },
    });

    res.json({ success: true, data: { alerts } });
  } catch (err) {
    next(err);
  }
});

clinicianRouter.get('/alerts/:alertId/audit', async (req: AuthenticatedRequest, res, next) => {
  try {
    const clinicianId = getClinicianIdOrThrow(req);
    const alert = await prisma.alert.findUnique({ where: { id: String(req.params.alertId) } });
    if (!alert) throw new AppError(404, 'Alert not found.');

    await assertClinicianAssignedToPatient(clinicianId, alert.patientId);

    const orClauses: Array<{ entityType: string; entityId: string }> = [
      { entityType: 'ALERT', entityId: alert.id },
    ];
    if (alert.measurementId) {
      orClauses.push({ entityType: 'MEASUREMENT', entityId: alert.measurementId });
    }
    if (alert.reminderId) {
      orClauses.push({ entityType: 'REMINDER', entityId: alert.reminderId });
    }

    const logs = await prisma.auditLog.findMany({
      where: { OR: orClauses },
      orderBy: { createdAt: 'desc' },
      include: { actor: { select: { fullName: true, role: true } } },
    });

    res.json({ success: true, data: { logs } });
  } catch (err) {
    next(err);
  }
});

async function transitionAlertStatus(
  req: AuthenticatedRequest,
  targetStatus: 'ACKNOWLEDGED' | 'REVIEWED' | 'CLOSED'
) {
  const clinicianId = getClinicianIdOrThrow(req);
  const alertId = String(req.params.alertId);
  const input = alertActionNoteSchema.parse(req.body ?? {});

  const existing = await prisma.alert.findUnique({ where: { id: alertId } });
  if (!existing) throw new AppError(404, 'Alert not found.');

  await assertClinicianAssignedToPatient(clinicianId, existing.patientId);

  const now = new Date();
  const updated = await prisma.alert.update({
    where: { id: alertId },
    data: {
      status: targetStatus,
      ...(targetStatus === 'ACKNOWLEDGED'
        ? { acknowledgedAt: existing.acknowledgedAt ?? now, acknowledgedById: clinicianId }
        : {}),
      ...(targetStatus === 'REVIEWED'
        ? {
            acknowledgedAt: existing.acknowledgedAt ?? now,
            acknowledgedById: existing.acknowledgedById ?? clinicianId,
            reviewedAt: now,
            reviewedById: clinicianId,
          }
        : {}),
      ...(targetStatus === 'CLOSED'
        ? {
            acknowledgedAt: existing.acknowledgedAt ?? now,
            acknowledgedById: existing.acknowledgedById ?? clinicianId,
            reviewedAt: existing.reviewedAt ?? now,
            reviewedById: existing.reviewedById ?? clinicianId,
            closedAt: now,
            closedById: clinicianId,
            resolutionNote: input.note?.trim() || existing.resolutionNote,
          }
        : {}),
      ...(input.note?.trim() && targetStatus !== 'CLOSED'
        ? { resolutionNote: input.note.trim() }
        : {}),
    },
    include: {
      patient: { include: { user: { select: { fullName: true } } } },
      acknowledgedBy: { include: { user: { select: { fullName: true } } } },
      reviewedBy: { include: { user: { select: { fullName: true } } } },
      closedBy: { include: { user: { select: { fullName: true } } } },
    },
  });

  await recordAuditLog({
    actorUserId: req.user!.userId,
    actorRole: req.user!.role,
    entityType: 'ALERT',
    entityId: alertId,
    action: `ALERT_${targetStatus}`,
    summary: `Clinician marked alert as ${targetStatus}.${input.note?.trim() ? ` Note: ${input.note.trim()}` : ''}`,
    metadata: {
      previousStatus: existing.status,
      newStatus: targetStatus,
      patientId: existing.patientId,
    },
    ipAddress: req.ip,
  });

  return updated;
}

clinicianRouter.post('/alerts/:alertId/acknowledge', async (req: AuthenticatedRequest, res, next) => {
  try {
    const alert = await transitionAlertStatus(req, 'ACKNOWLEDGED');
    res.json({ success: true, data: { alert } });
  } catch (err) {
    next(err);
  }
});

clinicianRouter.post('/alerts/:alertId/review', async (req: AuthenticatedRequest, res, next) => {
  try {
    const alert = await transitionAlertStatus(req, 'REVIEWED');
    res.json({ success: true, data: { alert } });
  } catch (err) {
    next(err);
  }
});

clinicianRouter.post('/alerts/:alertId/close', async (req: AuthenticatedRequest, res, next) => {
  try {
    const alert = await transitionAlertStatus(req, 'CLOSED');
    res.json({ success: true, data: { alert } });
  } catch (err) {
    next(err);
  }
});

clinicianRouter.post(
  '/patients/:patientId/request-confirmation',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const clinicianId = getClinicianIdOrThrow(req);
      const patientId = String(req.params.patientId);
      await assertClinicianAssignedToPatient(clinicianId, patientId);

      const input = requestConfirmationSchema.parse(req.body);
      const measurement = await prisma.measurement.findUnique({
        where: { id: input.measurementId },
      });

      if (!measurement || measurement.patientId !== patientId) {
        throw new AppError(404, 'Measurement not found for this patient.');
      }

      const result = await prisma.$transaction(async (tx) => {
        const existingPending = await tx.measurementConfirmation.findFirst({
          where: { measurementId: measurement.id, status: 'PENDING' },
        });
        if (existingPending) {
          return existingPending;
        }

        const confirmation = await tx.measurementConfirmation.create({
          data: {
            measurementId: measurement.id,
            requestedById: req.user!.userId,
            status: 'PENDING',
            reason:
              input.reason?.trim() ||
              'Your care team requested verification of this measurement. Please confirm whether it was recorded accurately.',
          },
        });

        await tx.measurement.update({
          where: { id: measurement.id },
          data: { status: 'AWAITING_CONFIRMATION' },
        });

        await tx.alert.updateMany({
          where: {
            measurementId: measurement.id,
            status: { in: ['NEW', 'ACKNOWLEDGED'] },
          },
          data: { status: 'AWAITING_CONFIRMATION' },
        });

        await recordAuditLog(
          {
            actorUserId: req.user!.userId,
            actorRole: req.user!.role,
            entityType: 'CONFIRMATION',
            entityId: confirmation.id,
            action: 'CONFIRMATION_REQUESTED',
            summary: `Clinician requested confirmation for ${measurement.type} reading (${measurement.value} ${measurement.unit}).`,
            metadata: { patientId, measurementId: measurement.id },
            ipAddress: req.ip,
          },
          tx
        );

        return confirmation;
      });

      await syncPatientReminders(patientId);

      res.status(201).json({ success: true, data: { confirmation: result } });
    } catch (err) {
      next(err);
    }
  }
);

clinicianRouter.post('/patients/:patientId/notes', async (req: AuthenticatedRequest, res, next) => {
  try {
    const clinicianId = getClinicianIdOrThrow(req);
    const patientId = String(req.params.patientId);
    await assertClinicianAssignedToPatient(clinicianId, patientId);

    const input = followUpNoteSchema.parse(req.body);

    const note = await prisma.followUpNote.create({
      data: {
        patientId,
        clinicianId,
        alertId: input.alertId ?? null,
        category: input.category,
        content: input.content.trim(),
      },
      include: {
        clinician: { include: { user: { select: { fullName: true } } } },
        alert: { select: { id: true, title: true, status: true } },
      },
    });

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      entityType: 'FOLLOW_UP_NOTE',
      entityId: note.id,
      action: 'FOLLOW_UP_NOTE_CREATED',
      summary: `Clinician recorded a ${input.category} note.`,
      metadata: { patientId, alertId: input.alertId ?? null },
      ipAddress: req.ip,
    });

    res.status(201).json({ success: true, data: { note } });
  } catch (err) {
    next(err);
  }
});

clinicianRouter.post(
  '/patients/:patientId/follow-up-calls',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const clinicianId = getClinicianIdOrThrow(req);
      const patientId = String(req.params.patientId);
      await assertClinicianAssignedToPatient(clinicianId, patientId);

      const input = followUpCallSchema.parse(req.body);
      const patient = await prisma.patientProfile.findUniqueOrThrow({
        where: { id: patientId },
        include: { user: { select: { id: true, fullName: true, phone: true } } },
      });

      const attemptedAt = new Date();
      const referenceId = `DEMO-CALL-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const providerResult = {
        providerMode: 'DEMO_MANUAL_LOG' as const,
        realCallPlaced: false as const,
        outcome: input.outcome,
        recordedAt: attemptedAt.toISOString(),
        referenceId,
      };

      const outcomeText =
        input.outcome === 'COMPLETED'
          ? 'completed'
          : input.outcome === 'UNSUCCESSFUL'
            ? 'unsuccessful'
            : 'attempted';

      const content =
        `[DEMO FOLLOW-UP CALL — NO REAL CALL PLACED] Outcome: ${outcomeText.toUpperCase()}.` +
        (input.note?.trim() ? ` ${input.note.trim()}` : '');

      const note = await prisma.followUpNote.create({
        data: {
          patientId,
          clinicianId,
          alertId: input.alertId ?? null,
          category: 'CALL_FOLLOW_UP',
          content,
          callOutcome: input.outcome,
          callAttemptedAt: attemptedAt,
          isDemoCall: true,
        },
        include: {
          clinician: { include: { user: { select: { fullName: true } } } },
          alert: { select: { id: true, title: true, status: true, alertType: true } },
        },
      });

      await recordAuditLog({
        actorUserId: req.user!.userId,
        actorRole: req.user!.role,
        entityType: 'CALL_FOLLOW_UP',
        entityId: note.id,
        action: `DEMO_CALL_${input.outcome}`,
        summary: `Demo follow-up call logged as ${outcomeText} for ${patient.user.fullName} (ref: ${providerResult.referenceId}). No real phone call was placed.`,
        metadata: {
          patientId,
          alertId: input.alertId ?? null,
          outcome: input.outcome,
          providerMode: providerResult.providerMode,
          realCallPlaced: false,
          referenceId: providerResult.referenceId,
        },
        ipAddress: req.ip,
      });

      res.status(201).json({
        success: true,
        data: {
          note,
          callRecord: providerResult,
          disclaimer:
            'Demo call workflow only. No real phone call was placed. Real automated calling requires an authorised calling provider and documented consent.',
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

clinicianRouter.get('/patients/:patientId/notes', async (req: AuthenticatedRequest, res, next) => {
  try {
    const clinicianId = getClinicianIdOrThrow(req);
    const patientId = String(req.params.patientId);
    await assertClinicianAssignedToPatient(clinicianId, patientId);

    const notes = await prisma.followUpNote.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      include: {
        clinician: { include: { user: { select: { fullName: true } } } },
        alert: { select: { id: true, title: true, status: true } },
      },
    });

    res.json({ success: true, data: { notes } });
  } catch (err) {
    next(err);
  }
});
