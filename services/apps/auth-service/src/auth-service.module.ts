import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '@app/database';
import { RedisModule } from '@app/redis';
import { AccountsModule } from '@app/common/clerk-accounts';
import { AuthServiceController } from './auth-service.controller';
import { AuthServiceService } from './auth-service.service';
import { ClerkWebhookController } from './clerk-webhook.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    DatabaseModule,
    RedisModule,
    AccountsModule,
  ],
  controllers: [AuthServiceController, ClerkWebhookController],
  providers: [AuthServiceService],
})
export class AuthServiceModule {}
