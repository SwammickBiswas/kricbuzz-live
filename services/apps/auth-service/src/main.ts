import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AuthServiceModule } from './auth-service.module';

async function bootstrap() {
  const app = await NestFactory.create(AuthServiceModule, {
    rawBody: true,
  });
  app.setGlobalPrefix('api');

  const configService = app.get(ConfigService);

  app.enableShutdownHooks();

  const port = Number(configService.get('AUTH_SERVICE_PORT') ?? 4001);

  await app.listen(port);

  console.log(`Auth Service running on port ${port}`);
}

bootstrap();
