import '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { hashPassword } from '../src/utils/password.js';
import { ensureDemoMatch } from '../src/services/matchService.js';

async function main() {
  await ensureDemoMatch();

  const fanPassword = await hashPassword('FanPass2026!');
  const adminPassword = await hashPassword('AdminPass2026!');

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

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
