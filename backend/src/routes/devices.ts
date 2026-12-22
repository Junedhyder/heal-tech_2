import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { DeviceType, MeasurementType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { recordAuditLog } from '../lib/audit.js';
import {
  assertPatientAccess,
  AuthenticatedRequest,
  requireAuth,
} from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { createMeasurementWithEvaluation } from '../services/measurementService.js';

export const devicesRouter = Router();

devicesRouter.use(requireAuth);

const registerDeviceSchema = z.object({
  patientId: z.string().optional(),
  name: z.string().min(2).max(120),
  deviceType: z.nativeEnum(DeviceType),
  model: z.string().max(80).default('CareTrack-Sim-v1'),
  manufacturer: z.string().max(80).default('CareTrack SimLab (DEMO)'),
});

const ingestReadingSchema = z.object({
  patientId: z.string().min(1),
  deviceId: z.string().min(1),
  measurementType: z.nativeEnum(MeasurementType),
  value: z.coerce.number(),
  unit: z.string().min(1).max(20),
  timestamp: z.string().datetime().or(z.string().min(1)).optional(),
  sourceType: z.enum(['SIMULATED_DEVICE', 'DEVICE']).default('SIMULATED_DEVICE'),
  externalReadingId: z.string().min(3).max(120),
  notes: z.string().max(400).optional(),
});

devicesRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user!;
    let patientIds: string[] = [];

    if (user.role === 'PATIENT') {
      if (!user.patientProfileId) throw new AppError(404, 'Patient profile not found.');
      patientIds = [user.patientProfileId];
    } else {
      const requested = typeof req.query.patientId === 'string' ? req.query.patientId : undefined;
      if (requested) {
        await assertPatientAccess(user, requested);
        patientIds = [requested];
      } else {
        const assignments = await prisma.patientClinicianAssignment.findMany({
          where: { clinicianId: user.clinicianProfileId!, active: true },
          select: { patientId: true },
        });
        patientIds = assignments.map((a) => a.patientId);
      }
    }

    const devices = await prisma.device.findMany({
      where: { patientId: { in: patientIds } },
      orderBy: { createdAt: 'desc' },
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            user: { select: { fullName: true } },
          },
        },
        _count: { select: { measurements: true } },
      },
    });

    res.json({
      success: true,
      data: {
        mode: 'SIMULATED_DEMO_INTEGRATION',
        disclaimer:
          'Simulated devices emit clearly labelled DEMO DEVICE DATA. No physical medical hardware is connected.',
        devices,
      },
    });
  } catch (err) {
    next(err);
  }
});

devicesRouter.post('/register', async (req: AuthenticatedRequest, res, next) => {
  try {
    const input = registerDeviceSchema.parse(req.body);
    const user = req.user!;
    const targetPatientId =
      user.role === 'PATIENT' ? user.patientProfileId : input.patientId;

    if (!targetPatientId) {
      throw new AppError(400, 'A valid patientId is required to register a device.');
    }

    await assertPatientAccess(user, targetPatientId);

    const shortCode = crypto.randomBytes(3).toString('hex').toUpperCase();
    const deviceCode = `SIM-${input.deviceType.slice(0, 3)}-${shortCode}`;

    const device = await prisma.device.create({
      data: {
        patientId: targetPatientId,
        deviceCode,
        name: input.name.trim(),
        deviceType: input.deviceType,
        model: input.model.trim(),
        manufacturer: input.manufacturer.trim(),
        status: 'SIMULATED',
        isSimulated: true,
      },
    });

    await recordAuditLog({
      actorUserId: user.userId,
      actorRole: user.role,
      entityType: 'DEVICE',
      entityId: device.id,
      action: 'SIMULATED_DEVICE_REGISTERED',
      summary: `Registered simulated device ${device.deviceCode} (${device.name}).`,
      metadata: { patientId: targetPatientId, deviceType: device.deviceType },
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      data: {
        device,
        label: 'DEMO DEVICE DATA',
      },
    });
  } catch (err) {
    next(err);
  }
});

devicesRouter.post('/ingest', async (req: AuthenticatedRequest, res, next) => {
  try {
    const input = ingestReadingSchema.parse(req.body);
    await assertPatientAccess(req.user!, input.patientId);

    // Allow passing either internal device.id or deviceCode
    const device = await prisma.device.findFirst({
      where: {
        patientId: input.patientId,
        OR: [{ id: input.deviceId }, { deviceCode: input.deviceId }],
      },
    });

    if (!device) {
      throw new AppError(404, 'Device not found for the specified patient.');
    }

    const measuredAt = input.timestamp ? new Date(input.timestamp) : new Date();
    if (Number.isNaN(measuredAt.getTime())) {
      throw new AppError(400, 'Invalid reading timestamp.');
    }

    const result = await createMeasurementWithEvaluation({
      patientId: input.patientId,
      deviceId: device.id,
      type: input.measurementType,
      value: input.value,
      unit: input.unit,
      measuredAt,
      sourceType: device.isSimulated ? 'SIMULATED_DEVICE' : input.sourceType,
      externalReadingId: input.externalReadingId.trim(),
      notes:
        input.notes?.trim() ||
        `DEMO DEVICE DATA — Ingested from ${device.name} (${device.deviceCode})`,
      isDemoData: device.isSimulated,
      recordedByUserId: req.user!.userId,
      actorRole: req.user!.role,
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      data: {
        label: device.isSimulated ? 'DEMO DEVICE DATA' : 'DEVICE DATA',
        measurement: result.measurement,
        alertsCreated: result.alertsCreated,
        confirmationRequested: result.confirmationRequested,
      },
    });
  } catch (err) {
    next(err);
  }
});

devicesRouter.get('/:deviceId/status', async (req: AuthenticatedRequest, res, next) => {
  try {
    const deviceIdParam = String(req.params.deviceId);
    const device = await prisma.device.findFirst({
      where: {
        OR: [{ id: deviceIdParam }, { deviceCode: deviceIdParam }],
      },
      include: {
        measurements: {
          orderBy: { measuredAt: 'desc' },
          take: 5,
          select: {
            id: true,
            type: true,
            value: true,
            unit: true,
            measuredAt: true,
            externalReadingId: true,
            sourceType: true,
            isAbnormal: true,
          },
        },
        _count: { select: { measurements: true } },
      },
    });

    if (!device) {
      throw new AppError(404, 'Device not found.');
    }

    await assertPatientAccess(req.user!, device.patientId);

    res.json({
      success: true,
      data: {
        device: {
          id: device.id,
          deviceCode: device.deviceCode,
          name: device.name,
          deviceType: device.deviceType,
          status: device.status,
          isSimulated: device.isSimulated,
          label: device.isSimulated ? 'DEMO DEVICE DATA' : 'DEVICE',
          lastSyncAt: device.lastSyncAt,
          totalReadings: device._count.measurements,
          recentReadings: device.measurements,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});
