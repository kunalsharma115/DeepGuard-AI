import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const demoEmail = 'demo@deepguard.ai';
  const demoPassword = 'DemoPass123';
  const passwordHash = await bcrypt.hash(demoPassword, 10);

  const user = await prisma.user.upsert({
    where: { email: demoEmail },
    update: {
      name: 'Demo Reviewer',
      passwordHash,
    },
    create: {
      name: 'Demo Reviewer',
      email: demoEmail,
      passwordHash,
      role: 'USER',
    },
  });

  console.log(
    JSON.stringify({
      seeded: true,
      userId: user.id,
      email: user.email,
      name: user.name,
    })
  );
}

main()
  .catch((error) => {
    console.error('Failed to seed demo user:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
