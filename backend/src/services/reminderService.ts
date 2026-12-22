import { Reminder, ReminderStatus } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { MEASUREMENT_SPECS } from '../lib/units.js';
import { recordAuditLog } from '../lib/audit.js';
import { env } from '../config/env.js';
import {
  buildClinicianFollowUpEmail,
  buildPatientReminderEmail,
  buildReminderMessage,
  normalizeLang,
} from '../lib/i18nMessages.js';
import { sendOrRecordEmail } from './emailService.js';

export const REMINDER_INCLUDE = {
  assignedByClinician: {
    select: {
      id: true,
      specialty: true,
      user: { select: { fullName: true } },
    },
  },
} as const;

export type ReminderWithClinician = Reminder & {
  assignedByClinician: {
    id: string;
    specialty: string;
    user: { fullName: string };
  } | null;
};

function computeNextDueAtFromSchedule(
  baseDate: Date,
  freqHours: number,
  scheduledTime?: string | null
): Date {
  const due = new Date(baseDate.getTime() + freqHours * 3600 * 1000);
  if (scheduledTime && /^\d{2}:\d{2}$/.test(scheduledTime)) {
    const [hh, mm] = scheduledTime.split(':').map(Number);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      const candidate = new Date(baseDate);
      candidate.setHours(hh, mm, 0, 0);
      const minGapMs = Math.min(6, Math.max(1, freqHours / 2)) * 3600 * 1000;
      if (candidate.getTime() <= baseDate.getTime() + minGapMs) {
        candidate.setTime(candidate.getTime() + Math.max(24, freqHours) * 3600 * 1000);
      }
      return candidate;
    }
  }
  return due;
}

/**
 * Reconciles ONLY doctor-assigned reminder records for a patient from their actual stored measurements.
 * IMPORTANT:
 * - No default reminders are auto-created; only reminders explicitly assigned by an authorised clinician are tracked.
 * - Missing data is NEVER treated as zero or normal.
 * - Submitting a reading automatically cancels pending missed-reading reminders for that type.
 */
