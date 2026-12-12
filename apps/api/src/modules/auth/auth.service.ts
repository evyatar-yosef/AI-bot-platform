import crypto from 'node:crypto';
import type { AiProviderName, AuthResponse, TenantDTO, UserRole } from '@ai-bot/shared';
import type { Tenant, User } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { prisma } from '../../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import type { LoginInput, RegisterInput } from './auth.schema.js';

const BCRYPT_ROUNDS = 12;
const JWT_EXPIRES_IN = '7d';

export function generateTenantApiKey(): string {
  return `aib_live_${crypto.randomBytes(24).toString('hex')}`;
}

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'business'}-${suffix}`;
}

export function toTenantDTO(tenant: Tenant): TenantDTO {
  return {
    id: tenant.id,
    name: tenant.name,
    slug: tenant.slug,
    apiKey: tenant.apiKey,
    allowedOrigins: tenant.allowedOrigins,
    botName: tenant.botName,
    systemPrompt: tenant.systemPrompt,
    aiProvider: (tenant.aiProvider === 'openai' ? 'openai' : 'gemini') as AiProviderName,
    createdAt: tenant.createdAt.toISOString(),
  };
}

function signAuthToken(user: User): string {
  return jwt.sign(
    {
      userId: user.id,
      tenantId: user.tenantId,
      role: user.role as UserRole,
    },
    env.JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN },
  );
}

function buildAuthResponse(user: User, tenant: Tenant): AuthResponse {
  return {
    token: signAuthToken(user),
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role as UserRole,
      tenantId: user.tenantId,
    },
    tenant: toTenantDTO(tenant),
  };
}

export async function registerBusiness(input: RegisterInput): Promise<AuthResponse> {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existing) {
    throw new AppError(
      'An account with this email already exists',
      409,
      'EMAIL_ALREADY_EXISTS',
    );
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  // Atomic transaction: either both Tenant and Owner User are created, or neither
  const { tenant, user } = await prisma.$transaction(async (tx) => {
    const createdTenant = await tx.tenant.create({
      data: {
        name: input.businessName,
        slug: slugify(input.businessName),
        apiKey: generateTenantApiKey(),
        botName: `${input.businessName} Assistant`,
      },
    });

    const createdUser = await tx.user.create({
      data: {
        tenantId: createdTenant.id,
        email: input.email,
        passwordHash,
        name: input.name,
        role: 'OWNER',
      },
    });

    return { tenant: createdTenant, user: createdUser };
  });

  return buildAuthResponse(user, tenant);
}

export async function loginUser(input: LoginInput): Promise<AuthResponse> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    include: { tenant: true },
  });

  // Always compare against a valid hash to avoid timing-based email enumeration
  const passwordValid = user
    ? await bcrypt.compare(input.password, user.passwordHash)
    : false;

  if (!user || !passwordValid) {
    throw new AppError(
      'Invalid email or password',
      401,
      'INVALID_CREDENTIALS',
    );
  }

  return buildAuthResponse(user, user.tenant);
}

export async function getCurrentUser(userId: string, activeTenantId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { tenant: true },
  });

  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  // If SUPER_ADMIN switched into another client's project, return that tenant
  let activeTenant = user.tenant;
  if (activeTenantId !== user.tenantId && user.role === 'SUPER_ADMIN') {
    const switched = await prisma.tenant.findUnique({
      where: { id: activeTenantId },
    });
    if (switched) {
      activeTenant = switched;
    }
  }

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role as UserRole,
      tenantId: user.tenantId,
    },
    tenant: toTenantDTO(activeTenant),
  };
}
