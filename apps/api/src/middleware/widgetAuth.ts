import type { RequestHandler } from 'express';
import type { Tenant } from '@prisma/client';
import rateLimit from 'express-rate-limit';
import { prisma } from '../db/prisma.js';
import { AppError } from './errorHandler.js';

declare global {
  namespace Express {
    interface Request {
      widgetTenant?: Tenant;
    }
  }
}

export const widgetRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: {
      code: 'WIDGET_RATE_LIMIT_EXCEEDED',
      message: 'Too many chat messages. Please slow down.',
    },
  },
});

/**
 * Resolves the Tenant from the widget API key and enforces Per-Tenant CORS:
 * - If tenant.allowedOrigins is configured, ONLY those websites can call the widget API.
 * - Handles browser preflight OPTIONS requests cleanly.
 */
export const requireWidgetAuth: RequestHandler = async (req, res, next) => {
  try {
    const origin = req.headers.origin;

    // Handle CORS preflight before API key check (browsers don't send custom headers on OPTIONS)
    if (req.method === 'OPTIONS') {
      if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
      }
      if (req.headers['access-control-request-private-network'] === 'true') {
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
      }
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-API-Key');
      res.setHeader('Access-Control-Max-Age', '600');
      res.status(204).send();
      return;
    }

    const apiKey =
      (req.headers['x-api-key'] as string | undefined) ||
      (typeof req.query.apiKey === 'string' ? req.query.apiKey : undefined);

    if (!apiKey) {
      next(new AppError('Missing widget X-API-Key header', 401, 'MISSING_API_KEY'));
      return;
    }

    const tenant = await prisma.tenant.findUnique({ where: { apiKey } });
    if (!tenant) {
      next(new AppError('Invalid widget API key', 401, 'INVALID_API_KEY'));
      return;
    }

    if (origin) {
      const hasRestrictions = tenant.allowedOrigins.length > 0;
      const isAllowed = !hasRestrictions || tenant.allowedOrigins.includes(origin);

      if (!isAllowed) {
        next(
          new AppError(
            `Origin ${origin} is not allowed for this widget`,
            403,
            'WIDGET_ORIGIN_FORBIDDEN',
          ),
        );
        return;
      }

      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }

    req.widgetTenant = tenant;
    next();
  } catch (err) {
    next(err);
  }
};
