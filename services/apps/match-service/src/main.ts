import { NestFactory } from '@nestjs/core';
import { MatchServiceModule } from './match-service.module';

async function bootstrap() {
  const app = await NestFactory.create(MatchServiceModule);

  app.enableShutdownHooks();

  const port = Number(process.env.MATCH_SERVICE_PORT ?? 4002);

  await app.listen(port, '127.0.0.1');

  console.log(`Match Service running on port ${port}`);
}

bootstrap();
