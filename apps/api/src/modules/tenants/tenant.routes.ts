import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { generateTenantApiKey, toTenantDTO } from '../auth/auth.service.js';

export const tenantRouter = Router();

const updateTenantSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  botName: z.string().trim().min(2).max(80).optional(),
  systemPrompt: z.string().trim().min(10).max(4000).optional(),
  aiProvider: z.enum(['gemini', 'openai']).optional(),
  allowedOrigins: z
    .array(z.string().url('Each allowed origin must be a valid URL'))
    .max(20)
    .optional(),
});

// Every route here is strictly scoped to req.auth.tenantId (Tenant Isolation)
tenantRouter.use(requireAuth);

tenantRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const tenant = await prisma.tenant.findUnique({
      where: { id: req.auth!.tenantId },
    });

    if (!tenant) {
      throw new AppError('Tenant not found', 404, 'TENANT_NOT_FOUND');
    }

    res.status(200).json({ tenant: toTenantDTO(tenant) });
  }),
);

tenantRouter.patch(
  '/',
  requireRole('OWNER', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const data = updateTenantSchema.parse(req.body);

    const updated = await prisma.tenant.update({
      where: { id: req.auth!.tenantId },
      data,
    });

    res.status(200).json({ tenant: toTenantDTO(updated) });
  }),
);

tenantRouter.post(
  '/rotate-api-key',
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const updated = await prisma.tenant.update({
      where: { id: req.auth!.tenantId },
      data: { apiKey: generateTenantApiKey() },
    });

    res.status(200).json({ tenant: toTenantDTO(updated) });
  }),
);
