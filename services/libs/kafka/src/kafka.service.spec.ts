import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { KafkaService } from './kafka.service';

// Keep configuration and external clients local to this unit test.
jest.mock('@nestjs/config', () => ({ ConfigService: class ConfigService {} }));
jest.mock('kafkajs', () => ({
  Partitioners: { DefaultPartitioner: jest.fn() },
  Kafka: jest.fn().mockImplementation(() => ({
    producer: jest.fn(() => ({
      connect: jest.fn().mockResolvedValue(undefined),
      disconnect: jest.fn().mockResolvedValue(undefined),
      send: jest.fn(),
    })),
  })),
}));

describe('KafkaService', () => {
  it('resolves the service with isolated configuration', async () => {
    const values: Record<string, string> = {
      KAFKA_BROKERS: 'localhost:9092',
    };
    const config = {
      get: (key: string, fallback?: unknown) => values[key] ?? fallback,
      getOrThrow: (key: string) => {
        if (values[key] === undefined) throw new Error('Missing test config: ' + key);
        return values[key];
      },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [KafkaService, { provide: ConfigService, useValue: config }],
    }).compile();

    try {
      expect(moduleRef.get(KafkaService)).toBeInstanceOf(KafkaService);
    } finally {
      await moduleRef.close();
    }
  });
});
