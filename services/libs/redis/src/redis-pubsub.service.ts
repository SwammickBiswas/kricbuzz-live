import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { RedisService } from './redis.service';

type MessageHandler = (message: unknown) => void;

@Injectable()
export class RedisPubSubService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisPubSubService.name);

  private readonly publisher: Redis;
  private readonly subscriber: Redis;

  private readonly handlers = new Map<string, Set<MessageHandler>>();

  constructor(private readonly redisService: RedisService) {
    this.publisher = this.redisService.getClient().duplicate({
      lazyConnect: true,
    });

    this.subscriber = this.redisService.getClient().duplicate({
      lazyConnect: true,
      autoResubscribe: true,
    });

    this.publisher.on('error', (error) => {
      this.logger.error(`Publisher error: ${error.message}`);
    });

    this.subscriber.on('error', (error) => {
      this.logger.error(`Subscriber error: ${error.message}`);
    });

    this.subscriber.on('message', (channel, message) => {
      try {
        const data: unknown = JSON.parse(message);
        const handlers = this.handlers.get(channel);

        handlers?.forEach((handler) => {
          try {
            handler(data);
          } catch {
            this.logger.error(`Handler failed for ${channel}`);
          }
        });
      } catch {
        this.logger.error(`Invalid JSON received on ${channel}`);
      }
    });
  }

  async publish<T>(channel: string, data: T): Promise<number> {
    return this.publisher.publish(channel, JSON.stringify(data));
  }

  async subscribe(channel: string, handler: MessageHandler): Promise<void> {
    let handlers = this.handlers.get(channel);

    if (!handlers) {
      handlers = new Set<MessageHandler>();
      this.handlers.set(channel, handlers);
    }

    handlers.add(handler);

    try {
      await this.subscriber.subscribe(channel);
      this.logger.log(`Subscribed to ${channel}`);
    } catch (error) {
      handlers.delete(handler);

      if (handlers.size === 0) {
        this.handlers.delete(channel);
      }

      throw error;
    }
  }

  async unsubscribe(channel: string, handler?: MessageHandler): Promise<void> {
    const handlers = this.handlers.get(channel);

    if (handler && handlers) {
      handlers.delete(handler);

      if (handlers.size > 0) {
        return;
      }
    }

    await this.subscriber.unsubscribe(channel);
    this.handlers.delete(channel);
  }

  async onModuleDestroy(): Promise<void> {
    this.handlers.clear();

    await Promise.all(
      [this.publisher, this.subscriber].map(async (client) => {
        if (client.status === 'ready') {
          await client.quit().catch(() => client.disconnect());
        } else {
          client.disconnect();
        }
      }),
    );

    this.logger.log('Redis Pub/Sub disconnected');
  }
}
