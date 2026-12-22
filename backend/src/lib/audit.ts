import { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';

export interface AuditInput {
  actorUserId?: string | null;
  actorRole?: string | null;
  entityType:
  | 'ALERT'
  | 'MEASUREMENT'
  | 'THRESHOLD'
  | 'CONFIRMATION'
  | 'REMINDER'
  | 'DEVICE'
  | 'AUTH'
  | 'PROFILE'
  | 'FOLLOW_UP_NOTE'
  | 'ASSIGNMENT'
  | 'NOTIFICATION'
  | 'EMAIL'
  | 'CALL_FOLLOW_UP';
  entityId: string;
  action: string;
  summary: string;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
}

export async function recordAuditLog(
  input: AuditInput,
  tx?: Prisma.TransactionClient
): Promise<void> {
  const client = tx ?? prisma;
  await client.auditLog.create({
    data: {
      actorUserId: input.actorUserId ?? null,
      actorRole: input.actorRole ?? null,
      entityType: input.entityType,
      entityId: input.entityId,
      action: input.action,
      summary: input.summary,
      metadata: input.metadata,
      ipAddress: input.ipAddress ?? null,
    },
  });
}
