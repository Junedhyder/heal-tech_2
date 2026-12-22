import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { recordAuditLog } from '../lib/audit.js';
import { assertPatientAccess, AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { getEmailMode } from '../services/emailService.js';

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.userId;
    const includeRead = req.query.includeRead !== 'false';

    const notifications = await prisma.inAppNotification.findMany({
      where: {
        userId,
        cancelled: false,
        ...(includeRead ? {} : { isRead: false }),
      },
      orderBy: { createdAt: 'desc' },
      take: 40,
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            user: { select: { fullName: true } },
          },
        },
        reminder: {
          select: {
            id: true,
            measurementType: true,
            status: true,
            dueAt: true,
            reminderAttempts: true,
            acknowledgedAt: true,
          },
        },
        alert: {
          select: {
            id: true,
            alertType: true,
            status: true,
            title: true,
          },
        },
      },
    });

    const unreadCount = notifications.filter((n) => !n.isRead).length;
    const unacknowledgedCount = notifications.filter((n) => !n.acknowledgedAt).length;

    res.json({
      success: true,
      data: {
        notifications,
        unreadCount,
        unacknowledgedCount,
      },
    });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.get('/emails', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user!;
    let whereClause: Record<string, any> = {};

    if (user.role === 'PATIENT') {
      whereClause = { userId: user.userId };
    } else {
      const patientId = typeof req.query.patientId === 'string' ? req.query.patientId : undefined;
      if (patientId) {
        await assertPatientAccess(user, patientId);
        whereClause = { patientId };
      } else {
        const assignments = await prisma.patientClinicianAssignment.findMany({
          where: { clinicianId: user.clinicianProfileId!, active: true },
          select: { patientId: true },
        });
        const assignedIds = assignments.map((a) => a.patientId);
        whereClause = {
          OR: [{ userId: user.userId }, { patientId: { in: assignedIds } }],
        };
      }
    }

    const emailLogs = await prisma.emailNotificationLog.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        patient: {
          select: { id: true, patientCode: true, user: { select: { fullName: true } } },
        },
      },
    });

    res.json({
      success: true,
      data: {
        emailMode: getEmailMode(),
        disclaimer:
          getEmailMode() === 'demo'
            ? 'DEMO MODE – Email credentials are not configured. No real emails are sent.'
            : 'SMTP email provider is configured.',
        emailLogs,
      },
    });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/:notificationId/read', async (req: AuthenticatedRequest, res, next) => {
  try {
    const notificationId = String(req.params.notificationId);
    const existing = await prisma.inAppNotification.findUnique({
      where: { id: notificationId },
    });
    if (!existing) {
      throw new AppError(404, 'Notification not found.');
    }
    if (existing.userId !== req.user!.userId) {
      throw new AppError(403, 'You may only update your own notifications.');
    }

    const updated = await prisma.inAppNotification.update({
      where: { id: notificationId },
      data: { isRead: true, readAt: existing.readAt ?? new Date() },
    });

    res.json({ success: true, data: { notification: updated } });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post(
  '/:notificationId/acknowledge',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const notificationId = String(req.params.notificationId);
      const existing = await prisma.inAppNotification.findUnique({
        where: { id: notificationId },
      });
      if (!existing) {
        throw new AppError(404, 'Notification not found.');
      }
      if (existing.userId !== req.user!.userId) {
        throw new AppError(403, 'You may only acknowledge your own notifications.');
      }

      const now = new Date();
      const updated = await prisma.inAppNotification.update({
        where: { id: notificationId },
        data: {
          isRead: true,
          readAt: existing.readAt ?? now,
          acknowledgedAt: existing.acknowledgedAt ?? now,
        },
      });

      if (existing.reminderId) {
        await prisma.reminder.update({
          where: { id: existing.reminderId },
          data: { acknowledgedAt: now },
        });
      }

      await recordAuditLog({
        actorUserId: req.user!.userId,
        actorRole: req.user!.role,
        entityType: 'NOTIFICATION',
        entityId: updated.id,
        action: 'NOTIFICATION_ACKNOWLEDGED',
        summary: `User acknowledged notification: ${updated.title}`,
        metadata: { reminderId: existing.reminderId ?? null },
        ipAddress: req.ip,
      });

      res.json({ success: true, data: { notification: updated } });
    } catch (err) {
      next(err);
    }
  }
);

notificationsRouter.post('/read-all', async (req: AuthenticatedRequest, res, next) => {
  try {
    await prisma.inAppNotification.updateMany({
      where: { userId: req.user!.userId, isRead: false, cancelled: false },
      data: { isRead: true, readAt: new Date() },
    });
    res.json({ success: true, data: { message: 'All notifications marked as read.' } });
  } catch (err) {
    next(err);
  }
});
