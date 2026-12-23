import { Test, TestingModule } from '@nestjs/testing';
import { CricketEngineService } from './cricket-engine.service';

describe('CricketEngineService', () => {
  let service: CricketEngineService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [CricketEngineService],
    }).compile();

    service = module.get<CricketEngineService>(CricketEngineService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
