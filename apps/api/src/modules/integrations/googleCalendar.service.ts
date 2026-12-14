import { google } from 'googleapis';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { prisma } from '../../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { decryptSecret, encryptSecret } from '../../utils/crypto.js';
import { logger } from '../../utils/logger.js';

const PROVIDER_NAME = 'google_calendar';
const SCOPES = ['https://www.googleapis.com/auth/calendar.events'];

function createOAuth2Client() {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new AppError(
      'Google Calendar OAuth is not configured on the server (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)',
      503,
      'GOOGLE_OAUTH_NOT_CONFIGURED',
    );
  }

  return new google.auth.OAuth2(
    env.GOOGLE_CLIENT_ID,
    env.GOOGLE_CLIENT_SECRET,
    env.GOOGLE_REDIRECT_URI,
  );
}

interface OAuthStatePayload {
  tenantId: string;
  purpose: 'google_calendar_oauth';
}

export function generateGoogleAuthUrl(tenantId: string): string {
  const oauth2Client = createOAuth2Client();

  // Signed short-lived state prevents OAuth CSRF attacks
  const state = jwt.sign(
    { tenantId, purpose: 'google_calendar_oauth' } satisfies OAuthStatePayload,
    env.JWT_SECRET,
    { expiresIn: '10m' },
  );

  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES,
    state,
  });
}

export async function handleGoogleOAuthCallback(params: {
  code: string;
  state: string;
}): Promise<{ tenantId: string }> {
  let payload: OAuthStatePayload;
  try {
    payload = jwt.verify(params.state, env.JWT_SECRET) as OAuthStatePayload;
    if (payload.purpose !== 'google_calendar_oauth' || !payload.tenantId) {
      throw new Error('Invalid state purpose');
    }
  } catch {
    throw new AppError('Invalid or expired OAuth state', 400, 'INVALID_OAUTH_STATE');
  }

  const oauth2Client = createOAuth2Client();
  const { tokens } = await oauth2Client.getToken(params.code);

  if (!tokens.access_token || !tokens.refresh_token) {
    throw new AppError(
      'Google did not return required access and refresh tokens. Please revoke access and reconnect.',
      400,
      'MISSING_OAUTH_TOKENS',
    );
  }

  await prisma.oAuthConnection.upsert({
    where: {
      tenantId_provider: {
        tenantId: payload.tenantId,
        provider: PROVIDER_NAME,
      },
    },
    create: {
      tenantId: payload.tenantId,
      provider: PROVIDER_NAME,
      encryptedAccessToken: encryptSecret(tokens.access_token),
      encryptedRefreshToken: encryptSecret(tokens.refresh_token),
      expiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
      calendarId: 'primary',
    },
    update: {
      encryptedAccessToken: encryptSecret(tokens.access_token),
      encryptedRefreshToken: encryptSecret(tokens.refresh_token),
      expiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
    },
  });

  logger.info(
    { tenantId: payload.tenantId },
    'Google Calendar OAuth connected and tokens encrypted',
  );

  return { tenantId: payload.tenantId };
}

export async function getGoogleCalendarStatus(tenantId: string) {
  const conn = await prisma.oAuthConnection.findUnique({
    where: { tenantId_provider: { tenantId, provider: PROVIDER_NAME } },
    select: { id: true, calendarId: true, updatedAt: true },
  });

  return {
    connected: Boolean(conn),
    configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    calendarId: conn?.calendarId ?? null,
    updatedAt: conn?.updatedAt.toISOString() ?? null,
  };
}

export async function disconnectGoogleCalendar(tenantId: string): Promise<void> {
  await prisma.oAuthConnection.deleteMany({
    where: { tenantId, provider: PROVIDER_NAME },
  });
}

async function getAuthorizedCalendarClient(tenantId: string) {
  const conn = await prisma.oAuthConnection.findUnique({
    where: { tenantId_provider: { tenantId, provider: PROVIDER_NAME } },
  });

  if (!conn) {
    return null;
  }

  const oauth2Client = createOAuth2Client();
  const accessToken = decryptSecret(conn.encryptedAccessToken);
  const refreshToken = decryptSecret(conn.encryptedRefreshToken);

  oauth2Client.setCredentials({
    access_token: accessToken,
    refresh_token: refreshToken,
    expiry_date: conn.expiresAt?.getTime(),
  });

  // Persist refreshed tokens automatically if Google rotates them
  oauth2Client.on('tokens', async (newTokens) => {
    try {
      await prisma.oAuthConnection.update({
        where: { id: conn.id },
        data: {
          ...(newTokens.access_token
            ? { encryptedAccessToken: encryptSecret(newTokens.access_token) }
            : {}),
          ...(newTokens.refresh_token
            ? { encryptedRefreshToken: encryptSecret(newTokens.refresh_token) }
            : {}),
          ...(newTokens.expiry_date
            ? { expiresAt: new Date(newTokens.expiry_date) }
            : {}),
        },
      });
    } catch (err) {
      logger.error({ err, tenantId }, 'Failed to persist refreshed OAuth tokens');
    }
  });

  return {
    calendar: google.calendar({ version: 'v3', auth: oauth2Client }),
    calendarId: conn.calendarId,
  };
}

const DEFAULT_TIMEZONE = 'Asia/Jerusalem';

