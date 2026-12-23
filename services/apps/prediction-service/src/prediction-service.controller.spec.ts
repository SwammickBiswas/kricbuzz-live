import { Test, TestingModule } from '@nestjs/testing';
import { PredictionServiceController } from './prediction-service.controller';
import { PredictionServiceService } from './prediction-service.service';

describe('PredictionServiceController', () => {
  let predictionServiceController: PredictionServiceController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [PredictionServiceController],
      providers: [PredictionServiceService],
    }).compile();

    predictionServiceController = app.get<PredictionServiceController>(PredictionServiceController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(predictionServiceController.getHello()).toBe('Hello World!');
    });
  });
});
