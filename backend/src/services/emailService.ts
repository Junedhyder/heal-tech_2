import nodemailer from 'nodemailer';
import { EmailDeliveryStatus, EmailNotificationLog, UserRole } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { env, isSmtpConfigured } from '../config/env.js';
import { recordAuditLog } from '../lib/audit.js';

export interface SendEmailInput {
  recipientEmail: string;
  recipientRole: UserRole;
  userId?: string | null;
  patientId?: string | null;
  reminderId?: string | null;
  alertId?: string | null;
  templateType: string;
  language: 'en' | 'te';
  subject: string;
  text: string;
  html: string;
  dedupeKey?: string;
}

export function getEmailMode(): 'smtp' | 'demo' {
  return isSmtpConfigured ? 'smtp' : 'demo';
}

/**
 * Sends an email via configurable SMTP when EMAIL_MODE=smtp and SMTP credentials exist.
 * Otherwise records the email strictly as DEMO_MODE (never falsely reports delivery).
 * Persists delivery status, timestamps, and failure messages in EmailNotificationLog.
 */
export async function sendOrRecordEmail(
  input: SendEmailInput
): Promise<EmailNotificationLog> {
  if (input.dedupeKey) {
    const existing = await prisma.emailNotificationLog.findUnique({
      where: { dedupeKey: input.dedupeKey },
    });
    if (existing) {
      return existing;
    }
  }

  const now = new Date();
  const bodyPreview = input.text.slice(0, 400);

  if (!isSmtpConfigured) {
    const log = await prisma.emailNotificationLog.create({
      data: {
        recipientEmail: input.recipientEmail,
        recipientRole: input.recipientRole,
        userId: input.userId ?? null,
        patientId: input.patientId ?? null,
        reminderId: input.reminderId ?? null,
        alertId: input.alertId ?? null,
        templateType: input.templateType,
        language: input.language,
        subject: input.subject,
        bodyPreview,
        status: 'DEMO_MODE',
        providerName: 'DemoEmailLogger (No real email sent)',
        dedupeKey: input.dedupeKey ?? null,
      },
    });

    await recordAuditLog({
      actorRole: 'SYSTEM',
      entityType: 'EMAIL',
      entityId: log.id,
      action: 'EMAIL_LOGGED_DEMO_MODE',
      summary: `DEMO MODE – No real email sent. Logged ${input.templateType} (${input.language.toUpperCase()}) for ${input.recipientEmail}.`,
      metadata: {
        patientId: input.patientId ?? null,
        templateType: input.templateType,
        language: input.language,
        status: 'DEMO_MODE',
      },
    });

    return log;
  }

  // Real SMTP provider configured via backend env vars
  let status: EmailDeliveryStatus = 'SENT';
  let providerMsgId: string | null = null;
  let errorMessage: string | null = null;

  try {
    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE ?? env.SMTP_PORT === 465,
      ...(env.SMTP_USER && env.SMTP_PASS
        ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }
        : {}),
    });

    const info = await transporter.sendMail({
      from: env.EMAIL_FROM,
      to: input.recipientEmail,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });
    providerMsgId = info.messageId ?? null;
  } catch (err) {
    status = 'FAILED';
    errorMessage = err instanceof Error ? err.message : 'SMTP delivery failed.';
  }

  const log = await prisma.emailNotificationLog.create({
    data: {
      recipientEmail: input.recipientEmail,
      recipientRole: input.recipientRole,
      userId: input.userId ?? null,
      patientId: input.patientId ?? null,
      reminderId: input.reminderId ?? null,
      alertId: input.alertId ?? null,
      templateType: input.templateType,
      language: input.language,
      subject: input.subject,
      bodyPreview,
      status,
      providerName: `SMTP (${env.SMTP_HOST})`,
      providerMsgId,
      errorMessage,
      dedupeKey: input.dedupeKey ?? null,
      sentAt: status === 'SENT' ? now : null,
      failedAt: status === 'FAILED' ? now : null,
    },
  });

  await recordAuditLog({
    actorRole: 'SYSTEM',
    entityType: 'EMAIL',
    entityId: log.id,
    action: status === 'SENT' ? 'EMAIL_SENT' : 'EMAIL_FAILED',
    summary:
      status === 'SENT'
        ? `Sent ${input.templateType} (${input.language.toUpperCase()}) email to ${input.recipientEmail}.`
        : `Failed to send ${input.templateType} email to ${input.recipientEmail}: ${errorMessage}`,
    metadata: {
      patientId: input.patientId ?? null,
      templateType: input.templateType,
      language: input.language,
      status,
      providerMsgId,
    },
  });

  return log;
}
