import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './db/prisma.js';
import { logger } from './utils/logger.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV },
    `🚀 AI Bot API listening on http://localhost:${env.PORT}`,
  );
});

// Graceful shutdown for Docker containers & AWS App Runner / ECS
function shutdown(signal: string) {
  logger.info({ signal }, 'Received shutdown signal, closing HTTP server...');

  server.close(async (err) => {
    if (err) {
      logger.error({ err }, 'Error while closing HTTP server');
      process.exit(1);
    }

    try {
      await prisma.$disconnect();
      logger.info('Database connection closed cleanly. Exiting.');
      process.exit(0);
    } catch (dbErr) {
      logger.error({ err: dbErr }, 'Error disconnecting from database');
      process.exit(1);
    }
  });

  // Force exit if connections hang beyond 10 seconds
  setTimeout(() => {
    logger.error('Graceful shutdown timed out, forcing exit.');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
