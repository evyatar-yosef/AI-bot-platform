import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  disconnectGoogleCalendar,
  generateGoogleAuthUrl,
  getGoogleCalendarStatus,
  handleGoogleOAuthCallback,
} from './googleCalendar.service.js';

export const googleCalendarRouter = Router();

googleCalendarRouter.get(
  '/status',
  requireAuth,
  asyncHandler(async (req, res) => {
    const status = await getGoogleCalendarStatus(req.auth!.tenantId);
    res.status(200).json(status);
  }),
);

googleCalendarRouter.get(
  '/auth-url',
  requireAuth,
  requireRole('OWNER', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const url = generateGoogleAuthUrl(req.auth!.tenantId);
    res.status(200).json({ url });
  }),
);

googleCalendarRouter.get(
  '/callback',
  asyncHandler(async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!code || !state) {
      throw new AppError('Missing code or state parameter', 400, 'INVALID_CALLBACK');
    }

    await handleGoogleOAuthCallback({ code, state });

    res.status(200).send(`
      <!doctype html>
      <html>
        <body style="font-family: sans-serif; padding: 40px; text-align: center;">
          <h2>✅ Google Calendar Connected!</h2>
          <p>You can close this window and return to your AI Bot Dashboard.</p>
        </body>
      </html>
    `);
  }),
);

googleCalendarRouter.delete(
  '/disconnect',
  requireAuth,
  requireRole('OWNER', 'ADMIN'),
  asyncHandler(async (req, res) => {
    await disconnectGoogleCalendar(req.auth!.tenantId);
    res.status(204).send();
  }),
);
