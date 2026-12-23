import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { CommonModule, ClerkAuthGuard } from '@app/common';
import { AccountsModule } from '@app/common/clerk-accounts';
import { AccountGuard } from './account.guard';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { MatchesController } from './matches.controller';
import { WsProxyModule } from './ws-proxy';
import { PredictionsController } from './predictions.controller';
import { ChatController } from './chat.controller';
import { AiController } from './ai.controller';
import { SimulationsController } from './simulations.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    CommonModule,
    AccountsModule,
    WsProxyModule,
  ],
  controllers: [
    AppController,
    MatchesController,
    PredictionsController,
    ChatController,
    AiController,
    SimulationsController,
  ],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useExisting: ClerkAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AccountGuard,
    },
  ],
})
export class AppModule {}
