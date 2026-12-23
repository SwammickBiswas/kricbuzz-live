import { Controller, Get } from '@nestjs/common';
import { MatchServiceService } from './match-service.service';

@Controller()
export class MatchServiceController {
  constructor(private readonly matchServiceService: MatchServiceService) {}

  @Get()
  getHello(): string {
    return this.matchServiceService.getHello();
  }
}
