import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';

const app = createApp();

describe('Express API security and validation baseline', () => {
  it('returns structured 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('blocks unauthenticated access to protected tenant routes', async () => {
    const res = await request(app).get('/api/v1/tenant');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects invalid registration payloads with Zod 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ businessName: 'A', name: 'B', email: 'not-an-email', password: '123' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('requires X-API-Key header on public widget routes', async () => {
    const res = await request(app).get('/api/v1/widget/config');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('MISSING_API_KEY');
  });

  it('sets Helmet security headers on responses', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
  });

  it('blocks non-SUPER_ADMIN users from switching tenant context via X-Tenant-Id', async () => {
    const ownerToken = jwt.sign(
      { userId: 'u_1', tenantId: 't_owner', role: 'OWNER' },
      process.env.JWT_SECRET!,
      { expiresIn: '1h' },
    );

    const res = await request(app)
      .get('/api/v1/tenant')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Tenant-Id', 't_other_client');

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TENANT_SWITCH_FORBIDDEN');
  });

  it('blocks non-SUPER_ADMIN users from listing all platform tenants', async () => {
    const ownerToken = jwt.sign(
      { userId: 'u_1', tenantId: 't_owner', role: 'OWNER' },
      process.env.JWT_SECRET!,
      { expiresIn: '1h' },
    );

    const res = await request(app)
      .get('/api/v1/admin/tenants')
      .set('Authorization', `Bearer ${ownerToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});
