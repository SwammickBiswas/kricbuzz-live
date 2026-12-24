import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from './database.service';

// Keep configuration and external clients local to this unit test.
jest.mock('@nestjs/config', () => ({ ConfigService: class ConfigService {} }));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: jest.fn() }));
jest.mock('./generated/prisma/client', () => ({
  PrismaClient: class {
    $connect = jest.fn().mockResolvedValue(undefined);
    $disconnect = jest.fn().mockResolvedValue(undefined);
    $on = jest.fn();
    $extends() { return this; }
  },
}));

describe('DatabaseService', () => {
  it('resolves the service with isolated configuration', async () => {
    const values: Record<string, string> = {
      DATABASE_URL: 'postgresql://test:test@localhost:5432/unit_test',
    };
    const config = {
      get: (key: string, fallback?: unknown) => values[key] ?? fallback,
      getOrThrow: (key: string) => {
        if (values[key] === undefined) throw new Error('Missing test config: ' + key);
        return values[key];
      },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [DatabaseService, { provide: ConfigService, useValue: config }],
    }).compile();

    try {
      expect(moduleRef.get(DatabaseService)).toBeInstanceOf(DatabaseService);
    } finally {
      await moduleRef.close();
    }
  });
});
