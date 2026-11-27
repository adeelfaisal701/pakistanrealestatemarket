import { HttpException, HttpStatus, Inject, Injectable, Optional } from '@nestjs/common';
import { createHash } from 'crypto';
import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  RateLimitBucket,
  RateLimitBucketDocument,
} from './schemas/rate-limit-bucket.schema';

export type AuthRateLimitAction =
  | 'login'
  | 'admin-login'
  | 'registration'
  | 'report'
  | 'visitor-session'
  | 'visitor-conversation'
  | 'visitor-message'
  | 'visitor-read';

export const AUTH_RATE_LIMITS = {
  login: {
    windowMs: 15 * 60 * 1000,
    perIp: 30,
    perAccount: 8,
  },
  'admin-login': {
    windowMs: 15 * 60 * 1000,
    perIp: 5,
    perAccount: 5,
  },
  registration: {
    windowMs: 60 * 60 * 1000,
    perIp: 20,
    perAccount: 5,
  },
  report: {
    windowMs: 60 * 60 * 1000,
    perIp: 10,
    perAccount: 3,
    perContext: 20,
  },
  'visitor-session': {
    windowMs: 60 * 60 * 1000,
    perIp: 10,
    perAccount: 0,
    perContext: 100,
  },
  'visitor-conversation': {
    windowMs: 60 * 60 * 1000,
    perIp: 20,
    perAccount: 5,
    perContext: 50,
  },
  'visitor-message': {
    windowMs: 60 * 1000,
    perIp: 120,
    perAccount: 20,
    perContext: 100,
  },
  'visitor-read': {
    windowMs: 60 * 1000,
    perIp: 300,
    perAccount: 120,
    perContext: 180,
  },
} as const;

interface MemoryRateLimitBucket {
  count: number;
  expiresAt: number;
}

export function normalizeAuthEmail(email: unknown): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

@Injectable()
export class AuthRateLimitService {
  private readonly buckets = new Map<string, MemoryRateLimitBucket>();
  private requestsSinceCleanup = 0;
  private readonly now = () => Date.now();

  constructor(
    @Optional()
    @Inject(getModelToken(RateLimitBucket.name))
    private readonly bucketModel?: Model<RateLimitBucketDocument>,
  ) {}

  async consume(
    action: AuthRateLimitAction,
    ipAddress: string,
    account: unknown,
    context?: unknown | unknown[],
  ): Promise<void> {
    const policy = AUTH_RATE_LIMITS[action];
    const now = this.now();
    const accountValue = normalizeAuthEmail(account);
    const contextValues = (Array.isArray(context) ? context : [context])
      .map(normalizeAuthEmail)
      .filter(Boolean);
    const entries: { key: string; limit: number }[] = [
      { key: this.bucketKey(action, 'ip', ipAddress || 'unknown'), limit: policy.perIp },
    ];
    if (accountValue && policy.perAccount > 0) {
      entries.push({
        key: this.bucketKey(action, 'account', accountValue),
        limit: policy.perAccount,
      });
    }
    if ('perContext' in policy) {
      for (const contextValue of contextValues) {
        entries.push({
          key: this.bucketKey(action, 'context', contextValue),
          limit: policy.perContext,
        });
      }
    }

    if (this.bucketModel) {
      for (const entry of entries) {
        await this.consumeShared(entry.key, entry.limit, policy.windowMs, now);
      }
    } else {
      this.consumeInMemory(entries, policy.windowMs, now);
    }

    this.cleanupExpiredBuckets(now);
  }

  async clearAccount(action: AuthRateLimitAction, email: unknown): Promise<void> {
    const account = normalizeAuthEmail(email);
    if (!account) return;
    const key = this.bucketKey(action, 'account', account);
    this.buckets.delete(key);
    if (this.bucketModel) await this.bucketModel.deleteOne({ _id: key }).exec();
  }

  private consumeInMemory(
    entries: { key: string; limit: number }[],
    windowMs: number,
    now: number,
  ): void {
    if (entries.some(({ key, limit }) => {
      const bucket = this.buckets.get(key);
      return bucket && bucket.expiresAt > now && bucket.count >= limit;
    })) this.tooManyRequests();

    for (const { key } of entries) {
      const bucket = this.buckets.get(key);
      if (!bucket || bucket.expiresAt <= now) {
        this.buckets.set(key, { count: 1, expiresAt: now + windowMs });
      } else bucket.count += 1;
    }
  }

  private async consumeShared(
    key: string,
    limit: number,
    windowMs: number,
    now: number,
  ): Promise<void> {
    const active = await this.bucketModel!.updateOne(
      { _id: key, expiresAt: { $gt: new Date(now) }, count: { $lt: limit } },
      { $inc: { count: 1 } },
    ).exec();
    if (active.modifiedCount === 1) return;

    const blocked = await this.bucketModel!
      .exists({ _id: key, expiresAt: { $gt: new Date(now) }, count: { $gte: limit } });
    if (blocked) this.tooManyRequests();

    await this.bucketModel!.deleteOne({ _id: key, expiresAt: { $lte: new Date(now) } }).exec();
    try {
      await this.bucketModel!.create({
        _id: key,
        key,
        count: 1,
        expiresAt: new Date(now + windowMs),
      });
    } catch (error) {
      if ((error as { code?: number })?.code !== 11000) throw error;
      const retry = await this.bucketModel!.updateOne(
        { _id: key, expiresAt: { $gt: new Date(now) }, count: { $lt: limit } },
        { $inc: { count: 1 } },
      ).exec();
      if (retry.modifiedCount !== 1) this.tooManyRequests();
    }
  }

  private tooManyRequests(): never {
    throw new HttpException(
      'Too many requests. Try again later.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  private bucketKey(
    action: AuthRateLimitAction,
    subject: 'ip' | 'account' | 'context',
    value: string,
  ): string {
    const digest = createHash('sha256')
      .update(`${action}:${subject}:${value}`)
      .digest('hex');
    return `${action}:${subject}:${digest}`;
  }

  private cleanupExpiredBuckets(now: number): void {
    this.requestsSinceCleanup += 1;
    if (this.requestsSinceCleanup < 256) return;

    this.requestsSinceCleanup = 0;
    for (const [key, bucket] of this.buckets) {
      if (bucket.expiresAt <= now) this.buckets.delete(key);
    }
  }
}
