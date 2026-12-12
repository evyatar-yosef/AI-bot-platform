import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { generateTenantApiKey, toTenantDTO } from '../auth/auth.service.js';

export const adminRouter = Router();

const createClientTenantSchema = z.object({
  businessName: z.string().trim().min(2).max(100),
  botName: z.string().trim().min(2).max(80).optional(),
  ownerName: z.string().trim().min(2).max(100).optional(),
  ownerEmail: z.string().trim().email().toLowerCase().optional(),
  ownerPassword: z.string().min(8).max(128).optional(),
});

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'project'}-${suffix}`;
}

adminRouter.use(requireAuth);
adminRouter.use(requireRole('SUPER_ADMIN'));

/**
 * List ALL client projects (tenants) across the platform — SUPER_ADMIN only.
 */
adminRouter.get(
  '/tenants',
  asyncHandler(async (_req, res) => {
    const tenants = await prisma.tenant.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: {
            documents: true,
            conversations: true,
            users: true,
          },
        },
      },
    });

    res.status(200).json({
      tenants: tenants.map((t) => ({
        ...toTenantDTO(t),
        documentCount: t._count.documents,
        conversationCount: t._count.conversations,
        userCount: t._count.users,
      })),
    });
  }),
);

/**
 * Provision a new isolated client project (Tenant) and optionally create its client OWNER login.
 */
adminRouter.post(
  '/tenants',
  asyncHandler(async (req, res) => {
    const input = createClientTenantSchema.parse(req.body);

    const wantsOwner = Boolean(input.ownerEmail || input.ownerPassword || input.ownerName);
    if (wantsOwner && (!input.ownerEmail || !input.ownerPassword || !input.ownerName)) {
      throw new AppError(
        'To create a client login, provide ownerName, ownerEmail, and ownerPassword',
        400,
        'INCOMPLETE_OWNER_FIELDS',
      );
    }

    if (input.ownerEmail) {
      const existing = await prisma.user.findUnique({
        where: { email: input.ownerEmail },
        select: { id: true },
      });
      if (existing) {
        throw new AppError(
          'A user with this email already exists',
          409,
          'EMAIL_ALREADY_EXISTS',
        );
      }
    }

    const passwordHash = input.ownerPassword
      ? await bcrypt.hash(input.ownerPassword, 12)
      : null;

    const created = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name: input.businessName,
          slug: slugify(input.businessName),
          apiKey: generateTenantApiKey(),
          botName: input.botName || `${input.businessName} Assistant`,
        },
      });

      if (input.ownerEmail && input.ownerName && passwordHash) {
        await tx.user.create({
          data: {
            tenantId: tenant.id,
            email: input.ownerEmail,
            name: input.ownerName,
            passwordHash,
            role: 'OWNER',
          },
        });
      }

      return tenant;
    });

    res.status(201).json({
      tenant: {
        ...toTenantDTO(created),
        documentCount: 0,
        conversationCount: 0,
        userCount: wantsOwner ? 1 : 0,
      },
    });
  }),
);
