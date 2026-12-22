import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/config/prisma.js';
import { hashPassword } from '../../src/utils/password.js';
import { signToken } from '../../src/utils/jwt.js';
import { authenticate } from '../../src/middleware/auth.js';
import { authorize } from '../../src/middleware/authorize.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';

const TEST_EMAIL_DOMAIN = '@krikbuzz-test.local';

// Build a minimal test router to verify authenticate + authorize middleware against real DB users
const protectedTestApp = express();
protectedTestApp.use(express.json());
protectedTestApp.get('/protected/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});
protectedTestApp.get('/protected/admin', authenticate, authorize('ADMIN'), (req, res) => {
  res.json({ ok: true, adminId: req.user.id });
});
protectedTestApp.use(errorHandler);

describe('Auth API & RBAC (integration)', () => {
  before(async () => {
    await prisma.user.deleteMany({
      where: { email: { endsWith: TEST_EMAIL_DOMAIN } },
    });
  });

  after(async () => {
    await prisma.user.deleteMany({
      where: { email: { endsWith: TEST_EMAIL_DOMAIN } },
    });
    await prisma.$disconnect();
  });

  it('signs up a new FAN user, ignores client-supplied ADMIN role, and never exposes passwordHash', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'Rohit Fan',
      email: `  Rohit.Fan${TEST_EMAIL_DOMAIN} `,
      password: 'Cricket2026!',
      role: 'ADMIN',
    });

    assert.equal(res.status, 201);
    assert.ok(res.body.token);
    assert.equal(res.body.user.name, 'Rohit Fan');
    assert.equal(res.body.user.email, `rohit.fan${TEST_EMAIL_DOMAIN}`);
    assert.equal(res.body.user.role, 'FAN');
    assert.equal(res.body.user.passwordHash, undefined);
    assert.equal(res.body.user.password, undefined);
  });

  it('rejects duplicate email signup (case-insensitive)', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'Duplicate User',
      email: `ROHIT.FAN${TEST_EMAIL_DOMAIN}`,
      password: 'Cricket2026!',
    });

    assert.equal(res.status, 409);
    assert.ok(res.body.error);
  });

  it('rejects invalid signup input', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'X',
      email: 'invalid-email',
      password: 'short',
    });

    assert.equal(res.status, 400);
    assert.ok(res.body.error);
  });

  it('logs in an existing user with normalized email and rejects wrong password', async () => {
    const okRes = await request(app).post('/api/auth/login').send({
      email: `ROHIT.FAN${TEST_EMAIL_DOMAIN}`,
      password: 'Cricket2026!',
    });

    assert.equal(okRes.status, 200);
    assert.ok(okRes.body.token);
    assert.equal(okRes.body.user.email, `rohit.fan${TEST_EMAIL_DOMAIN}`);
    assert.equal(okRes.body.user.role, 'FAN');
    assert.equal(okRes.body.user.passwordHash, undefined);

    const badRes = await request(app).post('/api/auth/login').send({
      email: `rohit.fan${TEST_EMAIL_DOMAIN}`,
      password: 'WrongPassword!',
    });

    assert.equal(badRes.status, 401);
    assert.equal(badRes.body.error, 'Invalid email or password');
  });

  it('rejects missing or invalid bearer tokens on protected routes', async () => {
    const missingRes = await request(protectedTestApp).get('/protected/me');
    assert.equal(missingRes.status, 401);

    const invalidRes = await request(protectedTestApp)
      .get('/protected/me')
      .set('Authorization', 'Bearer invalid.jwt.token');
    assert.equal(invalidRes.status, 401);
  });

  it('denies FAN access to ADMIN route and allows ADMIN access', async () => {
    const fanLogin = await request(app).post('/api/auth/login').send({
      email: `rohit.fan${TEST_EMAIL_DOMAIN}`,
      password: 'Cricket2026!',
    });

    const fanRes = await request(protectedTestApp)
      .get('/protected/admin')
      .set('Authorization', `Bearer ${fanLogin.body.token}`);
    assert.equal(fanRes.status, 403);

    const adminUser = await prisma.user.create({
      data: {
        name: 'Match Admin',
        email: `admin${TEST_EMAIL_DOMAIN}`,
        passwordHash: await hashPassword('AdminPass2026!'),
        role: 'ADMIN',
      },
    });
    const adminToken = signToken(adminUser);

    const adminRes = await request(protectedTestApp)
      .get('/protected/admin')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminRes.status, 200);
    assert.deepEqual(adminRes.body, { ok: true, adminId: adminUser.id });
  });
});
