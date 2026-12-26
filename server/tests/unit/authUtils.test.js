import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../../src/utils/password.js';
import { signToken, verifyToken } from '../../src/utils/jwt.js';
import {
  normalizeEmail,
  validateLoginInput,
  validateSignupInput,
} from '../../src/utils/validation.js';
import { authorize } from '../../src/middleware/authorize.js';
import { resolveSeedAdminPassword } from '../../prisma/seed.js';

describe('Auth utilities (unit)', () => {
  it('hashes and verifies passwords with bcrypt', async () => {
    const plain = 'StrongPass123!';
    const hash = await hashPassword(plain);

    assert.notEqual(hash, plain);
    assert.ok(hash.startsWith('$2b$'));
    assert.equal(await verifyPassword(plain, hash), true);
    assert.equal(await verifyPassword('WrongPass123!', hash), false);
  });

  it('signs and verifies JWTs and rejects tampered tokens', () => {
    const token = signToken({ id: 'user_123', role: 'FAN' });
    const decoded = verifyToken(token);

    assert.equal(decoded.sub, 'user_123');
    assert.equal(decoded.role, 'FAN');
    assert.ok(decoded.exp > decoded.iat);

    assert.throws(() => verifyToken(`${token}tampered`));
  });

  it('normalizes emails and validates signup/login inputs', () => {
    assert.equal(normalizeEmail('  Fan@Example.COM '), 'fan@example.com');

    const signupData = validateSignupInput({
      name: '  Virat Fan  ',
      email: '  Fan@Example.COM ',
      password: 'Password123',
    });
    assert.deepEqual(signupData, {
      name: 'Virat Fan',
      email: 'fan@example.com',
      password: 'Password123',
    });

    assert.throws(() => validateSignupInput({ name: 'A', email: 'bad', password: '123' }));
    assert.throws(() =>
      validateSignupInput({ name: 'Valid Name', email: 'a@b.com', password: 'a'.repeat(73) })
    );
    // 25 3-byte UTF-8 characters = 75 bytes (> 72 bytes even though length is 25)
    assert.throws(() =>
      validateSignupInput({ name: 'Valid Name', email: 'a@b.com', password: '₹'.repeat(25) })
    );
    assert.throws(() => validateLoginInput({ email: 'not-an-email', password: '' }));
  });

  it('authorize middleware denies FAN and allows ADMIN', () => {
    const adminOnly = authorize('ADMIN');

    let deniedErr;
    adminOnly({ user: { id: '1', role: 'FAN' } }, {}, (err) => {
      deniedErr = err;
    });
    assert.equal(deniedErr.statusCode, 403);

    let allowedErr;
    adminOnly({ user: { id: '2', role: 'ADMIN' } }, {}, (err) => {
      allowedErr = err;
    });
    assert.equal(allowedErr, undefined);
  });

  it('resolveSeedAdminPassword rejects missing, placeholder, short, or >72-byte passwords', () => {
    assert.throws(() => resolveSeedAdminPassword({}), /SEED_ADMIN_PASSWORD is required/);
    assert.throws(
      () => resolveSeedAdminPassword({ SEED_ADMIN_PASSWORD: 'replace_with_strong_admin_password' }),
      /placeholder/
    );
    assert.throws(() => resolveSeedAdminPassword({ SEED_ADMIN_PASSWORD: 'short' }), /at least 8/);
    assert.throws(
      () => resolveSeedAdminPassword({ SEED_ADMIN_PASSWORD: 'a'.repeat(73) }),
      /72 UTF-8 bytes/
    );
    assert.equal(
      resolveSeedAdminPassword({ SEED_ADMIN_PASSWORD: 'ValidStrongAdminPass!2026' }),
      'ValidStrongAdminPass!2026'
    );
  });
});
