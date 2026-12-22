import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { startReminderScheduler, stopReminderScheduler } from './services/reminderService.js';

const server = app.listen(env.PORT, () => {
  console.log(`CareTrack API server listening on http://localhost:${env.PORT}`);
  startReminderScheduler();
});

async function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  stopReminderScheduler();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