/**
 * Converts a YYYY-MM-DD + HH:mm wall-clock time in a given IANA timezone (e.g., Asia/Jerusalem)
 * to a UTC Date, properly accounting for Daylight Saving Time.
 */
function zonedWallClockToUtc(dateStr: string, hour: number, minute: number, timeZone: string): Date {
  const approxUtc = new Date(`${dateStr}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`);
  const inTz = new Date(approxUtc.toLocaleString('en-US', { timeZone }));
  const diffMs = approxUtc.getTime() - inTz.getTime();
  return new Date(approxUtc.getTime() + diffMs);
}

/**
 * Tool 1 for AI: Check available 30/60-min appointment slots on a given YYYY-MM-DD date
 * in the business's local timezone (Asia/Jerusalem by default, 09:00-18:00).
 */
export async function checkCalendarAvailability(params: {
  tenantId: string;
  date: string;
  durationMinutes?: number;
  timeZone?: string;
}) {
  const client = await getAuthorizedCalendarClient(params.tenantId);
  if (!client) {
    return {
      available: false,
      reason: 'GOOGLE_CALENDAR_NOT_CONNECTED',
      message:
        'This business has not connected Google Calendar yet. Please ask the customer for their preferred date, time, and contact info so the team can follow up manually.',
    };
  }

  const timeZone = params.timeZone || DEFAULT_TIMEZONE;
  const duration = Math.min(Math.max(params.durationMinutes ?? 30, 15), 180);
  const dayStart = zonedWallClockToUtc(params.date, 9, 0, timeZone);
  const dayEnd = zonedWallClockToUtc(params.date, 18, 0, timeZone);

  if (Number.isNaN(dayStart.getTime())) {
    return {
      available: false,
      reason: 'INVALID_DATE',
      message: 'Please provide a valid date in YYYY-MM-DD format.',
    };
  }

  const eventsRes = await client.calendar.events.list({
    calendarId: client.calendarId,
    timeMin: dayStart.toISOString(),
    timeMax: dayEnd.toISOString(),
    singleEvents: true,
    orderBy: 'startTime',
    timeZone,
  });

  const busyRanges = (eventsRes.data.items ?? [])
    .map((ev) => ({
      start: new Date(ev.start?.dateTime ?? ev.start?.date ?? '').getTime(),
      end: new Date(ev.end?.dateTime ?? ev.end?.date ?? '').getTime(),
    }))
    .filter((r) => !Number.isNaN(r.start) && !Number.isNaN(r.end));

  const freeSlots: Array<{ iso: string; localTime: string }> = [];
  const stepMs = duration * 60 * 1000;

  for (let t = dayStart.getTime(); t + stepMs <= dayEnd.getTime(); t += stepMs) {
    const slotEnd = t + stepMs;
    const overlaps = busyRanges.some((b) => t < b.end && slotEnd > b.start);
    if (!overlaps) {
      const slotDate = new Date(t);
      freeSlots.push({
        iso: slotDate.toISOString(),
        localTime: slotDate.toLocaleTimeString('he-IL', {
          timeZone,
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }),
      });
    }
  }

  return {
    available: freeSlots.length > 0,
    date: params.date,
    timeZone,
    durationMinutes: duration,
    freeSlots: freeSlots.slice(0, 12),
  };
}

/**
 * Tool 2 for AI: Book a real appointment in the business owner's Google Calendar.
 */
export async function bookCalendarAppointment(params: {
  tenantId: string;
  startIso: string;
  durationMinutes?: number;
  attendeeName: string;
  attendeeEmail: string;
  notes?: string;
}) {
  const client = await getAuthorizedCalendarClient(params.tenantId);
  if (!client) {
    return {
      booked: false,
      reason: 'GOOGLE_CALENDAR_NOT_CONNECTED',
      message:
        'Google Calendar is not connected for this business yet. Please confirm the customer contact details so the business can schedule the appointment manually.',
    };
  }

  const duration = Math.min(Math.max(params.durationMinutes ?? 30, 15), 180);
  const startDate = new Date(params.startIso);
  if (Number.isNaN(startDate.getTime())) {
    return {
      booked: false,
      reason: 'INVALID_START_TIME',
      message: 'startIso must be a valid ISO-8601 timestamp.',
    };
  }

  const endDate = new Date(startDate.getTime() + duration * 60 * 1000);

  const created = await client.calendar.events.insert({
    calendarId: client.calendarId,
    requestBody: {
      summary: `Appointment: ${params.attendeeName}`,
      description: [
        `Booked via AI Assistant`,
        `Customer: ${params.attendeeName} (${params.attendeeEmail})`,
        params.notes ? `Notes: ${params.notes}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      start: { dateTime: startDate.toISOString() },
      end: { dateTime: endDate.toISOString() },
      attendees: [{ email: params.attendeeEmail, displayName: params.attendeeName }],
    },
  });

  logger.info(
    { tenantId: params.tenantId, eventId: created.data.id },
    'Booked Google Calendar appointment via AI tool',
  );

  return {
    booked: true,
    eventId: created.data.id,
    summary: created.data.summary,
    start: startDate.toISOString(),
    end: endDate.toISOString(),
    htmlLink: created.data.htmlLink,
  };
}
