import {
  Injectable,
  ConflictException,
  Module,
  OnApplicationBootstrap,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseService, DatabaseModule } from '@app/database';
import { KafkaModule, KafkaService, relayBatch } from '@app/kafka';
import {
  CricketEngineModule,
  ScoreCache,
  start,
  chase,
  restart,
  deliver,
} from '@app/cricket-engine';
import type { MatchState, Delivery, Transition } from '@app/cricket-engine';

function team(name: string) {
  const players = Array.from({ length: 11 }, (_, i) => name + '-' + (i + 1));
  return { name, players, bowlers: players.slice(6) };
}
function snapshot(raw: unknown, seq: number, matchId: string) {
  const s = raw as MatchState;
  if (!s || s.matchId !== matchId || s.seq !== seq)
    throw Error(
      'Missing or inconsistent match snapshot. Do not reset existing match data.',
    );
  return s;
}
function draw(s: MatchState): Delivery {
  const n = Math.random();
  if (n < 0.04) return { wides: 1 };
  if (n < 0.06) return { noBalls: 1 };
  if (n < 0.11 && !s.innings.freeHit) return { dismissal: 'BOWLED' };
  if (n < 0.36) return {};
  if (n < 0.68) return { batRuns: 1 };
  if (n < 0.81)
    return {
      batRuns: Math.min(2, (s.innings.target ?? Infinity) - s.innings.runs),
    };
  return { batRuns: n < 0.94 ? 4 : 6 };
}
import { fixture } from '../../../libs/contracts/src/simulation';
@Injectable()
export class MatchWriter {
  constructor(private readonly db: DatabaseService) {}
  async seed(f: ReturnType<typeof fixture>) {
    const { id: matchId, teamA, teamB, overs: limit, startAt, settings } = f;
    const initial = start(matchId, team(teamA), team(teamB), limit);
    return this.db.$transaction(
      async (tx) => {
        await tx.player.createMany({
          data: initial.teams.flatMap((t) =>
            t.players.map((id, i) => ({
              id,
              team: t.name,
              name: t.name + ' Player ' + (i + 1),
            })),
          ),
          skipDuplicates: true,
        });
        const row = await tx.match.create({
          data: { id: matchId, snapshot: { ...initial } },
        });
        await tx.simulation.create({
          data: {
            matchId,
            ...settings,
            ...(startAt
              ? { status: 'RUNNING', nextAt: new Date(startAt) }
              : {}),
          },
        });
        const s = snapshot(row.snapshot, row.lastSeq, matchId);
        if (!row.lastSeq) {
          await tx.matchCycle.createMany({
            data: [
              {
                matchId,
                cycle: 1,
                teamA,
                teamB,
                oversLimit: s.oversLimit,
              },
            ],
            skipDuplicates: true,
          });
          await tx.innings.createMany({
            data: [{ matchId, cycle: 1, number: 1, battingTeam: teamA }],
            skipDuplicates: true,
          });
          await tx.over.createMany({
            data: [{ matchId, cycle: 1, innings: 1, number: 1 }],
            skipDuplicates: true,
          });
        }
        return s;
      },
      { timeout: 15000 },
    );
  }
  async step(matchId: string, expected: number, revision: number | null) {
    return this.db.$transaction(
      async (tx) => {
        const [sim] = await tx.$queryRaw<
          Array<{
            status: string;
            revision: number;
            due: boolean;
            ballMs: number;
            windowMs: number;
            inningsMs: number;
            breakMs: number;
            repeat: boolean;
          }>
        >`SELECT *, "nextAt"<=clock_timestamp() AS due FROM "Simulation" WHERE "matchId"=${matchId} FOR UPDATE`;
        if (!sim) return null;
        if (revision === null) {
          if (sim.status !== 'PAUSED' || !sim.due)
            throw new ConflictException(
              'Manual step requires PAUSED and the current delay to have elapsed',
            );
        } else if (
          sim.status !== 'RUNNING' ||
          !sim.due ||
          sim.revision !== revision
        )
          return null;
        const [row] = await tx.$queryRaw<
          Array<{ lastSeq: number; snapshot: unknown }>
        >`SELECT "lastSeq","snapshot" FROM "Match" WHERE "id"=${matchId} FOR UPDATE`;
        if (!row) throw Error('Seed match first');
        if (expected !== row.lastSeq) return null;
        const prev = snapshot(row.snapshot, expected, matchId);
        const before =
          prev.phase === 'BREAK'
            ? chase(prev)
            : prev.phase === 'FINISHED'
              ? restart(prev)
              : prev;
        const transition = deliver(before, draw(before));
        const { ball, state, event } = transition;
        const { cycle, innings, over } = ball;
        const game = { matchId, cycle };
        const key = { ...game, innings, number: over };
        const now = new Date();
        const i = state.innings;
        if (prev.phase === 'FINISHED')
          await tx.matchCycle.create({
            data: {
              ...game,
              teamA: state.teams[0].name,
              teamB: state.teams[1].name,
              oversLimit: state.oversLimit,
            },
          });
        if (prev.phase !== 'LIVE') {
          await tx.innings.create({
            data: {
              ...game,
              number: innings,
              battingTeam: i.battingTeam,
              target: i.target,
            },
          });
          await tx.over.create({ data: key });
        }
        const ending = event.overComplete || event.inningsComplete;
        await tx.over.update({
          where: { matchId_cycle_innings_number: key },
          data: {
            state: event.overComplete
              ? 'COMPLETE'
              : ending
                ? 'ABANDONED'
                : 'LOCKED',
            lockedAt: event.opening ? now : undefined,
            endedAt: ending ? now : null,
            runs: event.overRuns,
            legalBalls: i.legalBalls - (over - 1) * 6,
          },
        });
        await tx.ball.create({ data: ball });
        await tx.innings.update({
          where: { matchId_cycle_number: { ...game, number: innings } },
          data: {
            runs: i.runs,
            wickets: i.wickets,
            legalBalls: i.legalBalls,
            endedAt: event.inningsComplete ? now : null,
          },
        });

        if (event.inningsComplete || prev.phase !== 'LIVE')
          await tx.matchCycle.update({
            where: { matchId_cycle: game },
            data: {
              phase: state.phase,
              result: state.result,
              endedAt: event.matchComplete ? now : null,
            },
          });
        await tx.match.update({
          where: { id: matchId },
          data: {
            lastSeq: state.seq,
            currentCycle: cycle,
            snapshot: { ...state },
          },
        });
        const extras: string[] = [];
        if (event.overComplete) extras.push('match.over.completed');
        if (event.inningsComplete) extras.push('match.innings.completed');
        if (event.matchComplete) extras.push('match.completed');
        if (event.isWicket) extras.push('notification.wicket');
        await tx.outboxEvent.createMany({
          data: [
            {
              topic: 'match.ball.created',
              key: matchId,
              payload: { ...transition, state: { ...state } },
            },
            ...extras.map((topic) => ({ topic, key: matchId, payload: event })),
          ],
        });
        const delay = event.matchComplete
          ? sim.breakMs
          : event.inningsComplete
            ? sim.inningsMs
            : event.overComplete
              ? sim.windowMs
              : sim.ballMs;
        const [time] = await tx.$queryRaw<
          { now: Date }[]
        >`SELECT clock_timestamp() AS now`;
        const nextAt = new Date(time.now.getTime() + delay);
        if (event.overComplete && !event.inningsComplete)
          await tx.over.create({
            data: { ...key, number: over + 1, predictionClosesAt: nextAt },
          });
        await tx.simulation.update({
          where: { matchId },
          data: {
            revision: { increment: 1 },
            nextAt,
            ...(event.matchComplete && !sim.repeat
              ? { status: 'FINISHED' }
              : {}),
          },
        });
        return transition;
      },
      { maxWait: 8000, timeout: 15000 },
    );
  }
}

