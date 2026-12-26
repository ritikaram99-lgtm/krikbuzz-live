import { pathToFileURL } from 'node:url';
import '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { hashPassword } from '../src/utils/password.js';
import { ensureDemoMatch } from '../src/services/matchService.js';

/**
 * Validate that SEED_ADMIN_PASSWORD is present, non-placeholder, and within bcrypt's 72-byte limit.
 */
export function resolveSeedAdminPassword(targetEnv = process.env) {
  const password = targetEnv?.SEED_ADMIN_PASSWORD;
  if (typeof password !== 'string' || password.trim().length === 0) {
    throw new Error(
      'SEED_ADMIN_PASSWORD is required to seed the ADMIN account. Set a strong password (8-72 UTF-8 bytes) and retry.'
    );
  }
  if (password.startsWith('replace_with_')) {
    throw new Error(
      'SEED_ADMIN_PASSWORD must not be a placeholder value. Provide a real strong password.'
    );
  }
  if (password.length < 8) {
    throw new Error('SEED_ADMIN_PASSWORD must be at least 8 characters.');
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('SEED_ADMIN_PASSWORD must not exceed 72 UTF-8 bytes.');
  }
  return password;
}

export async function runSeed({ targetEnv = process.env } = {}) {
  const rawAdminPassword = resolveSeedAdminPassword(targetEnv);
  const rawFanPassword = targetEnv?.SEED_FAN_PASSWORD || 'FanPass2026!';

  await ensureDemoMatch();

  const fanPassword = await hashPassword(rawFanPassword);
  const adminPassword = await hashPassword(rawAdminPassword);

  await prisma.user.upsert({
    where: { email: 'fan@krikbuzz.demo' },
    update: {},
    create: {
      name: 'Demo Fan',
      email: 'fan@krikbuzz.demo',
      passwordHash: fanPassword,
      role: 'FAN',
    },
  });

  await prisma.user.upsert({
    where: { email: 'admin@krikbuzz.demo' },
    update: {},
    create: {
      name: 'Demo Admin',
      email: 'admin@krikbuzz.demo',
      passwordHash: adminPassword,
      role: 'ADMIN',
    },
  });

  console.log('Seeded demo match and test accounts (fan@krikbuzz.demo, admin@krikbuzz.demo).');
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runSeed()
    .catch((err) => {
      console.error('Seed failed:', err.message);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
