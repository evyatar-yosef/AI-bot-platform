import { Router } from 'express';
import { z } from 'zod';
import {
  requireWidgetAuth,
  widgetRateLimiter,
} from '../../middleware/widgetAuth.js';
import { logger } from '../../utils/logger.js';
import { streamChatTurn } from './chat.service.js';

export const widgetRouter = Router();

const chatRequestSchema = z.object({
  message: z.string().trim().min(1, 'Message cannot be empty').max(2000),
  visitorId: z.string().trim().min(1).max(120).default('anonymous'),
  conversationId: z.string().trim().min(1).max(120).optional(),
});

widgetRouter.use(widgetRateLimiter);
widgetRouter.use(requireWidgetAuth);

widgetRouter.get('/config', (req, res) => {
  const tenant = req.widgetTenant!;
  res.status(200).json({
    botName: tenant.botName,
    businessName: tenant.name,
  });
});

widgetRouter.post('/chat/stream', async (req, res) => {
  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid chat payload',
        details: parsed.error.flatten().fieldErrors,
      },
    });
    return;
  }

  const tenant = req.widgetTenant!;

  // Server-Sent Events (SSE) headers for real-time token streaming
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // Disable proxy buffering (Nginx / CloudFront)
  res.flushHeaders();

  const sendEvent = (event: string, data: unknown) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  try {
    for await (const event of streamChatTurn({
      tenant,
      visitorId: parsed.data.visitorId,
      conversationId: parsed.data.conversationId,
      message: parsed.data.message,
    })) {
      sendEvent(event.type, event);
    }
  } catch (err) {
    logger.error({ err, tenantId: tenant.id }, 'SSE chat stream error');
    sendEvent('error', {
      code: 'STREAM_ERROR',
      message: 'Failed to generate assistant response',
    });
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});
