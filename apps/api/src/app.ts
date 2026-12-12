import crypto from 'node:crypto';
import express from 'express';
import { pinoHttp } from 'pino-http';
import {
  corsMiddleware,
  globalRateLimiter,
  securityHeaders,
} from './middleware/security.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { conversationRouter } from './modules/chat/conversation.routes.js';
import { widgetRouter } from './modules/chat/widget.routes.js';
import { documentRouter } from './modules/documents/document.routes.js';
import { googleCalendarRouter } from './modules/integrations/googleCalendar.routes.js';
import { tenantRouter } from './modules/tenants/tenant.routes.js';
import { healthRouter } from './routes/health.js';
import { logger } from './utils/logger.js';

export function createApp() {
  const app = express();

  // Required when running behind AWS App Runner / ALB / CloudFront
  app.set('trust proxy', 1);

  // Structured HTTP request logging with a unique request ID per request
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) =>
        (req.headers['x-request-id'] as string) || crypto.randomUUID(),
    }),
  );

  // Security headers, global Rate Limiting, and JSON body parsing
  app.use(securityHeaders);
  app.use(globalRateLimiter);
  app.use(express.json({ limit: '1mb' }));

  // Public health check (used by Docker & AWS App Runner load balancers)
  app.use('/health', healthRouter);

  // Public embeddable widget routes use Per-Tenant Dynamic CORS (before dashboard CORS)
  app.use('/api/v1/widget', widgetRouter);

  // Dashboard & admin routes use strict Dashboard CORS allowlist
  app.use(corsMiddleware);

  // Versioned API routes
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/tenant', tenantRouter);
  app.use('/api/v1/documents', documentRouter);
  app.use('/api/v1/conversations', conversationRouter);
  app.use('/api/v1/integrations/google', googleCalendarRouter);

  // 404 & centralized error handling (must be registered last)
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
