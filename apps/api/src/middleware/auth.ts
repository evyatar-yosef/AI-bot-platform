import type { RequestHandler } from 'express';
import type { UserRole } from '@ai-bot/shared';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';

export interface AuthContext {
  userId: string;
  tenantId: string;
  homeTenantId: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

interface JwtPayload {
  userId: string;
  tenantId: string;
  role: UserRole;
  iat: number;
  exp: number;
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;

  if (!header || !header.startsWith('Bearer ')) {
    next(new AppError('Missing or invalid Authorization header', 401, 'UNAUTHORIZED'));
    return;
  }

  const token = header.slice('Bearer '.length).trim();

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
    const requestedTenantId =
      typeof req.headers['x-tenant-id'] === 'string'
        ? req.headers['x-tenant-id'].trim()
        : '';

    let activeTenantId = decoded.tenantId;

    // Strict Multi-Tenant Security: ONLY SUPER_ADMIN can switch active tenant via X-Tenant-Id
    if (requestedTenantId && requestedTenantId !== decoded.tenantId) {
      if (decoded.role !== 'SUPER_ADMIN') {
        next(
          new AppError(
            'Only platform administrators can switch tenant context',
            403,
            'TENANT_SWITCH_FORBIDDEN',
          ),
        );
        return;
      }
      activeTenantId = requestedTenantId;
    }

    req.auth = {
      userId: decoded.userId,
      tenantId: activeTenantId,
      homeTenantId: decoded.tenantId,
      role: decoded.role,
    };
    next();
  } catch {
    next(new AppError('Invalid or expired token', 401, 'INVALID_TOKEN'));
  }
};

export function requireRole(...allowedRoles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
      return;
    }

    // SUPER_ADMIN has full agency/platform access across all tenants
    if (req.auth.role === 'SUPER_ADMIN') {
      next();
      return;
    }

    if (!allowedRoles.includes(req.auth.role)) {
      next(
        new AppError(
          'You do not have permission to perform this action',
          403,
          'FORBIDDEN',
        ),
      );
      return;
    }

    next();
  };
}
