import { PrismaClient } from '@prisma/client';
import {
  RateLimitResult,
  RateLimitStore,
} from '../transport/rate-limiter.js';

export class PrismaRateLimitStore implements RateLimitStore {
  constructor(private readonly prisma: PrismaClient) {}

  async consume(key: string, now: number, windowMs: number, limit: number): Promise<RateLimitResult> {
    if (!key || !Number.isInteger(now) || windowMs < 1 || limit < 1) {
      throw new RangeError('Rate-limit key and positive limits are required.');
    }

    return this.prisma.$transaction(async (transaction) => {
      await transaction.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtext(${key}))
      `;

      const rows = await transaction.$queryRaw<Array<{ timestamps: bigint[]; expiresAt: bigint }>>`
        SELECT "timestamps", "expiresAt"
        FROM "RateLimitBucket"
        WHERE "key" = ${key}
        LIMIT 1
      `;

      const cutoff = BigInt(now - windowMs);
      const active = (rows[0]?.timestamps ?? [])
        .filter((timestamp) => timestamp > cutoff)
        .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
      const allowed = active.length < limit;
      const timestamps = allowed ? [...active, BigInt(now)] : active;
      const resetAt = timestamps.length > 0
        ? Number(timestamps[0]) + windowMs
        : now + windowMs;

      await transaction.rateLimitBucket.upsert({
        where: { key },
        create: {
          key,
          timestamps,
          expiresAt: BigInt(resetAt),
        },
        update: {
          timestamps,
          expiresAt: BigInt(resetAt),
        },
      });

      return {
        allowed,
        limit,
        remaining: Math.max(0, limit - timestamps.length),
        resetAt,
      };
    });
  }

  async cleanupExpired(now: number = Date.now()): Promise<void> {
    await this.prisma.rateLimitBucket.deleteMany({
      where: { expiresAt: { lt: BigInt(now) } },
    });
  }
}