export async function syncPatientReminders(patientId: string): Promise<ReminderWithClinician[]> {
  const existingReminders = await prisma.reminder.findMany({
    where: { patientId },
    include: REMINDER_INCLUDE,
    orderBy: { measurementType: 'asc' },
  });

  if (existingReminders.length === 0) {
    return [];
  }

  const now = new Date();
  const updated: ReminderWithClinician[] = [];

  for (const existing of existingReminders) {
    const type = existing.measurementType;
    const spec = MEASUREMENT_SPECS[type];
    const freqHours = existing.expectedFrequencyHours ?? spec.expectedFrequencyHours;

    const latest = await prisma.measurement.findFirst({
      where: { patientId, type },
      orderBy: { measuredAt: 'desc' },
      select: { measuredAt: true, status: true },
    });

    const hadNewSubmission =
      latest &&
      (!existing.lastMeasurementAt ||
        latest.measuredAt.getTime() > existing.lastMeasurementAt.getTime());

    let status: ReminderStatus;
    let dueAt: Date;
    let message: string;
    let resetCycle = false;

    if (!latest) {
      status = existing.status === 'DISMISSED' ? 'DISMISSED' : 'OVERDUE';
      dueAt = existing.dueAt ?? now;
      message = `No ${spec.shortLabel.toLowerCase()} measurement submitted yet. Please record a reading when available.`;
    } else if (latest.status === 'AWAITING_CONFIRMATION') {
      status = 'AWAITING_CONFIRMATION';
      dueAt = computeNextDueAtFromSchedule(latest.measuredAt, freqHours, existing.scheduledTime);
      message = `Latest ${spec.shortLabel.toLowerCase()} reading is awaiting confirmation.`;
      if (hadNewSubmission) resetCycle = true;
    } else {
      dueAt = computeNextDueAtFromSchedule(latest.measuredAt, freqHours, existing.scheduledTime);
      if (existing.status === 'DISMISSED' && dueAt.getTime() < now.getTime()) {
        status = 'DISMISSED';
        message = `Reminder dismissed. Last ${spec.shortLabel.toLowerCase()} reading was recorded earlier.`;
      } else if (dueAt.getTime() < now.getTime()) {
        status = 'OVERDUE';
        const hoursAgo = Math.round((now.getTime() - latest.measuredAt.getTime()) / 3600000);
        message = `${spec.shortLabel} reading is overdue (last submitted ${hoursAgo}h ago).`;
      } else {
        const hoursUntilDue = (dueAt.getTime() - now.getTime()) / 3600000;
        status = hoursUntilDue <= 6 ? 'PENDING' : 'SUBMITTED';
        message =
          status === 'PENDING'
            ? `Next ${spec.shortLabel.toLowerCase()} reading is due soon.`
            : `${spec.shortLabel} reading submitted within the expected window.`;
        resetCycle = true;
      }
    }

    const keepConfiguredDueAt =
      !hadNewSubmission &&
      existing.status !== 'SUBMITTED' &&
      existing.dueAt &&
      (!latest || existing.dueAt.getTime() > latest.measuredAt.getTime());

    const effectiveDueAt = keepConfiguredDueAt ? existing.dueAt : dueAt;
    if (keepConfiguredDueAt && existing.status !== 'DISMISSED') {
      if (effectiveDueAt.getTime() < now.getTime() && status !== 'AWAITING_CONFIRMATION') {
        status = 'OVERDUE';
      } else if (effectiveDueAt.getTime() >= now.getTime() && status === 'OVERDUE') {
        status = 'PENDING';
      }
    }

    const shouldCancelPending =
      (resetCycle || Boolean(hadNewSubmission)) &&
      (existing.reminderAttempts > 0 ||
        existing.firstRemindedAt !== null ||
        existing.secondRemindedAt !== null);

    const record = await prisma.reminder.update({
      where: { id: existing.id },
      data: {
        dueAt: effectiveDueAt,
        status,
        lastMeasurementAt: latest?.measuredAt ?? null,
        message,
        ...(resetCycle || hadNewSubmission
          ? {
              reminderAttempts: 0,
              firstRemindedAt: null,
              secondRemindedAt: null,
              acknowledgedAt: null,
              escalatedAt: null,
              ...(shouldCancelPending ? { cancelledAt: now } : {}),
            }
          : {}),
      },
      include: REMINDER_INCLUDE,
    });

    if (shouldCancelPending) {
      await prisma.inAppNotification.updateMany({
        where: {
          reminderId: record.id,
          type: { in: ['REMINDER_FIRST', 'REMINDER_SECOND'] },
          cancelled: false,
        },
        data: { cancelled: true },
      });

      await recordAuditLog({
        actorRole: 'SYSTEM',
        entityType: 'REMINDER',
        entityId: record.id,
        action: 'REMINDER_CANCELLED_ON_SUBMISSION',
        summary: `Pending reminders cancelled for ${spec.shortLabel} because the patient submitted a reading.`,
        metadata: { patientId, measurementType: type },
      });
    }

    updated.push(record);
  }

  return updated;
}

export interface EscalationCycleSummary {
  checked: number;
  firstRemindersSent: number;
  secondRemindersSent: number;
  escalationsCreated: number;
  emailsProcessed: number;
  cancelledOnCheck: number;
}

/**
 * Evaluates all enabled, overdue reminders and executes:
 *  - Step 1: First in-app notification + EN/TE email (demo/SMTP) after dueAt + firstReminderDelayMinutes
 *  - Step 2: Second in-app notification + EN/TE email (demo/SMTP) if unacknowledged after secondReminderDelayMinutes
 *  - Step 3: Clinician notification + MISSED_READING alert + EN/TE follow-up email if still unsubmitted
 *
 * Strictly idempotent: uses unique dedupeKey / escalationKey constraints to avoid duplicates.
 */
