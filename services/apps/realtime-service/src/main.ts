import { NestFactory } from '@nestjs/core';
import { LiveFeedModule } from './live-feed';
async function bootstrap() {
  const app = await NestFactory.create(LiveFeedModule);
  app.enableShutdownHooks();
  const port = Number(process.env.REALTIME_SERVICE_PORT || 4004);
  await app.listen(port, '127.0.0.1');
  console.log('Realtime listening on ' + port);
}
void bootstrap();
