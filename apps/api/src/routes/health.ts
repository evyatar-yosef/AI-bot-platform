import { Router } from 'express';
import type { HealthResponse } from '@ai-bot/shared';
import { env } from '../config/env.js';
import { checkDatabaseConnection } from '../db/prisma.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const healthRouter = Router();

healthRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const dbConnected = await checkDatabaseConnection();

    const payload: HealthResponse = {
      status: dbConnected ? 'ok' : 'degraded',
      service: 'ai-bot-api',
      environment: env.NODE_ENV,
      database: dbConnected ? 'connected' : 'disconnected',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };

    res.status(dbConnected ? 200 : 503).json(payload);
  }),
);
