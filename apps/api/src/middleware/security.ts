import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';

export const securityHeaders = helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
});

export const corsMiddleware = cors({
  origin(origin, callback) {
    // Allow non-browser requests (curl, healthchecks, server-to-server)
    if (!origin) {
      callback(null, true);
      return;
    }

    if (env.corsOriginsList.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(
      new AppError(`Origin ${origin} is not allowed by CORS`, 403, 'CORS_FORBIDDEN'),
    );
  },
  credentials: true,
});

export const globalRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests, please try again later.',
    },
  },
});
