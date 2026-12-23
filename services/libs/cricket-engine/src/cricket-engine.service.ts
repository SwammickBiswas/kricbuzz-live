import { Injectable } from '@nestjs/common';
import { start, deliver, chase, restart, score, stats } from './engine';
@Injectable()
export class CricketEngineService {
  readonly start = start;
  readonly deliver = deliver;
  readonly chase = chase;
  readonly restart = restart;
  readonly score = score;
  readonly stats = stats;
}
