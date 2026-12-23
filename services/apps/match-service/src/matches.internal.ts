import { fixture } from '../../../libs/contracts/src/simulation';
import {
  Controller,
  Body,
  Param,
  Query,
  Get,
  Post,
  HttpCode,
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { DatabaseService } from '@app/database';
import { score, stats, overs, ScoreCache } from '@app/cricket-engine';
import type { MatchState, Innings } from '@app/cricket-engine';
import { MatchWriter } from './live-match';

@Injectable()
export class InternalKeyGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const key = process.env.MATCH_INTERNAL_KEY;
    const sent = ctx
      .switchToHttp()
      .getRequest<{ headers: Record<string, string> }>().headers['x-match-key'];
    if (
      !key ||
      key.length < 32 ||
      !sent ||
      Buffer.byteLength(key) !== Buffer.byteLength(sent) ||
      !timingSafeEqual(Buffer.from(key), Buffer.from(sent))
    )
      throw new ForbiddenException();
    return true;
  }
}
function summary(s: MatchState) {
  const i = s.innings;
  return {
    id: s.matchId,
    matchId: s.matchId,
    cycleId: s.cycle,
    lastSeq: s.seq,
    teams: s.teams.map((t) => t.name),
    oversLimit: s.oversLimit,
    innings: i.number,
    battingTeam: i.battingTeam,
    status: s.phase,
    score: score(s),
    strikerId: s.phase === 'LIVE' ? i.batters[i.striker].id : null,
    partnerId: s.phase === 'LIVE' ? i.batters[i.partner].id : null,
    bowlerId:
      s.phase === 'LIVE'
        ? i.bowlers[Math.floor(i.legalBalls / 6) % i.bowlers.length].id
        : null,
  };
}
function checked(id: string, seq: number, value: unknown) {
  const s = value as MatchState | null;
  if (!s || s.matchId !== id || s.seq !== seq || !s.innings || !s.teams)
    throw new ServiceUnavailableException('Missing match snapshot');
  return s;
}
@Controller('internal/matches')
@UseGuards(InternalKeyGuard)
export class InternalMatchesController {
  constructor(
    private db: DatabaseService,
    private cache: ScoreCache,
    private writer: MatchWriter,
  ) {}
  private async head(id: string) {
    const row = await this.db.match.findUnique({
      where: { id },
      select: { lastSeq: true },
    });
    if (!row) throw new NotFoundException('Unknown match');
    return row.lastSeq;
  }
  private async state(id: string) {
    if (!/^[\w-]{1,64}$/.test(id)) throw new BadRequestException();
    // A cache hit is usable only at the committed PostgreSQL sequence.
    const [seq, cached] = await Promise.all([
      this.head(id),
      Promise.race([
        this.cache.read(id).catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 150)),
      ]),
    ]);
    if (
      cached?.matchId === id &&
      cached.seq === seq &&
      cached.innings &&
      cached.teams
    )
      return cached;
    const row = await this.db.match.findUnique({
      where: { id },
      select: { lastSeq: true, snapshot: true },
    });
    if (!row) throw new NotFoundException();
    return checked(id, row.lastSeq, row.snapshot);
  }
  @Get()
  async list() {
    const rows = await this.db.match.findMany({
      orderBy: { id: 'asc' },
      select: { id: true, snapshot: true, lastSeq: true },
    });
    return {
      matches: rows.map((r) =>
        r.snapshot
          ? summary(checked(r.id, r.lastSeq, r.snapshot))
          : { id: r.id, lastSeq: r.lastSeq, status: 'UNINITIALIZED' },
      ),
    };
  }
  @Get(':id')
  async detail(@Param('id') id: string) {
    return summary(await this.state(id));
  }
  @Get(':id/scorecard')
  async card(@Param('id') id: string) {
    const s = await this.state(id);
    const players = await this.db.player.findMany({
      where: { id: { in: s.teams.flatMap((t) => t.players) } },
      select: { id: true, name: true, team: true },
    });
    const names = new Map(players.map((p) => [p.id, p.name]));
    const card = (i: Innings) => {
      const { batters, bowlers } = stats(i);
      return {
        number: i.number,
        battingTeam: i.battingTeam,
        runs: i.runs,
        wickets: i.wickets,
        overs: overs(i.legalBalls),
        target: i.target,
        extras: i.extras,
        batters: batters.map((b) => ({ ...b, name: names.get(b.id) ?? b.id })),
        bowlers: bowlers.map((b) => ({ ...b, name: names.get(b.id) ?? b.id })),
      };
    };
    return {
      ...summary(s),
      scorecard: s.first ? [card(s.first), card(s.innings)] : [card(s.innings)],
    };
  }
  @Get(':id/balls')
  async balls(@Param('id') id: string, @Query('since') since: unknown = '0') {
    if (
      typeof since !== 'string' ||
      !/^\d+$/.test(since) ||
      Number(since) > 2147483647
    )
      throw new BadRequestException();
    const lastSeq = await this.head(id);
    const rows = await this.db.ball.findMany({
      where: { matchId: id, seq: { gt: Number(since), lte: lastSeq } },
      orderBy: { seq: 'asc' },
    });
    return {
      balls: rows.map((b) => {
        const extras = b.wides + b.noBalls + b.byes + b.legByes;
        return {
          ...b,
          type: 'ball',
          cycleId: b.cycle,
          batter: b.strikerId,
          bowler: b.bowlerId,
          runs: b.batRuns + extras,
          extras,
          isLegal: !b.wides && !b.noBalls,
          isWicket: b.dismissal !== null,
          score: b.scoreAfter,
        };
      }),
    };
  }
  @Post('schedule/create')
  async create(@Body() body: Record<string, unknown>) {
    let f: ReturnType<typeof fixture>;
    try {
      f = fixture(body);
    } catch {
      throw new BadRequestException('Invalid fixture');
    }
    try {
      const s = await this.writer.seed(f);
      return summary(s);
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw new ConflictException('Match ID already exists');
      throw e;
    }
  }
  @Post(':id/tick')
  @HttpCode(200)
  async tick(
    @Param('id') id: string,
    @Body() data: { seq: number; revision: number },
  ) {
    if (
      !Number.isSafeInteger(data?.seq) ||
      !Number.isSafeInteger(data?.revision)
    )
      throw new BadRequestException();
    const t = await this.writer.step(id, data.seq, data.revision);
    return { advanced: !!t, seq: t?.state.seq };
  }
  @Post(':id/simulate')
  @HttpCode(200)
  async simulate(@Param('id') id: string) {
    const seq = await this.head(id);
    const t = await this.writer.step(id, seq, null);
    if (!t)
      throw new ConflictException(
        'Another delivery committed. Refresh the match.',
      );
    return t.event;
  }
}

import { Module } from '@nestjs/common';
import { DatabaseModule } from '@app/database';
import { CricketEngineModule } from '@app/cricket-engine';
import { LiveMatchModule } from './live-match';

@Module({
  imports: [LiveMatchModule, DatabaseModule, CricketEngineModule],
  controllers: [InternalMatchesController],
  providers: [InternalKeyGuard],
})
export class MatchRoutesModule {}
