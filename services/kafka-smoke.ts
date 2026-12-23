import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { KafkaModule, KafkaService } from './libs/kafka/src';

@Module({ imports: [ConfigModule.forRoot({ isGlobal: true }), KafkaModule] })
class SmokeModule {}

async function main() {
  const app = await NestFactory.createApplicationContext(SmokeModule);
  const kafka = app.get(KafkaService);
  let timer: NodeJS.Timeout | undefined;
  try {
    await kafka.provisionLocal();
    const id = randomUUID();
    let done!: () => void;
    const received = new Promise<void>(resolve => { done = resolve; });
    await kafka.subscribe('smoke-' + id, ['kricbuzz.smoke'], async event => {
      if (event.id === id && event.payload === 'ping') done();
    });
    await kafka.publish({ id, topic: 'kricbuzz.smoke', key: 'demo',
      payload: 'ping', createdAt: new Date().toISOString() });
    await Promise.race([received, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('No matching Kafka event in 30s')), 30000);
    })]);
    console.log('PASS Kafka round trip', id);
  } finally {
    clearTimeout(timer);
    await app.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
