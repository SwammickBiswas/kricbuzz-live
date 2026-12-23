import { Injectable } from '@nestjs/common';

@Injectable()
export class MatchServiceService {
  getHello(): string {
    return 'Hello World!';
  }
}
