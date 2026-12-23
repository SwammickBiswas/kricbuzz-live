import { Controller, Get } from '@nestjs/common';
import { PredictionServiceService } from './prediction-service.service';

@Controller()
export class PredictionServiceController {
  constructor(private readonly predictionServiceService: PredictionServiceService) {}

  @Get()
  getHello(): string {
    return this.predictionServiceService.getHello();
  }
}
