import { Router } from 'express';
import { z } from 'zod';
import { ReminderStatus } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { recordAuditLog } from '../lib/audit.js';
import {
  assertPatientAccess,
  AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  classifyMeasurementDataState,
  REMINDER_INCLUDE,
  runMissedReadingCheck,
  syncPatientReminders,
} from '../services/reminderService.js';
import { MeasurementType } from '@prisma/client';
import { MEASUREMENT_SPECS } from '../lib/units.js';

export const remindersRouter = Router();

remindersRouter.use(requireAuth);

const updateReminderSchema = z.object({
  status: z.enum(['PENDING', 'OVERDUE', 'SUBMITTED', 'DISMISSED']).optional(),
  expectedFrequencyHours: z.coerce.number().int().min(1).max(720).optional(),
  scheduledTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'scheduledTime must be in HH:MM format.')
    .nullable()
    .optional(),
  firstReminderDelayMinutes: z.coerce.number().int().min(0).max(10080).optional(),
  secondReminderDelayMinutes: z.coerce.number().int().min(0).max(10080).optional(),
  escalationDelayMinutes: z.coerce.number().int().min(0).max(10080).optional(),
  isScheduleEnabled: z.boolean().optional(),
  dueAt: z.string().datetime().optional(),
  sendReminder: z.boolean().optional(),
  message: z.string().max(300).optional(),
});

const configureScheduleSchema = z.object({
  patientId: z.string().min(1),
  measurementType: z.nativeEnum(MeasurementType),
  expectedFrequencyHours: z.coerce.number().int().min(1).max(720).default(24),
  scheduledTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'scheduledTime must be in HH:MM format.')
    .nullable()
    .optional(),
  firstReminderDelayMinutes: z.coerce.number().int().min(0).max(10080).default(30),
  secondReminderDelayMinutes: z.coerce.number().int().min(0).max(10080).default(60),
  escalationDelayMinutes: z.coerce.number().int().min(0).max(10080).default(60),
  dueAt: z.string().datetime().optional(),
  isScheduleEnabled: z.boolean().default(true),
});

remindersRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user!;

    if (user.role === 'PATIENT') {
      if (!user.patientProfileId) {
        throw new AppError(404, 'Patient profile not found.');
      }
      const reminders = await syncPatientReminders(user.patientProfileId);
      const enriched = reminders.map((r) => ({
        ...r,
        dataState: classifyMeasurementDataState(r),
      }));
      res.json({ success: true, data: { reminders: enriched } });
      return;
    }

    // Clinician: fetch reminders across assigned patients (or filtered by patientId)
    const patientIdFilter =
      typeof req.query.patientId === 'string' && req.query.patientId ? req.query.patientId : undefined;

    if (patientIdFilter) {
      await assertPatientAccess(user, patientIdFilter);
      const reminders = await syncPatientReminders(patientIdFilter);
      const patient = await prisma.patientProfile.findUniqueOrThrow({
        where: { id: patientIdFilter },
        include: { user: { select: { fullName: true, email: true } } },
      });
      res.json({
        success: true,
        data: {
          reminders: reminders.map((r) => ({
            ...r,
            patient: {
              id: patient.id,
              patientCode: patient.patientCode,
              primaryCondition: patient.primaryCondition,
              fullName: patient.user.fullName,
              email: patient.user.email,
            },
            dataState: classifyMeasurementDataState(r),
          })),
        },
      });
      return;
    }

    const assignments = await prisma.patientClinicianAssignment.findMany({
      where: { clinicianId: user.clinicianProfileId!, active: true },
      select: { patientId: true },
    });

    const patientIds = assignments.map((a) => a.patientId);
    for (const pid of patientIds) {
      await syncPatientReminders(pid);
    }

    const reminders = await prisma.reminder.findMany({
      where: { patientId: { in: patientIds } },
      include: {
        ...REMINDER_INCLUDE,
        patient: {
          include: { user: { select: { fullName: true, email: true } } },
        },
      },
      orderBy: [{ status: 'asc' }, { dueAt: 'asc' }],
    });

    res.json({
      success: true,
      data: {
        reminders: reminders.map((r) => ({
          id: r.id,
          patientId: r.patientId,
          assignedByClinicianId: r.assignedByClinicianId,
          assignedByClinician: r.assignedByClinician,
          measurementType: r.measurementType,
          expectedFrequencyHours: r.expectedFrequencyHours,
          scheduledTime: r.scheduledTime,
          firstReminderDelayMinutes: r.firstReminderDelayMinutes,
          secondReminderDelayMinutes: r.secondReminderDelayMinutes,
          escalationDelayMinutes: r.escalationDelayMinutes,
          isScheduleEnabled: r.isScheduleEnabled,
          reminderAttempts: r.reminderAttempts,
          dueAt: r.dueAt,
          status: r.status,
          lastMeasurementAt: r.lastMeasurementAt,
          lastRemindedAt: r.lastRemindedAt,
          firstRemindedAt: r.firstRemindedAt,
          secondRemindedAt: r.secondRemindedAt,
          acknowledgedAt: r.acknowledgedAt,
          escalatedAt: r.escalatedAt,
          cancelledAt: r.cancelledAt,
          message: r.message,
          updatedAt: r.updatedAt,
          patient: {
            id: r.patient.id,
            patientCode: r.patient.patientCode,
            primaryCondition: r.patient.primaryCondition,
            fullName: r.patient.user.fullName,
            email: r.patient.user.email,
          },
          dataState: classifyMeasurementDataState(r),
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

remindersRouter.put(
  '/schedule',
  requireRole('CLINICIAN'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = configureScheduleSchema.parse(req.body);
      await assertPatientAccess(req.user!, input.patientId);

      const spec = MEASUREMENT_SPECS[input.measurementType];
      const now = new Date();
      let dueAt: Date;

      if (input.dueAt) {
        dueAt = new Date(input.dueAt);
        if (Number.isNaN(dueAt.getTime())) {
          throw new AppError(400, 'Invalid dueAt timestamp.');
        }
      } else if (input.scheduledTime) {
        const [hh, mm] = input.scheduledTime.split(':').map(Number);
        dueAt = new Date(now);
        dueAt.setHours(hh, mm, 0, 0);
        if (dueAt.getTime() <= now.getTime()) {
          dueAt.setDate(dueAt.getDate() + 1);
        }
      } else {
        dueAt = new Date(now.getTime() + input.expectedFrequencyHours * 3600 * 1000);
      }

      const clinicianId = req.user!.clinicianProfileId!;
      const latestReading = await prisma.measurement.findFirst({
        where: { patientId: input.patientId, type: input.measurementType },
        orderBy: { measuredAt: 'desc' },
        select: { measuredAt: true },
      });
      const status: ReminderStatus = dueAt.getTime() < now.getTime() ? 'OVERDUE' : 'PENDING';
      const existing = await prisma.reminder.findUnique({
        where: {
          patientId_measurementType: {
            patientId: input.patientId,
            measurementType: input.measurementType,
          },
        },
        select: { id: true },
      });

      const reminder = await prisma.reminder.upsert({
        where: {
          patientId_measurementType: {
            patientId: input.patientId,
            measurementType: input.measurementType,
          },
        },
        create: {
          patientId: input.patientId,
          assignedByClinicianId: clinicianId,
          measurementType: input.measurementType,
          expectedFrequencyHours: input.expectedFrequencyHours,
          scheduledTime: input.scheduledTime ?? null,
          firstReminderDelayMinutes: input.firstReminderDelayMinutes,
          secondReminderDelayMinutes: input.secondReminderDelayMinutes,
          escalationDelayMinutes: input.escalationDelayMinutes,
          dueAt,
          status,
          lastMeasurementAt: latestReading?.measuredAt ?? null,
          isScheduleEnabled: input.isScheduleEnabled,
          message: `Scheduled ${spec.shortLabel} reading${input.scheduledTime ? ` at ${input.scheduledTime}` : ''} every ${input.expectedFrequencyHours}h.`,
        },
        update: {
          assignedByClinicianId: clinicianId,
          expectedFrequencyHours: input.expectedFrequencyHours,
          scheduledTime: input.scheduledTime ?? null,
          firstReminderDelayMinutes: input.firstReminderDelayMinutes,
          secondReminderDelayMinutes: input.secondReminderDelayMinutes,
          escalationDelayMinutes: input.escalationDelayMinutes,
          dueAt,
          status,
          lastMeasurementAt: latestReading?.measuredAt ?? null,
          isScheduleEnabled: input.isScheduleEnabled,
          reminderAttempts: 0,
          firstRemindedAt: null,
          secondRemindedAt: null,
          acknowledgedAt: null,
          escalatedAt: null,
          message: `Scheduled ${spec.shortLabel} reading${input.scheduledTime ? ` at ${input.scheduledTime}` : ''} every ${input.expectedFrequencyHours}h.`,
        },
        include: REMINDER_INCLUDE,
      });

      await recordAuditLog({
        actorUserId: req.user!.userId,
        actorRole: req.user!.role,
        entityType: 'REMINDER',
        entityId: reminder.id,
        action: existing ? 'REMINDER_SCHEDULE_CONFIGURED' : 'REMINDER_ASSIGNED_BY_CLINICIAN',
        summary: existing
          ? `Updated ${spec.shortLabel} reading schedule (every ${input.expectedFrequencyHours}h, delays: ${input.firstReminderDelayMinutes}m / ${input.secondReminderDelayMinutes}m / ${input.escalationDelayMinutes}m).`
          : `Assigned ${spec.shortLabel} measurement reminder to patient (every ${input.expectedFrequencyHours}h).`,
        metadata: {
          patientId: input.patientId,
          measurementType: input.measurementType,
          scheduledTime: input.scheduledTime ?? null,
          dueAt: dueAt.toISOString(),
          isScheduleEnabled: input.isScheduleEnabled,
        },
        ipAddress: req.ip,
      });

      res.status(existing ? 200 : 201).json({
        success: true,
        data: {
          created: !existing,
          reminder: {
            ...reminder,
            dataState: classifyMeasurementDataState(reminder),
          },
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

remindersRouter.post(
  '/run-check',
  requireRole('CLINICIAN'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const patientId =
        typeof req.body?.patientId === 'string' && req.body.patientId
          ? req.body.patientId
          : undefined;

      if (patientId) {
        await assertPatientAccess(req.user!, patientId);
        const summary = await runMissedReadingCheck(new Date(), patientId);
        res.json({ success: true, data: { summary } });
        return;
      }

      const assignments = await prisma.patientClinicianAssignment.findMany({
        where: { clinicianId: req.user!.clinicianProfileId!, active: true },
        select: { patientId: true },
      });

      const aggregate = {
        checked: 0,
        firstRemindersSent: 0,
        secondRemindersSent: 0,
        escalationsCreated: 0,
        emailsProcessed: 0,
        cancelledOnCheck: 0,
      };
      for (const a of assignments) {
        const s = await runMissedReadingCheck(new Date(), a.patientId);
        aggregate.checked += s.checked;
        aggregate.firstRemindersSent += s.firstRemindersSent;
        aggregate.secondRemindersSent += s.secondRemindersSent;
        aggregate.escalationsCreated += s.escalationsCreated;
        aggregate.emailsProcessed += s.emailsProcessed;
        aggregate.cancelledOnCheck += s.cancelledOnCheck;
      }
      res.json({ success: true, data: { summary: aggregate } });
    } catch (err) {
      next(err);
    }
  }
);

remindersRouter.patch('/:reminderId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const reminderId = String(req.params.reminderId);
    const input = updateReminderSchema.parse(req.body);

    const existing = await prisma.reminder.findUnique({ where: { id: reminderId } });
    if (!existing) {
      throw new AppError(404, 'Reminder not found.');
    }

    await assertPatientAccess(req.user!, existing.patientId);

    const updated = await prisma.reminder.update({
      where: { id: reminderId },
      data: {
        ...(input.status ? { status: input.status as ReminderStatus } : {}),
        ...(input.expectedFrequencyHours
          ? { expectedFrequencyHours: input.expectedFrequencyHours }
          : {}),
        ...(input.scheduledTime !== undefined ? { scheduledTime: input.scheduledTime } : {}),
        ...(input.firstReminderDelayMinutes !== undefined
          ? { firstReminderDelayMinutes: input.firstReminderDelayMinutes }
          : {}),
        ...(input.secondReminderDelayMinutes !== undefined
          ? { secondReminderDelayMinutes: input.secondReminderDelayMinutes }
          : {}),
        ...(input.escalationDelayMinutes !== undefined
          ? { escalationDelayMinutes: input.escalationDelayMinutes }
          : {}),
        ...(input.isScheduleEnabled !== undefined
          ? { isScheduleEnabled: input.isScheduleEnabled }
          : {}),
        ...(input.dueAt ? { dueAt: new Date(input.dueAt) } : {}),
        ...(input.sendReminder ? { lastRemindedAt: new Date() } : {}),
        ...(input.message ? { message: input.message.trim() } : {}),
      },
      include: REMINDER_INCLUDE,
    });

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      entityType: 'REMINDER',
      entityId: reminderId,
      action: input.sendReminder ? 'REMINDER_SENT' : 'REMINDER_UPDATED',
      summary: input.sendReminder
        ? `Follow-up reminder marked sent for missing ${existing.measurementType} reading (non-clinical reminder).`
        : `Reminder updated for ${existing.measurementType} (status: ${updated.status}).`,
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      data: {
        reminder: {
          ...updated,
          dataState: classifyMeasurementDataState(updated),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

remindersRouter.delete(
  '/:reminderId',
  requireRole('CLINICIAN'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const reminderId = String(req.params.reminderId);
      const existing = await prisma.reminder.findUnique({ where: { id: reminderId } });
      if (!existing) {
        throw new AppError(404, 'Reminder not found.');
      }

      await assertPatientAccess(req.user!, existing.patientId);

      await prisma.inAppNotification.updateMany({
        where: { reminderId, cancelled: false },
        data: { cancelled: true },
      });

      await prisma.reminder.delete({ where: { id: reminderId } });

      await recordAuditLog({
        actorUserId: req.user!.userId,
        actorRole: req.user!.role,
        entityType: 'REMINDER',
        entityId: reminderId,
        action: 'REMINDER_REMOVED_BY_CLINICIAN',
        summary: `Clinician removed ${existing.measurementType} measurement reminder for patient.`,
        metadata: { patientId: existing.patientId, measurementType: existing.measurementType },
        ipAddress: req.ip,
      });

      res.json({
        success: true,
        data: { deleted: true, reminderId },
      });
    } catch (err) {
      next(err);
    }
  }
);
