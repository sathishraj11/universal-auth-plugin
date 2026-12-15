import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { PrismaAdapter } from './prisma.adapter.js';
import { PrismaRateLimitStore } from './prisma-rate-limit.store.js';

const databaseUrl = process.env.DATABASE_URL;

test('Prisma adapter persists users, organizations, and memberships', {
  skip: !databaseUrl,
}, async () => {
  const prisma = new PrismaClient();
  const adapter = new PrismaAdapter(prisma);
  const email = `prisma-integration-${Date.now()}-${process.env.GITHUB_RUN_ID ?? 'local'}@example.invalid`;
  let organizationId: string | undefined;

  try {
    const user = await adapter.createUser({
      email,
      passwordHash: 'integration-test-password-hash',
    });
    const organization = await adapter.createOrganization('Integration Organization', user.id);
    organizationId = organization.id;
    const membership = await adapter.findOrganizationMember(user.id, organization.id);

    assert.equal(membership?.role, 'OWNER');
    assert.equal((await adapter.findUserOrganizations(user.id))[0]?.organization.id, organization.id);
  } finally {
    await prisma.user.deleteMany({ where: { email } });
    if (organizationId) {
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
    await prisma.$disconnect();
  }
});

test('Prisma rate limiter applies a limit atomically across concurrent requests', {
  skip: !databaseUrl,
}, async () => {
  const prisma = new PrismaClient();
  const store = new PrismaRateLimitStore(prisma);
  const key = `integration:${Date.now()}:${process.env.GITHUB_RUN_ID ?? 'local'}`;
  const now = Date.now();

  try {
    const results = await Promise.all(
      Array.from({ length: 8 }, () => store.consume(key, now, 60_000, 5))
    );

    assert.equal(results.filter((result) => result.allowed).length, 5);
    assert.equal(results.filter((result) => !result.allowed).length, 3);

    await store.cleanupExpired(now + 60_001);
    assert.equal(
      await prisma.rateLimitBucket.count({ where: { key } }),
      0
    );
  } finally {
    await prisma.rateLimitBucket.deleteMany({ where: { key } });
    await prisma.$disconnect();
  }
});
