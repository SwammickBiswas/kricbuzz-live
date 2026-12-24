import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { RedisService } from './redis.service';

// Keep configuration and external clients local to this unit test.
jest.mock('@nestjs/config', () => ({ ConfigService: class ConfigService {} }));
jest.mock('ioredis', () => {
  const Redis = jest.fn().mockImplementation(() => ({
    status: 'wait',
    on: jest.fn().mockReturnThis(),
    once: jest.fn().mockReturnThis(),
    connect: jest.fn().mockResolvedValue(undefined),
    quit: jest.fn().mockResolvedValue('OK'),
    disconnect: jest.fn(),
    ping: jest.fn().mockResolvedValue('PONG'),
  }));
  return { __esModule: true, default: Redis, Redis };
});

describe('RedisService', () => {
  it('resolves the service with isolated configuration', async () => {
    const values: Record<string, string> = {
      REDIS_URL: 'redis://localhost:6379',
    };
    const config = {
      get: (key: string, fallback?: unknown) => values[key] ?? fallback,
      getOrThrow: (key: string) => {
        if (values[key] === undefined) throw new Error('Missing test config: ' + key);
        return values[key];
      },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [RedisService, { provide: ConfigService, useValue: config }],
    }).compile();

    try {
      expect(moduleRef.get(RedisService)).toBeInstanceOf(RedisService);
    } finally {
      await moduleRef.close();
    }
  });
});