export async function runMissedReadingCheck(
  now = new Date(),
  patientIdFilter?: string
): Promise<EscalationCycleSummary> {
  const summary: EscalationCycleSummary = {
    checked: 0,
    firstRemindersSent: 0,
    secondRemindersSent: 0,
    escalationsCreated: 0,
    emailsProcessed: 0,
    cancelledOnCheck: 0,
  };

  const reminders = await prisma.reminder.findMany({
    where: {
      isScheduleEnabled: true,
      status: { in: ['PENDING', 'OVERDUE'] },
      ...(patientIdFilter ? { patientId: patientIdFilter } : {}),
    },
    include: {
      patient: {
        include: {
          user: { select: { id: true, email: true, fullName: true, preferredLanguage: true } },
          assignments: {
            where: { active: true },
            orderBy: [{ isPrimary: 'desc' }, { assignedAt: 'asc' }],
            include: {
              clinician: {
                include: {
                  user: { select: { id: true, email: true, fullName: true, preferredLanguage: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  for (const reminder of reminders) {
    summary.checked += 1;
    const spec = MEASUREMENT_SPECS[reminder.measurementType];
    const patientLang = normalizeLang(reminder.patient.user.preferredLanguage);
    const dueMs = reminder.dueAt.getTime();
    const nowMs = now.getTime();

    const latestReading = await prisma.measurement.findFirst({
      where: {
        patientId: reminder.patientId,
        type: reminder.measurementType,
      },
      orderBy: { measuredAt: 'desc' },
      select: { measuredAt: true },
    });

    if (latestReading && latestReading.measuredAt.getTime() >= dueMs) {
      await prisma.inAppNotification.updateMany({
        where: {
          reminderId: reminder.id,
          type: { in: ['REMINDER_FIRST', 'REMINDER_SECOND'] },
          cancelled: false,
        },
        data: { cancelled: true },
      });
      await prisma.reminder.update({
        where: { id: reminder.id },
        data: {
          status: 'SUBMITTED',
          reminderAttempts: 0,
          firstRemindedAt: null,
          secondRemindedAt: null,
          acknowledgedAt: null,
          escalatedAt: null,
          cancelledAt: now,
          lastMeasurementAt: latestReading.measuredAt,
          message: `${spec.shortLabel} reading submitted within the expected window.`,
        },
      });
      summary.cancelledOnCheck += 1;
      continue;
    }

    if (nowMs < dueMs) {
      continue;
    }

    if (reminder.status === 'PENDING') {
      const firstMsg = buildReminderMessage(reminder.measurementType, 1, patientLang);
      await prisma.reminder.update({
        where: { id: reminder.id },
        data: { status: 'OVERDUE', message: firstMsg.message },
      });
    }

    const dueIso = reminder.dueAt.toISOString();
    const firstThresholdMs = dueMs + reminder.firstReminderDelayMinutes * 60 * 1000;

    // 1st reminder (in-app + email in patient's preferred language)
    if (!reminder.firstRemindedAt && nowMs >= firstThresholdMs) {
      const dedupeKey = `rem1:${reminder.id}:${dueIso}`;
      const existing = await prisma.inAppNotification.findUnique({ where: { dedupeKey } });

      if (!existing) {
        const msg = buildReminderMessage(reminder.measurementType, 1, patientLang);
        await prisma.inAppNotification.create({
          data: {
            userId: reminder.patient.user.id,
            patientId: reminder.patientId,
            reminderId: reminder.id,
            type: 'REMINDER_FIRST',
            title: msg.title,
            message: msg.message,
            dedupeKey,
            metadata: {
              measurementType: reminder.measurementType,
              dueAt: dueIso,
              attempt: 1,
              language: patientLang,
            },
          },
        });

        const emailTpl = buildPatientReminderEmail({
          patientName: reminder.patient.user.fullName,
          measurementType: reminder.measurementType,
          attempt: 1,
          dueAt: reminder.dueAt,
          language: patientLang,
        });
        await sendOrRecordEmail({
          recipientEmail: reminder.patient.user.email,
          recipientRole: 'PATIENT',
          userId: reminder.patient.user.id,
          patientId: reminder.patientId,
          reminderId: reminder.id,
          templateType: 'REMINDER_FIRST',
          language: patientLang,
          subject: emailTpl.subject,
          text: emailTpl.text,
          html: emailTpl.html,
          dedupeKey: `email-rem1:${reminder.id}:${dueIso}`,
        });
        summary.emailsProcessed += 1;

        await prisma.reminder.update({
          where: { id: reminder.id },
          data: {
            status: 'OVERDUE',
            reminderAttempts: 1,
            firstRemindedAt: now,
            lastRemindedAt: now,
            message: msg.message,
          },
        });

        await recordAuditLog({
          actorRole: 'SYSTEM',
          entityType: 'REMINDER',
          entityId: reminder.id,
          action: 'FIRST_REMINDER_SENT',
          summary: `First in-app + email reminder (${patientLang.toUpperCase()}) sent for missed ${spec.shortLabel} reading.`,
          metadata: { patientId: reminder.patientId, dueAt: dueIso, language: patientLang },
        });

        summary.firstRemindersSent += 1;
      }
      continue;
    }

    // 2nd reminder (skip if already acknowledged? No, keep reminder if still overdue & unsubmitted after delay)
    if (reminder.firstRemindedAt && !reminder.secondRemindedAt) {
      const secondThresholdMs =
        reminder.firstRemindedAt.getTime() + reminder.secondReminderDelayMinutes * 60 * 1000;

      if (nowMs >= secondThresholdMs) {
        const dedupeKey = `rem2:${reminder.id}:${dueIso}`;
        const existing = await prisma.inAppNotification.findUnique({ where: { dedupeKey } });

        if (!existing) {
          const msg = buildReminderMessage(reminder.measurementType, 2, patientLang);
          await prisma.inAppNotification.create({
            data: {
              userId: reminder.patient.user.id,
              patientId: reminder.patientId,
              reminderId: reminder.id,
              type: 'REMINDER_SECOND',
              title: msg.title,
              message: msg.message,
              dedupeKey,
              metadata: {
                measurementType: reminder.measurementType,
                dueAt: dueIso,
                attempt: 2,
                language: patientLang,
              },
            },
          });

          const emailTpl = buildPatientReminderEmail({
            patientName: reminder.patient.user.fullName,
            measurementType: reminder.measurementType,
            attempt: 2,
            dueAt: reminder.dueAt,
            language: patientLang,
          });
          await sendOrRecordEmail({
            recipientEmail: reminder.patient.user.email,
            recipientRole: 'PATIENT',
            userId: reminder.patient.user.id,
            patientId: reminder.patientId,
            reminderId: reminder.id,
            templateType: 'REMINDER_SECOND',
            language: patientLang,
            subject: emailTpl.subject,
            text: emailTpl.text,
            html: emailTpl.html,
            dedupeKey: `email-rem2:${reminder.id}:${dueIso}`,
          });
          summary.emailsProcessed += 1;

          await prisma.reminder.update({
            where: { id: reminder.id },
            data: {
              reminderAttempts: 2,
              secondRemindedAt: now,
              lastRemindedAt: now,
              message: msg.message,
            },
          });

          await recordAuditLog({
            actorRole: 'SYSTEM',
            entityType: 'REMINDER',
            entityId: reminder.id,
            action: 'SECOND_REMINDER_SENT',
            summary: `Second in-app + email reminder (${patientLang.toUpperCase()}) sent for overdue ${spec.shortLabel} reading.`,
            metadata: { patientId: reminder.patientId, dueAt: dueIso, language: patientLang },
          });

          summary.secondRemindersSent += 1;
        }
        continue;
      }
    }

    // Step 3: Notify assigned clinician (MISSED_READING alert + in-app notification + EN/TE email)
    if (reminder.secondRemindedAt && !reminder.escalatedAt) {
      const escalationThresholdMs =
        reminder.secondRemindedAt.getTime() + reminder.escalationDelayMinutes * 60 * 1000;

      if (nowMs >= escalationThresholdMs) {
        const escalationKey = `missed:${reminder.id}:${dueIso}`;
        const existingAlert = await prisma.alert.findUnique({ where: { escalationKey } });
        const primaryAssignment = reminder.patient.assignments[0];

        if (!existingAlert) {
          const alert = await prisma.alert.create({
            data: {
              alertType: 'MISSED_READING',
              patientId: reminder.patientId,
              measurementId: null,
              reminderId: reminder.id,
              escalationKey,
              dueAt: reminder.dueAt,
              assignedClinicianId: primaryAssignment?.clinicianId ?? null,
              title: `Missed ${spec.shortLabel} reading`,
              message: `${reminder.patient.user.fullName} has not submitted their scheduled ${spec.label} reading after ${reminder.reminderAttempts} reminders. Missing data is tracked separately from abnormal measurements and does not represent a diagnosis.`,
              measurementType: reminder.measurementType,
              value: null,
              unit: null,
              thresholdSummary: `Scheduled every ${reminder.expectedFrequencyHours}h${reminder.scheduledTime ? ` at ${reminder.scheduledTime}` : ''}`,
              breachDirection: null,
              priority: 'MODERATE',
              status: 'NEW',
            },
          });

          for (const assignment of reminder.patient.assignments) {
            const clinicianLang = normalizeLang(assignment.clinician.user.preferredLanguage);
            const notifKey = `esc:${alert.id}:${assignment.clinician.user.id}`;
            const dupNotif = await prisma.inAppNotification.findUnique({
              where: { dedupeKey: notifKey },
            });
            if (!dupNotif) {
              await prisma.inAppNotification.create({
                data: {
                  userId: assignment.clinician.user.id,
                  patientId: reminder.patientId,
                  reminderId: reminder.id,
                  alertId: alert.id,
                  type: 'ESCALATION_MISSED_READING',
                  title:
                    clinicianLang === 'te'
                      ? `ఫాలో-అప్: ${spec.shortLabel} రీడింగ్ మిస్ అయింది`
                      : `Escalation: Missed ${spec.shortLabel} reading`,
                  message:
                    clinicianLang === 'te'
                      ? `${reminder.patient.user.fullName} ${reminder.reminderAttempts} రిమైండర్‌ల తర్వాత కూడా ${spec.shortLabel} రీడింగ్ నమోదు చేయలేదు.`
                      : `${reminder.patient.user.fullName} missed a scheduled ${spec.shortLabel} reading after ${reminder.reminderAttempts} reminders. Follow-up may be needed.`,
                  dedupeKey: notifKey,
                  metadata: {
                    measurementType: reminder.measurementType,
                    dueAt: dueIso,
                    reminderAttempts: reminder.reminderAttempts,
                  },
                },
              });
            }

            const emailTpl = buildClinicianFollowUpEmail({
              clinicianName: assignment.clinician.user.fullName,
              patientName: reminder.patient.user.fullName,
              patientCode: reminder.patient.patientCode,
              measurementType: reminder.measurementType,
              dueAt: reminder.dueAt,
              reminderAttempts: reminder.reminderAttempts,
              language: clinicianLang,
            });
            await sendOrRecordEmail({
              recipientEmail: assignment.clinician.user.email,
              recipientRole: 'CLINICIAN',
              userId: assignment.clinician.user.id,
              patientId: reminder.patientId,
              reminderId: reminder.id,
              alertId: alert.id,
              templateType: 'CLINICIAN_FOLLOW_UP',
              language: clinicianLang,
              subject: emailTpl.subject,
              text: emailTpl.text,
              html: emailTpl.html,
              dedupeKey: `email-esc:${alert.id}:${assignment.clinician.user.id}`,
            });
            summary.emailsProcessed += 1;
          }

          await prisma.reminder.update({
            where: { id: reminder.id },
            data: {
              escalatedAt: now,
              message: `Escalated to assigned clinician after ${reminder.reminderAttempts} reminder attempts.`,
            },
          });

          await recordAuditLog({
            actorRole: 'SYSTEM',
            entityType: 'ALERT',
            entityId: alert.id,
            action: 'MISSED_READING_ESCALATED',
            summary: `Escalated missed ${spec.shortLabel} reading for ${reminder.patient.user.fullName} to clinician dashboard after ${reminder.reminderAttempts} reminders.`,
            metadata: {
              patientId: reminder.patientId,
              reminderId: reminder.id,
              dueAt: dueIso,
              reminderAttempts: reminder.reminderAttempts,
            },
          });

          summary.escalationsCreated += 1;
        }
      }
    }
  }

  return summary;
}

export function classifyMeasurementDataState(reminder: Reminder): {
  code: 'NO_MEASUREMENT' | 'PENDING' | 'SUBMITTED' | 'AWAITING_CONFIRMATION' | 'OVERDUE' | 'DISMISSED';
  label: string;
} {
  if (!reminder.lastMeasurementAt) {
    return { code: 'NO_MEASUREMENT', label: 'No measurement submitted' };
  }
  switch (reminder.status) {
    case 'AWAITING_CONFIRMATION':
      return { code: 'AWAITING_CONFIRMATION', label: 'Measurement awaiting confirmation' };
    case 'OVERDUE':
      return { code: 'OVERDUE', label: 'Overdue measurement' };
    case 'PENDING':
      return { code: 'PENDING', label: 'Measurement pending' };
    case 'DISMISSED':
      return { code: 'DISMISSED', label: 'Reminder dismissed' };
    default:
      return { code: 'SUBMITTED', label: 'Measurement submitted' };
  }
}

let schedulerTimer: NodeJS.Timeout | null = null;
let jobInFlight = false;

export function startReminderScheduler(): void {
  if (!env.REMINDER_JOB_ENABLED || env.NODE_ENV === 'test') {
    return;
  }
  if (schedulerTimer) {
    return;
  }

  const runSafe = async () => {
    if (jobInFlight) return;
    jobInFlight = true;
    try {
      const result = await runMissedReadingCheck(new Date());
      if (
        result.firstRemindersSent > 0 ||
        result.secondRemindersSent > 0 ||
        result.escalationsCreated > 0
      ) {
        console.log('[reminder-scheduler]', JSON.stringify(result));
      }
    } catch (err) {
      console.error('[reminder-scheduler] Error:', err instanceof Error ? err.message : err);
    } finally {
      jobInFlight = false;
    }
  };

  setTimeout(runSafe, 5000).unref();
  schedulerTimer = setInterval(runSafe, env.REMINDER_JOB_INTERVAL_MS);
  schedulerTimer.unref();
  console.log(
    `[reminder-scheduler] Started backend missed-reading job (interval: ${env.REMINDER_JOB_INTERVAL_MS}ms)`
  );
}

export function stopReminderScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
