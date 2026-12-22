import type { NextFunction, Request, Response } from 'express';
import { UserRole } from '@prisma/client';
import { AUTH_COOKIE_NAME, AuthTokenPayload, verifyAuthToken } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';
import { AppError } from './errorHandler.js';

export interface AuthenticatedRequest extends Request {
  user?: AuthTokenPayload;
}

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  return null;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractToken(req);
    if (!token) {
      throw new AppError(401, 'Authentication required. Please log in.');
    }

    let payload: AuthTokenPayload;
    try {
      payload = verifyAuthToken(token);
    } catch {
      throw new AppError(401, 'Invalid or expired session. Please log in again.');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        patientProfile: { select: { id: true } },
        clinicianProfile: { select: { id: true } },
      },
    });

    if (!user || !user.isActive) {
      throw new AppError(401, 'Account is unavailable or deactivated.');
    }

    req.user = {
      userId: user.id,
      email: user.email,
      role: user.role,
      patientProfileId: user.patientProfile?.id ?? null,
      clinicianProfileId: user.clinicianProfile?.id ?? null,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'Authentication required.'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new AppError(403, 'You do not have permission to access this resource.'));
      return;
    }
    next();
  };
}

export async function assertClinicianAssignedToPatient(
  clinicianProfileId: string,
  patientId: string
): Promise<void> {
  const assignment = await prisma.patientClinicianAssignment.findFirst({
    where: {
      clinicianId: clinicianProfileId,
      patientId,
      active: true,
    },
    select: { id: true },
  });

  if (!assignment) {
    throw new AppError(403, 'You are not authorised to access this patient record.');
  }
}

export async function assertPatientAccess(
  user: AuthTokenPayload,
  patientId: string
): Promise<void> {
  if (user.role === 'PATIENT') {
    if (!user.patientProfileId || user.patientProfileId !== patientId) {
      throw new AppError(403, 'Patients may only access their own records.');
    }
    return;
  }

  if (user.role === 'CLINICIAN') {
    if (!user.clinicianProfileId) {
      throw new AppError(403, 'Clinician profile not found.');
    }
    await assertClinicianAssignedToPatient(user.clinicianProfileId, patientId);
    return;
  }

  throw new AppError(403, 'Access denied.');
}
