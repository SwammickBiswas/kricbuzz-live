import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;
  private readonly defaultTTL: number;

  constructor(private readonly configService: ConfigService) {
    this.defaultTTL = Number(
      this.configService.get('REDIS_DEFAULT_TTL') ?? 3600,
    );

    if (!Number.isSafeInteger(this.defaultTTL) || this.defaultTTL < 0) {
      throw new Error('Invalid REDIS_DEFAULT_TTL');
    }

    this.client = new Redis(
      this.configService.getOrThrow<string>('REDIS_URL'),
      {
        lazyConnect: true,
        maxRetriesPerRequest: 3,
        connectTimeout: 10000,
        enableReadyCheck: true,
        retryStrategy(times) {
          return Math.min(times * 200, 5000);
        },
      },
    );

    this.client.on('ready', () => {
      this.logger.log('Redis connected successfully');
    });

    this.client.on('error', (error) => {
      this.logger.error(error.message);
    });

    this.client.on('reconnecting', () => {
      this.logger.warn('Redis reconnecting...');
    });

    this.client.on('close', () => {
      this.logger.warn('Redis connection closed');
    });
  }

  async onModuleInit(): Promise<void> {
    await this.client.connect();
    await this.client.ping();
  }

  getClient(): Redis {
    return this.client;
  }

  async set<T>(
    key: string,
    value: T,
    ttl: number = this.defaultTTL,
  ): Promise<void> {
    if (!Number.isSafeInteger(ttl) || ttl < 0) {
      throw new Error('Invalid Redis TTL');
    }

    const data = JSON.stringify(value);

    if (data === undefined) {
      throw new Error('Value cannot be serialized');
    }

    if (ttl > 0) {
      await this.client.set(key, data, 'EX', ttl);
    } else {
      await this.client.set(key, data);
    }
  }

  async get<T>(key: string): Promise<T | null> {
    const data = await this.client.get(key);

    if (data === null) {
      return null;
    }

    return JSON.parse(data) as T;
  }

  async delete(key: string): Promise<number> {
    return this.client.del(key);
  }

  async exists(key: string): Promise<boolean> {
    return (await this.client.exists(key)) === 1;
  }

  async expire(key: string, seconds: number): Promise<boolean> {
    return (await this.client.expire(key, seconds)) === 1;
  }

  async ttl(key: string): Promise<number> {
    return this.client.ttl(key);
  }

  async increment(key: string): Promise<number> {
    return this.client.incr(key);
  }

  async decrement(key: string): Promise<number> {
    return this.client.decr(key);
  }

  async ping(): Promise<string> {
    return this.client.ping();
  }

  async updateScore(key: string, member: string, score: number): Promise<void> {
    await this.client.zadd(key, score, member);
  }

  async getLeaderboard(
    key: string,
    limit: number = 10,
  ): Promise<{ userId: string; score: number }[]> {
    if (!Number.isSafeInteger(limit) || limit < 1) {
      throw new Error('Invalid leaderboard limit');
    }

    const data = await this.client.zrevrange(key, 0, limit - 1, 'WITHSCORES');

    const leaderboard: { userId: string; score: number }[] = [];

    for (let i = 0; i < data.length; i += 2) {
      leaderboard.push({
        userId: data[i],
        score: Number(data[i + 1]),
      });
    }

    return leaderboard;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status === 'ready') {
      await this.client.quit().catch(() => this.client.disconnect());
    } else {
      this.client.disconnect();
    }

    this.logger.log('Redis disconnected');
  }
}