@Injectable()
export class MatchEvents implements OnApplicationBootstrap, OnModuleDestroy {
  private log = new Logger('MatchEvents');
  private timers = new Set<NodeJS.Timeout>();
  private stopped = false;
  private active = new Set<Promise<void>>();
  constructor(
    private db: DatabaseService,

    private kafka: KafkaService,
    private cache: ScoreCache,
  ) {}
  private loop(ms: number, work: () => Promise<void>) {
    const run = () => {
      if (this.stopped) return;
      const at = Date.now();
      const task = work()
        .catch((e: unknown) => {
          this.log.error(e instanceof Error ? e.message : 'Loop failed');
        })
        .finally(() => {
          this.active.delete(task);
          if (!this.stopped) {
            const timer = setTimeout(
              () => {
                this.timers.delete(timer);
                run();
              },
              Math.max(50, ms - (Date.now() - at)),
            );
            this.timers.add(timer);
          }
        });
      this.active.add(task);
    };
    run();
  }
  async onApplicationBootstrap() {
    await this.kafka.subscribe(
      'demo-score-cache-v1',
      ['match.ball.created'],
      async (e) => {
        const matchId = e.key;
        const t = e.payload as unknown as Transition;
        if (t.state?.matchId !== matchId)
          throw Error('Unexpected match payload');
        if ((await this.cache.publishCommitted(t)) === 'gap') {
          const row = await this.db.match.findUniqueOrThrow({
            where: { id: matchId },
          });
          await this.cache.restoreCommitted(
            snapshot(row.snapshot, row.lastSeq, matchId),
          );
          this.log.warn(
            'Redis restored from PostgreSQL. Replay missed deliveries from SQL.',
          );
        }
      },
    );
    this.loop(500, async () => {
      await relayBatch(
        this.kafka,
        () =>
          this.db.outboxEvent.findMany({
            where: {
              publishedAt: null,
              topic: {
                in: [
                  'match.ball.created',
                  'match.over.completed',
                  'match.innings.completed',
                  'match.completed',
                  'notification.wicket',
                ],
              },
            },
            orderBy: { position: 'asc' },
            take: 25,
          }),
        (id) =>
          this.db.outboxEvent.update({
            where: { id },
            data: { publishedAt: new Date() },
          }),
      );
    });
  }
  async onModuleDestroy() {
    this.stopped = true;
    this.timers.forEach((t) => clearTimeout(t));
    await Promise.allSettled(this.active);
  }
}
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    KafkaModule,
    CricketEngineModule,
  ],
  providers: [MatchWriter, MatchEvents],
  exports: [MatchWriter],
})
export class LiveMatchModule {}
