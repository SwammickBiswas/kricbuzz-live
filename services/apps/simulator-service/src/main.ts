import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import {
  Controller,
  Post,
  Body,
  Headers,
  Module,
  Logger,
  ForbiddenException,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ServiceUnavailableException,
  HttpException,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule, DatabaseService } from '@app/database';
import Redis from 'ioredis';
import {
  fixture,
  config,
  nextStatus,
} from '../../../libs/contracts/src/simulation';
const key = process.env.MATCH_INTERNAL_KEY;
const base =
  (process.env.MATCH_SERVICE_URL || 'http://127.0.0.1:4002').replace(
    /\/$/,
    '',
  ) + '/internal/matches/';
type Job = { matchId: string; revision: number; lastSeq: number };
const release =
  "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end return 0";
@Controller()
export class Scheduler implements OnApplicationBootstrap, OnModuleDestroy {
  constructor(private db: DatabaseService) {}
  private redis = new Redis(process.env.REDIS_URL!, {
    maxRetriesPerRequest: 1,
  });
  private timer?: NodeJS.Timeout;
  private running = new Map<string, Promise<void>>();
  private stopped = false;
  private poll?: Promise<void>;
  private async forward(path: string, body: unknown) {
    const r = await fetch(base + path, {
      method: 'POST',
      headers: { 'x-match-key': key!, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(26000),
      redirect: 'error',
    }).catch(() => {
      throw new ServiceUnavailableException('Match service unreachable');
    });
    if (!r.ok) throw new HttpException((await r.json()) as object, r.status);
    return r.json() as Promise<unknown>;
  }
  async dispatch(job: Job) {
    const name = 'sim:v1:' + job.matchId,
      token = randomUUID();
    if ((await this.redis.set(name, token, 'PX', 32000, 'NX')) !== 'OK') return;
    try {
      await this.forward(job.matchId + '/tick', {
        seq: job.lastSeq,
        revision: job.revision,
      });
    } finally {
      await this.redis.eval(release, 1, name, token);
    }
  }
  async scan() {
    if (this.running.size >= 8) return;
    const jobs = await this.db.$queryRaw<
      Job[]
    >`SELECT s."matchId",s.revision,m."lastSeq" FROM "Simulation" s JOIN "Match" m ON s."matchId"=m.id WHERE s.status='RUNNING' AND s."nextAt"<=clock_timestamp() ORDER BY s."nextAt",s."matchId" LIMIT 64`;
    for (const j of jobs) {
      if (this.stopped || this.running.size >= 8) break;
      if (this.running.has(j.matchId) || !/^[-\w]{1,64}$/.test(j.matchId))
        continue;
      const work = this.dispatch(j)
        .catch((e) => Logger.warn(j.matchId + ' ' + String(e)))
        .finally(() => this.running.delete(j.matchId));
      this.running.set(j.matchId, work);
    }
  }
  onApplicationBootstrap() {
    const tick = () => {
      this.poll = this.scan()
        .catch((e) => Logger.error(String(e)))
        .finally(() => {
          if (!this.stopped) this.timer = setTimeout(tick, 500);
        });
    };
    tick();
  }
  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.poll;
    await Promise.allSettled(this.running.values());
    this.redis.disconnect();
  }
  @Post('internal/simulations')
  async control(
    @Headers('x-match-key') secret: string,
    @Body()
    body: {
      action: string;
      id?: string;
      uid?: string;
      data?: Record<string, unknown>;
    },
  ) {
    if (!key || secret !== key || !body.uid) throw new ForbiddenException();
    const admin = await this.db.user.findFirst({
      where: {
        id: body.uid,
        role: 'ADMIN',
        disabled: false,
        clerkBlocked: false,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!admin) throw new ForbiddenException();
    const { action, id, data = {} } = body;
    if (action === 'ops-summary') {
      const days = await this.db.$queryRaw`
        WITH dates AS (SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date - i AS day FROM generate_series(0,13) i),
        picks AS (SELECT ("createdAt"+interval '330 minutes')::date AS day,count(*)::int AS n
          FROM "Prediction" WHERE "createdAt">=(now() AT TIME ZONE 'UTC')-interval '15 days' GROUP BY 1),
        chats AS (SELECT ("createdAt"+interval '330 minutes')::date AS day,count(*)::int AS n
          FROM "ChatMessage" WHERE "createdAt">=(now() AT TIME ZONE 'UTC')-interval '15 days' GROUP BY 1)
        SELECT to_char(d.day,'DD Mon') AS day,coalesce(p.n,0) AS picks,coalesce(c.n,0) AS messages
        FROM dates d LEFT JOIN picks p ON d.day=p.day LEFT JOIN chats c ON d.day=c.day ORDER BY d.day`;
      return {
        days,
        users: await this.db.user.count({ where: { deletedAt: null } }),
      };
    }
    if (action === 'ops-activity') {
      return this.db
        .$queryRaw`SELECT event,subject,at FROM "AdminActivity" ORDER BY id DESC LIMIT 80`;
    }
    if (action === 'ops-users') {
      const q = String(data?.q ?? '')
        .trim()
        .slice(0, 80);
      const skip = Number(data?.skip ?? 0);
      if (!Number.isSafeInteger(skip) || skip < 0 || skip > 1000000)
        throw new BadRequestException();
      const like = '%' + q + '%';
      return this.db.$queryRaw`
        SELECT u.id,u.name,u.role,u.disabled,u."clerkBlocked",f.nickname
        FROM users u LEFT JOIN "FanProfile" f ON u.id=f."userId"
        WHERE u."deletedAt" IS NULL AND (u.name ILIKE ${like} OR u.id ILIKE ${like} OR f.nickname ILIKE ${like})
        ORDER BY u."createdAt" DESC,u.id LIMIT 21 OFFSET ${skip}`;
    }
    if (action === 'ops-account') {
      const target = data?.target,
        disabled = data?.disabled;
      if (
        typeof target !== 'string' ||
        target === body.uid ||
        typeof disabled !== 'boolean'
      )
        throw new BadRequestException();
      const result = await this.db.user.updateMany({
        where: {
          id: target,
          role: 'FAN',
          disabled: !disabled,
          deletedAt: null,
          clerkBlocked: false,
        },
        data: { disabled },
      });
      if (!result.count)
        throw new ConflictException(
          'Account is protected or changed. Refresh and try again.',
        );
      return { disabled };
    }

    if (action === 'list')
      return this.db.simulation.findMany({
        orderBy: { matchId: 'asc' },
        include: { game: { select: { lastSeq: true, currentCycle: true } } },
      });
    if (action === 'create') {
      try {
        fixture(data);
      } catch (e) {
        throw new BadRequestException(String(e));
      }
      return this.forward('schedule/create', data);
    }
    if (!id || !/^[-\w]{1,64}$/.test(id)) throw new BadRequestException();
    const sim = await this.db.simulation.findUnique({ where: { matchId: id } });
    if (!sim) throw new NotFoundException();
    if (action === 'status') return sim;
    let patch;
    if (action === 'config') {
      try {
        patch = config(data);
      } catch (e) {
        throw new BadRequestException(String(e));
      }
      if (!Object.keys(patch).length)
        throw new BadRequestException('Provide timing settings or repeat');
    } else {
      try {
        patch = { status: nextStatus(sim.status, action) };
      } catch {
        throw new ConflictException('Invalid transition from ' + sim.status);
      }
    }
    const saved = await this.db.simulation.updateMany({
      where: { matchId: id, revision: sim.revision },
      data: { ...patch, revision: { increment: 1 } },
    });
    if (!saved.count)
      throw new ConflictException('Simulation advanced. Refresh and retry.');
    return this.db.simulation.findUnique({ where: { matchId: id } });
  }
}
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), DatabaseModule],
  controllers: [Scheduler],
})
class SimulationApp {}
async function start() {
  if (!key || key.length < 32 || !process.env.REDIS_URL)
    throw Error('Check internal key and Redis');
  const app = await NestFactory.create(SimulationApp);
  app.enableShutdownHooks();
  await app.listen(Number(process.env.SIMULATOR_PORT || 4003), '127.0.0.1');
  Logger.log('Simulator scheduler running');
}
void start();
