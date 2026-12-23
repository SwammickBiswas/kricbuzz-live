import { Module } from '@nestjs/common';
import { MatchServiceController } from './match-service.controller';
import { MatchServiceService } from './match-service.service';
import { MatchRoutesModule } from './matches.internal';

@Module({
  imports: [MatchRoutesModule],
  controllers: [MatchServiceController],
  providers: [MatchServiceService],
})
export class MatchServiceModule {}
