import { Module } from '@nestjs/common';
import { RedisModule, RedisService } from '@app/redis';
import { CricketEngineService } from './cricket-engine.service';
import { ScoreCache } from './cache';
@Module({
  imports: [RedisModule],
  providers: [
    CricketEngineService,
    {
      provide: ScoreCache,
      inject: [RedisService],
      useFactory: (r: RedisService) => new ScoreCache(r.getClient()),
    },
  ],
  exports: [CricketEngineService, ScoreCache],
})
export class CricketEngineModule {}
