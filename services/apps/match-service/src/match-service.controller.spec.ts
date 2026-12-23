import { Test, TestingModule } from '@nestjs/testing';
import { MatchServiceController } from './match-service.controller';
import { MatchServiceService } from './match-service.service';

describe('MatchServiceController', () => {
  let matchServiceController: MatchServiceController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [MatchServiceController],
      providers: [MatchServiceService],
    }).compile();

    matchServiceController = app.get<MatchServiceController>(MatchServiceController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(matchServiceController.getHello()).toBe('Hello World!');
    });
  });
});
