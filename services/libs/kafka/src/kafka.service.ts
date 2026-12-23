import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Kafka,
  Consumer,
  Producer,
  EachMessagePayload,
  Partitioners,
} from 'kafkajs';
import { z } from 'zod';

export const topics = [
  'match.ball.created',
  'match.over.completed',
  'match.innings.completed',
  'match.completed',
  'ai.commentary.generated',
  'ai.summary.generated',
  'prediction.scored',
  'leaderboard.updated',
  'chat.message.approved',
  'notification.wicket',
  'kricbuzz.smoke',
  'kricbuzz.dlq',
] as const;
export type Topic = (typeof topics)[number];
export const envelope = z.object({
  id: z.string().min(1),
  key: z.string().min(1),
  topic: z.enum(topics),
  payload: z.json(),
  createdAt: z.iso.datetime(),
});
export type Event = z.infer<typeof envelope>;
export type Handler = (
  event: Event,
  context: EachMessagePayload,
) => Promise<void>;

@Injectable()
export class KafkaService implements OnModuleDestroy {
  private readonly kafka: Kafka;
  private readonly producer: Producer;
  private connection?: Promise<void>;
  private readonly consumers = new Map<string, Consumer>();

  constructor(config: ConfigService) {
    const brokers = config
      .getOrThrow<string>('KAFKA_BROKERS')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!brokers.length) throw new Error('Missing Kafka brokers');
    this.kafka = new Kafka({
      brokers,
      clientId: config.get<string>('KAFKA_CLIENT_ID') ?? 'kricbuzz',
      connectionTimeout: Number(
        config.get('KAFKA_CONNECTION_TIMEOUT') ?? 10000,
      ),
      requestTimeout: Number(config.get('KAFKA_REQUEST_TIMEOUT') ?? 30000),
      retry: { retries: Number(config.get('KAFKA_RETRIES') ?? 5) },
    });
    this.producer = this.kafka.producer({
      allowAutoTopicCreation: false,
      maxInFlightRequests: 1,
      createPartitioner: Partitioners.DefaultPartitioner,
    });
  }

  // Run once per development cluster, not on each HTTP request.
  async provisionLocal() {
    const admin = this.kafka.admin();
    try {
      await admin.connect();
      return await admin.createTopics({
        waitForLeaders: true,
        topics: topics.map((topic) => ({
          topic,
          numPartitions: 3,
          replicationFactor: 1,
        })),
      });
    } finally {
      await admin.disconnect();
    }
  }

  async publish(input: Event) {
    const event = envelope.parse(input);
    this.connection ??= this.producer.connect().catch((error: unknown) => {
      this.connection = undefined;
      throw error;
    });
    await this.connection;
    await this.producer.send({
      topic: event.topic,
      acks: -1,
      messages: [{ key: event.key, value: JSON.stringify(event) }],
    });
  }

  async subscribe(groupId: string, names: Topic[], handle: Handler) {
    if (this.consumers.has(groupId))
      throw new Error('Register all topics for a group together');
    const consumer = this.kafka.consumer({
      groupId,
      allowAutoTopicCreation: false,
    });
    this.consumers.set(groupId, consumer);
    try {
      await consumer.connect();
      await consumer.subscribe({ topics: names, fromBeginning: true });
      await consumer.run({
        eachMessage: async (ctx) => {
          const { topic, partition, message, heartbeat } = ctx;
          const raw = message.value?.toString() ?? '';
          let lastError: unknown;
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              const event = envelope.parse(JSON.parse(raw));
              if (
                event.topic !== topic ||
                event.key !== message.key?.toString()
              ) {
                throw new Error('Event routing mismatch');
              }
              await handle(event, ctx);
              return;
            } catch (error) {
              lastError = error;
              if (attempt < 2) {
                await new Promise((resolve) =>
                  setTimeout(resolve, 250 * 2 ** attempt),
                );
                await heartbeat();
              }
            }
          }
          if (topic === 'kricbuzz.dlq') throw lastError;
          // Offset is only eligible for commit after the dead letter is acknowledged.
          await this.publish({
            id: [topic, partition, message.offset].join(':') + ':' + groupId,
            topic: 'kricbuzz.dlq',
            key: message.key?.toString() || topic,
            createdAt: new Date().toISOString(),
            payload: {
              groupId,
              topic,
              partition,
              offset: message.offset,
              raw,
              reason:
                lastError instanceof Error ? lastError.name : 'HandlerFailure',
            },
          });
        },
      });
    } catch (error) {
      this.consumers.delete(groupId);
      await consumer.disconnect();
      throw error;
    }
  }

  async onModuleDestroy() {
    await Promise.allSettled(
      [...this.consumers.values()].map((c) => c.disconnect()),
    );
    if (this.connection) await this.producer.disconnect();
  }
}
