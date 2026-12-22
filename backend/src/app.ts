import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { allowedOrigins } from './config/env.js';
import { apiRateLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { patientRouter } from './routes/patient.js';
import { clinicianRouter } from './routes/clinician.js';
import { devicesRouter } from './routes/devices.js';
import { remindersRouter } from './routes/reminders.js';
import { notificationsRouter } from './routes/notifications.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error(`Origin ${origin} is not allowed by CORS policy.`));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use('/api', apiRateLimiter);

  app.get('/', (_req, res) => {
    res.json({
      success: true,
      data: {
        name: 'CareTrack API',
        description: 'Remote Patient Monitoring for Chronic Conditions',
        health: '/api/health',
      },
    });
  });

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/patient', patientRouter);
  app.use('/api/clinician', clinicianRouter);
  app.use('/api/devices', devicesRouter);
  app.use('/api/reminders', remindersRouter);
  app.use('/api/notifications', notificationsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
