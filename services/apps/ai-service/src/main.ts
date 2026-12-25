import {
  answerLive,
  isRefresh,
  recentScope,
  resolveQuestion,
} from './conversation';
import 'dotenv/config';
import { createHash } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import {
  Module,
  Controller,
  Post,
  Body,
  Headers,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
  HttpException,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import Redis from 'ioredis';
import { DatabaseModule, DatabaseService } from '@app/database';
import { KafkaModule, KafkaService, relayBatch } from '@app/kafka';
import { generate, score, line, summaries, validQuestion } from './gemini';
import type { Ball, Game } from './gemini';
import { groundedAnswer, refusal, deliveryChoices, inningsHighlights, selectIndex } from './grounded';
const internal = process.env.MATCH_INTERNAL_KEY;
const model = process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite';
const apiKey = process.env.GEMINI_API_KEY?.trim();
const enabled = process.env.AI_ENABLED === 'true' && !!apiKey;
const commentary = 'ai.commentary.generated',
  summary = 'ai.summary.generated';
const counter =
  "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n";
type Frame = {
  type: string;
  matchId: string;
  cycle: number;
  seq: number;
  text: string;
  source: string;
};
@Controller()
class Analyst implements OnApplicationBootstrap, OnModuleDestroy {
  constructor(
    private db: DatabaseService,
    private kafka: KafkaService,
  ) {}
  private redis = new Redis(process.env.REDIS_URL!, {
    maxRetriesPerRequest: 1,
  });
  private timer?: NodeJS.Timeout;
  private busy = false;
  private since = Date.now() - 15000;
  async write(
    task: string,
    facts: unknown,
    fallback: string,
    question?: string,
  ) {
    const local = { text: fallback, source: 'local' };
    if (question !== undefined) return { text: groundedAnswer(facts, question) ?? refusal, source: 'local' };
    if (!enabled || !apiKey) return local;
    try {
      if (await this.redis.exists('ai:v1:backoff')) return local;
      const cap = Number(process.env.AI_DAILY_LIMIT || 100);
      if (
        !Number.isSafeInteger(cap) ||
        cap < 1 ||
        Number(
          await this.redis.eval(
            counter,
            1,
            'ai:v1:budget:' + new Date().toISOString().slice(0, 10),
            '90000',
          ),
        ) > cap
      )
        return local;
      const text = await generate(apiKey, model, task, facts, question);
      return { text, source: 'gemini' };
    } catch (err) {
      Logger.warn(
        err instanceof Error && err.message.startsWith('Gemini HTTP')
          ? err.message
          : 'AI unavailable, using local output',
      );
      await this.redis
        .set('ai:v1:backoff', '1', 'EX', 30)
        .catch(() => undefined);
      return local;
    }
  }
  private async choose(task: string, choices: string[], facts: unknown, fresh: boolean) {
    if (!choices.length) throw Error('No factual choices');
    if (!fresh) return { index: 0, source: 'local' };
    const selected = await this.write(task + ' Return only the 1-based option number.',
      { deliveryFacts: facts, options: choices.map((text, index) => ({ option: index+1, text })) }, '1');
    const index = selectIndex(selected.text, choices.length);
    return index === undefined ? { index: 0, source: 'local' } : { index, source: selected.source };
  }
  async onApplicationBootstrap() {
    await this.kafka.subscribe(
      'ai-broadcast-v1',
      [commentary, summary],
      async (e) => {
        const frame = e.payload as unknown as Frame;
        if (
          frame.matchId !== e.key ||
          !['ai.commentary', 'ai.summary'].includes(frame.type) ||
          Date.parse(e.createdAt) < this.since
        )
          return;
        await this.redis.publish(
          'match:' + e.key + ':ai',
          JSON.stringify(frame),
        );
      },
    );
    this.timer = setInterval(() => void this.flush(), 600);
    await this.kafka.subscribe(
      'ai-writer-v1',
      ['match.ball.created'],
      async (e) => {
        const { state: s, event: b } = e.payload as unknown as {
          state: Game;
          event: Ball;
        };
        if (
          !s ||
          s.matchId !== e.key ||
          !b ||
          b.seq !== s.seq ||
          s.cycle !== b.cycle
        )
          throw Error('Invalid delivery');
        const where = { matchId_seq: { matchId: e.key, seq: s.seq } };
        const existing = await this.db.ball.findUnique({
          where,
          select: { commentary: true },
        });
        if (!existing || existing.commentary !== null) return;
        const matchId = e.key,
          cycle = s.cycle,
          seq = s.seq;
        const recap = summaries(b, s);
        const fresh = Date.now() - Date.parse(e.createdAt) < 20000;
        const choices = deliveryChoices(b);
        const reports = inningsHighlights(b, s);
        const [ballChoice, reportChoice] = await Promise.all([
          this.choose('Select the best factual commentary for this single delivery.', choices, b,
            fresh && process.env.AI_EVERY_BALL === 'true'),
          reports.length
            ? this.choose('Select the most useful set of three factual innings highlights.',
                reports.map(items => items.join(' | ')), { innings: b.innings }, fresh)
            : Promise.resolve({ index: 0, source: 'local' }),
        ]);
        const ball = { text: choices[ballChoice.index], source: ballChoice.source };
        const highlights = reports[reportChoice.index] ?? [];
        const frames: Array<Frame & { innings?: number; inningsComplete?: boolean; highlights?: string[] }> = [
          { type: 'ai.commentary', matchId, cycle, seq, ...ball },
        ];
        if (recap)
          frames.push({ type: 'ai.summary', matchId, cycle, seq,
            text: recap, source: reportChoice.source, innings: b.innings,
            inningsComplete: b.inningsComplete, highlights });
        await this.db.$transaction(async (tx) => {
          const saved = await tx.ball.updateMany({
            where: { matchId, seq, commentary: null },
            data: { commentary: ball.text },
          });
          if (saved.count)
            await tx.outboxEvent.createMany({
              data: frames.map((f) => ({
                key: matchId,
                topic: f.type === 'ai.summary' ? summary : commentary,
                payload: { ...f },
              })),
            });
        });
      },
    );
  }
  async flush() {
    if (this.busy) return;
    this.busy = true;
    try {
      await relayBatch(
        this.kafka,
        () =>
          this.db.outboxEvent.findMany({
            where: { topic: { in: [commentary, summary] }, publishedAt: null },
            orderBy: { position: 'asc' },
            take: 40,
          }),
        (id) =>
          this.db.outboxEvent.update({
            where: { id },
            data: { publishedAt: new Date() },
          }),
      );
    } catch {
      Logger.warn('AI outbox retry pending');
    } finally {
      this.busy = false;
    }
  }
  onModuleDestroy() {
    clearInterval(this.timer);
    this.redis.disconnect();
  }
  @Post('internal/ai')
  async run(
    @Headers('x-match-key') key: string,
    @Body()
    input: { id: string; uid?: string; action: string; question?: unknown },
  ) {
    if (!internal || key !== internal) throw new ForbiddenException();
    const { id, uid, action, question } = input;
    if (typeof id !== 'string' || !/^[-\w]{1,64}$/.test(id))
      throw new BadRequestException();
    const match = await this.db.match.findUnique({
      where: { id },
      select: { snapshot: true, currentCycle: true, lastSeq: true },
    });
    if (!match?.snapshot) throw new NotFoundException();
    const s = match.snapshot as unknown as Game;
    const cycle = match.currentCycle,
      seq = match.lastSeq;
    if (action === 'feed') {
      const cache = 'ai:v1:feed:' + id + ':' + cycle + ':' + seq;
      const hit = await this.redis.get(cache).catch(() => null);
      if (hit) return JSON.parse(hit) as unknown;
      const [balls, last, inningsReports] = await Promise.all([
        this.db.ball.findMany({
          where: { matchId: id, cycle, commentary: { not: null } },
          select: { seq: true, over: true, innings: true, commentary: true },
          orderBy: { seq: 'desc' },
          take: 12,
        }),
        this.db.outboxEvent.findFirst({
          where: {
            key: id,
            topic: summary,
            payload: { path: ['cycle'], equals: cycle },
          },
          orderBy: { position: 'desc' },
          select: { payload: true },
        }),
        this.db.outboxEvent.findMany({
          where: { key: id, topic: summary, AND: [
            { payload: { path: ['cycle'], equals: cycle } },
            { payload: { path: ['inningsComplete'], equals: true } },
          ] },
          orderBy: { position: 'desc' },
          take: 2,
          select: { payload: true },
        }),
      ]);
      const result = {
        matchId: id,
        cycle,
        seq,
        score: score(s),
        balls,
        summary: last?.payload ?? null,
        inningsSummaries: inningsReports.map(row => row.payload).reverse(),
        configured: enabled,
        model: enabled ? model : null,
      };
      await this.redis
        .set(cache, JSON.stringify(result), 'EX', 2)
        .catch(() => undefined);
      return result;
    }
    if (!uid) throw new ForbiddenException();
    if (action === 'history')
      return this.db.matchQuestion.findMany({
        where: { matchId: id, userId: uid, cycle },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { question: true, answer: true, asOfSeq: true },
      });
    if (action !== 'ask' || !validQuestion(question))
      throw new BadRequestException('Use 1 to 300 characters');
    if (
      Number(await this.redis.eval(counter, 1, 'ai:v1:user:' + uid, '60')) > 5
    )
      throw new HttpException('Five questions per minute', 429);
    const q = question.trim();
    const refresh = isRefresh(q);
    const history = refresh
      ? await this.db.matchQuestion.findMany(recentScope(id, uid, cycle, seq))
      : [];
    const topic = resolveQuestion(q, history);
    const direct = answerLive(s, topic, refresh);
    const k =
      'ai:v4:grounded-answer:' +
      createHash('sha256')
        .update(JSON.stringify([id, cycle, seq, uid, topic, model, enabled]))
        .digest('hex');
    const cached = direct ? null : await this.redis.get(k);
    const result = direct
      ? { text: direct, source: 'local' }
      : cached
        ? { text: JSON.parse(cached).answer as string, source: 'gemini' }
        : await this.write(
            'Answer this cricket question using the current match snapshot. Interpret short phrasing. If unclear, ask one short clarifying question.',
            s,
            'Live score · ' +
              score(s) +
              '. Try Score, Need, RR, Balls left or Top scorer.',
            topic,
          );
    await this.db.matchQuestion.create({
      data: {
        userId: uid,
        matchId: id,
        cycle,
        asOfSeq: seq,
        question: q,
        answer: result.text,
      },
    });
    const reply = {
      cycle,
      asOfSeq: seq,
      answer: result.text,
      source: result.source,
    };
    if (!cached && result.source === 'gemini') {
      await this.redis
        .set(k, JSON.stringify(reply), 'EX', 30)
        .catch(() => undefined);
    }
    return reply;
  }
}
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    KafkaModule,
  ],
  controllers: [Analyst],
})
class AiApp {}
async function start() {
  if (!internal || internal.length < 32 || !process.env.REDIS_URL)
    throw Error('Check internal key and Redis');
  const app = await NestFactory.create(AiApp);
  app.enableShutdownHooks();
  await app.listen(4007, '127.0.0.1');
  Logger.log('AI listening on 4007 · ' + (enabled ? model : 'local mode'));
}
void start();
