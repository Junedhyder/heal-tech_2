import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import {
  AUTH_COOKIE_NAME,
  getAuthCookieOptions,
  hashPassword,
  signAuthToken,
  verifyPassword,
} from '../lib/auth.js';
import { recordAuditLog } from '../lib/audit.js';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { authRateLimiter } from '../middleware/rateLimit.js';

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().email('Please enter a valid email address.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .max(128, 'Password is too long.'),
  fullName: z.string().min(2, 'Full name is required.').max(120),
  phone: z.string().max(30).optional(),
  role: z.enum(['PATIENT', 'CLINICIAN']).default('PATIENT'),
  primaryCondition: z.string().max(100).optional(),
  specialty: z.string().max(100).optional(),
  department: z.string().max(100).optional(),
});

const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

function formatUserResponse(user: {
  id: string;
  email: string;
  fullName: string;
  role: string;
  phone: string | null;
  preferredLanguage?: string;
  isDemo: boolean;
  createdAt: Date;
  patientProfile: any;
  clinicianProfile: any;
}) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    phone: user.phone,
    preferredLanguage: user.preferredLanguage || 'en',
    isDemo: user.isDemo,
    createdAt: user.createdAt,
    patientProfile: user.patientProfile,
    clinicianProfile: user.clinicianProfile,
  };
}

authRouter.post('/register', authRateLimiter, async (req, res, next) => {
  try {
    const input = registerSchema.parse(req.body);
    const normalizedEmail = input.email.toLowerCase().trim();

    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      throw new AppError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
    }

    const passwordHash = await hashPassword(input.password);
    const codeSuffix = Math.floor(1000 + Math.random() * 9000);
    const timestampPart = Date.now().toString().slice(-4);

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          fullName: input.fullName.trim(),
          role: input.role,
          phone: input.phone?.trim() || null,
          isDemo: false,
          ...(input.role === 'PATIENT'
            ? {
              patientProfile: {
                create: {
                  patientCode: `CT-PT-${codeSuffix}${timestampPart}`,
                  primaryCondition: input.primaryCondition?.trim() || 'General Chronic Monitoring',
                  conditions: input.primaryCondition?.trim() ? [input.primaryCondition.trim()] : [],
                },
              },
            }
            : {
              clinicianProfile: {
                create: {
                  clinicianCode: `CT-CL-${codeSuffix}${timestampPart}`,
                  specialty: input.specialty?.trim() || 'Internal Medicine',
                  department: input.department?.trim() || 'Remote Care',
                },
              },
            }),
        },
        include: {
          patientProfile: true,
          clinicianProfile: true,
        },
      });

      // Automatically assign newly registered patients to an available demo clinician if one exists
      if (created.role === 'PATIENT' && created.patientProfile) {
        const defaultClinician = await tx.clinicianProfile.findFirst({
          orderBy: { createdAt: 'asc' },
        });
        if (defaultClinician) {
          await tx.patientClinicianAssignment.create({
            data: {
              patientId: created.patientProfile.id,
              clinicianId: defaultClinician.id,
              isPrimary: true,
              active: true,
            },
          });
        }
      }

      await recordAuditLog(
        {
          actorUserId: created.id,
          actorRole: created.role,
          entityType: 'AUTH',
          entityId: created.id,
          action: 'USER_REGISTERED',
          summary: `New ${created.role} account registered.`,
          ipAddress: req.ip,
        },
        tx
      );

      return created;
    });

    const token = signAuthToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      patientProfileId: user.patientProfile?.id ?? null,
      clinicianProfileId: user.clinicianProfile?.id ?? null,
    });

    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
    res.status(201).json({
      success: true,
      data: {
        user: formatUserResponse(user),
        token,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', authRateLimiter, async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const normalizedEmail = input.email.toLowerCase().trim();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: {
        patientProfile: true,
        clinicianProfile: true,
      },
    });

    if (!user || !user.isActive) {
      throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const token = signAuthToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      patientProfileId: user.patientProfile?.id ?? null,
      clinicianProfileId: user.clinicianProfile?.id ?? null,
    });

    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      entityType: 'AUTH',
      entityId: user.id,
      action: 'USER_LOGIN',
      summary: `${user.role} signed in.`,
      ipAddress: req.ip,
    });

    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
    res.json({
      success: true,
      data: {
        user: formatUserResponse(user),
        token,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    path: '/',
    sameSite: 'lax',
  });
  res.json({
    success: true,
    data: { message: 'Logged out successfully.' },
  });
});

authRouter.patch('/language', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const schema = z.object({ language: z.enum(['en', 'te']) });
    const input = schema.parse(req.body);
    const updated = await prisma.user.update({
      where: { id: req.user!.userId },
      data: { preferredLanguage: input.language },
      include: {
        patientProfile: true,
        clinicianProfile: true,
      },
    });
    res.json({
      success: true,
      data: {
        preferredLanguage: updated.preferredLanguage,
        user: formatUserResponse(updated),
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      include: {
        patientProfile: true,
        clinicianProfile: true,
      },
    });

    if (!user) {
      throw new AppError(404, 'User not found.');
    }

    res.json({
      success: true,
      data: { user: formatUserResponse(user) },
    });
  } catch (err) {
    next(err);
  }
});
