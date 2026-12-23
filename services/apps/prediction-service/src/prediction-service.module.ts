import { Module } from '@nestjs/common';
import { PredictionServiceController } from './prediction-service.controller';
import { PredictionServiceService } from './prediction-service.service';

@Module({
  imports: [],
  controllers: [PredictionServiceController],
  providers: [PredictionServiceService],
})
export class PredictionServiceModule {}
