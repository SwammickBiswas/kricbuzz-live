import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import {
  Module,
  Controller,
  Post,
  Body,
  Headers,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { DatabaseModule, DatabaseService } from '@app/database';
import { KafkaModule, KafkaService } from '@app/kafka';
import { ConfigModule } from '@nestjs/config';
import Redis from 'ioredis';
import { choices, valid, windowSql, submitSql, settleSql } from './rules';
import type { PickBody } from './rules';
const key = process.env.MATCH_INTERNAL_KEY;
type Change = { matchId: string; cycle: number };
@Controller()
class Predictions implements OnApplicationBootstrap, OnModuleDestroy {
  constructor(
    private db: DatabaseService,
    private kafka: KafkaService,
  ) {}
  private redis = new Redis(process.env.REDIS_URL!, {
    maxRetriesPerRequest: 1,
  });
  private timer?: NodeJS.Timeout;
  private busy = false;
  async onApplicationBootstrap() {
    await this.kafka.subscribe(
      'prediction-over-v1',
      ['match.over.completed', 'match.innings.completed'],
      async (e) => {
        if (e.topic === 'match.over.completed') {
          try {
            const data = await this.window(e.key);
            const q = data.questions[0];
            if (q)
              await this.redis.publish(
                'match:' + e.key + ':windows',
                JSON.stringify({
                  type: 'prediction.open',
                  ...q,
                  seq: data.seq,
                }),
              );
          } catch (err) {
            Logger.warn(String(err));
          }
        }
        await this.score(e.key);
      },
    );
    await this.recover();
    this.timer = setInterval(() => void this.recover(), 30000);
  }
  async recover() {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.score(null);
    } catch (e) {
      Logger.error(e);
    } finally {
      this.busy = false;
    }
  }
  onModuleDestroy() {
    clearInterval(this.timer);
    this.redis.disconnect();
  }
  async score(id: string | null) {
    const changes = await this.db.$queryRawUnsafe<Change[]>(settleSql, id);
    const seen = new Set<string>();
    for (const c of changes) {
      const cache = 'prediction:' + c.matchId + ':' + c.cycle;
      if (seen.has(cache)) continue;
      seen.add(cache);
      await this.redis.del(cache, 'prediction:global');
      await this.redis.publish(
        'match:' + c.matchId + ':leaderboard',
        JSON.stringify({ type: 'leaderboard.updated', ...c }),
      );
    }
  }
  async board(id: string | null, cycle: number) {
    const k = id ? 'prediction:' + id + ':' + cycle : 'prediction:global';
    try {
      const cached = await this.redis.get(k);
      if (cached) return JSON.parse(cached) as unknown;
    } catch {
      Logger.warn('Leaderboard cache unavailable');
    }
    const rows = await this.db.$queryRaw<{ player: string; points: number }[]>`
SELECT 'Fan-'||left(p."userId",8) AS player,sum(points)::int AS points
FROM "Prediction" p JOIN users u ON u.id=p."userId"
WHERE points IS NOT NULL AND u."deletedAt" IS NULL AND NOT u.disabled AND NOT u."clerkBlocked"
AND (${id}::text IS NULL OR (p."matchId"=${id} AND cycle=${cycle}::int))
GROUP BY p."userId" ORDER BY sum(points) DESC,p."userId" LIMIT 100`;
    const result = {
      cycle: id ? cycle : null,
      leaders: rows.map((r, i) => ({ ...r, rank: i + 1 })),
    };
    await this.redis
      .set(k, JSON.stringify(result), 'EX', 5)
      .catch(() => undefined);
    return result;
  }
  private async window(id: string) {
    const [r] = await this.db.$queryRawUnsafe<
      {
        cycle: number;
        seq: number;
        innings: number | null;
        over: number | null;
        serverNow: number;
        closesAt: number | null;
      }[]
    >(windowSql, id);
    if (!r) throw new NotFoundException();
    return {
      matchId: id,
      cycle: r.cycle,
      seq: r.seq,
      serverNow: r.serverNow,
      questions:
        r.closesAt && r.innings && r.over
          ? [
              {
                matchId: id,
                cycle: r.cycle,
                innings: r.innings,
                over: r.over,
                choices,
                closesAt: r.closesAt,
              },
            ]
          : [],
    };
  }
  @Post('internal/predictions')
  async run(
    @Headers('x-match-key') secret: string,
    @Body()
    input: { action: string; id?: string; userId?: string; pick?: PickBody },
  ) {
    if (!key || secret !== key) throw new ForbiddenException();
    const { action, id, userId, pick } = input;
    if (action === 'global') return this.board(null, 0);
    if (action === 'questions' || action === 'board') {
      if (!id || !/^[-\w]{1,64}$/.test(id)) throw new BadRequestException();
      if (action === 'questions') return this.window(id);
      const match = await this.db.match.findUnique({
        where: { id },
        select: { currentCycle: true },
      });
      if (!match) throw new NotFoundException();
      const cycle = match.currentCycle;
      return this.board(id, cycle);
    }
    if (!userId) throw new ForbiddenException();
    if (action === 'submit') {
      if (!pick || !valid(pick)) throw new BadRequestException();
      const [row] = await this.db.$queryRawUnsafe<{ code: string }[]>(
        submitSql,
        pick.matchId,
        pick.cycle,
        pick.innings,
        pick.over,
        userId,
        choices[pick.bucket],
      );
      if (!row) throw new Error('Missing submission status');
      if (row.code === 'ACCEPTED') return row;
      const reason = {
        code: row.code,
        message: row.code,
        matchId: pick.matchId,
        cycle: pick.cycle,
        innings: pick.innings,
        over: pick.over,
      };
      Logger.warn(JSON.stringify(reason), 'PredictionSubmit');
      if (row.code.startsWith('ACCOUNT_')) throw new ForbiddenException(reason);
      if (row.code === 'OVER_NOT_FOUND') throw new NotFoundException(reason);
      throw new ConflictException(reason);
    }
    if (action === 'history')
      return this.db.prediction.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
    if (action === 'stats') {
      const [stats] = await this.db.$queryRaw<
        unknown[]
      >`SELECT count(*)::int total,count(points)::int settled,count(*) FILTER(WHERE points>0)::int correct,coalesce(sum(points),0)::int points FROM "Prediction" WHERE "userId"=${userId}`;
      return stats;
    }
    throw new BadRequestException();
  }
}
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    KafkaModule,
  ],
  controllers: [Predictions],
})
class PredictionApp {}
async function start() {
  if (!key || key.length < 32 || !process.env.REDIS_URL)
    throw Error('Check MATCH_INTERNAL_KEY and REDIS_URL');
  const app = await NestFactory.create(PredictionApp);
  app.enableShutdownHooks();
  await app.listen(4005, '127.0.0.1');
  Logger.log('Predictions listening on 4005');
}
void start();
