import { Injectable } from '@nestjs/common';

@Injectable()
export class PredictionServiceService {
  getHello(): string {
    return 'Hello World!';
  }
}
