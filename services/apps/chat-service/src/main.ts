import 'dotenv/config';
import { randomUUID } from 'crypto';
import { NestFactory } from '@nestjs/core';
import {
  Module,
  Controller,
  Post,
  Headers,
  Body,
  Logger,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  NotFoundException,
  HttpException,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule, DatabaseService } from '@app/database';
import { KafkaModule, KafkaService, relayBatch } from '@app/kafka';
import Redis from 'ioredis';
import { VIEWERS_LUA, viewerKey } from '@app/redis/viewers';
import * as sql from './chat';
import { moderateChat } from './moderation';
const key = process.env.MATCH_INTERNAL_KEY;
const moderationKey = process.env.GEMINI_API_KEY?.trim();
const moderationModel = process.env.CHAT_MODERATION_MODEL || process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite';
const moderationEnabled = process.env.CHAT_AI_MODERATION_ENABLED !== 'false' && !!moderationKey;
const moderationBudget = Number(process.env.CHAT_MODERATION_DAILY_LIMIT || 100);
const moderationCounter = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n";
const approved = 'chat.message.approved';
const deleted = 'chat.message.deleted';
type Item = {
  id: string;
  cycle: number;
  matchId: string;
  text: string;
  createdAt: Date;
  author: string;
};
type Input = {
  action: string;
  uid?: string;
  match?: string;
  id?: string;
  before?: string;
  data?: { text?: unknown; cycle?: number; status?: string };
};
const uuid = (id: unknown) =>
  typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id);
@Controller()
class Chat implements OnApplicationBootstrap, OnModuleDestroy {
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
    await this.kafka.subscribe('chat-fanout-v1', [approved], async (e) => {
      const p = e.payload as { id?: string };
      if (!uuid(p?.id)) throw Error('Bad chat event');
      const [message] = await this.db.$queryRawUnsafe<Item[]>(
        sql.visible,
        p.id,
        e.key,
      );
      if (message)
        await this.redis.publish(
          'match:' + e.key + ':chat',
          JSON.stringify({ type: 'chat.message', ...message }),
        );
    });
    this.timer = setInterval(() => void this.flush(), 500);
  }
  async flush() {
    if (this.busy) return;
    this.busy = true;
    try {
      const rows = await this.db.outboxEvent.findMany({
        where: { topic: { in: [approved, deleted] }, publishedAt: null },
        orderBy: { position: 'asc' },
        take: 100,
      });
      const mark = (id: string) =>
        this.db.outboxEvent.update({
          where: { id },
          data: { publishedAt: new Date() },
        });
      for (const row of rows) {
        if (row.topic === deleted) {
          const p = row.payload as { id: string; cycle: number };
          await this.redis.publish(
            'match:' + row.key + ':chat',
            JSON.stringify({
              type: 'chat.deleted',
              matchId: row.key,
              id: p.id,
              cycle: p.cycle,
            }),
          );
          await mark(row.id);
        } else await relayBatch(this.kafka, async () => [row], mark);
      }
    } catch (e) {
      Logger.error(String(e), 'ChatRelay');
    } finally {
      this.busy = false;
    }
  }
  onModuleDestroy() {
    clearInterval(this.timer);
    this.redis.disconnect();
  }
  @Post('internal/chat')
  async run(@Headers('x-match-key') secret: string, @Body() input: Input) {
    if (!key || secret !== key) throw new ForbiddenException();
    const { action, uid, match, id, before, data } = input;
    if (['pending', 'delete', 'moderate'].includes(action)) {
      if (!uid) throw new ForbiddenException();
      const admin = await this.db.user.findFirst({
        where: {
          id: uid,
          role: 'ADMIN',
          disabled: false,
          deletedAt: null,
          clerkBlocked: false,
        },
        select: { id: true },
      });
      if (!admin) throw new ForbiddenException();
      if (action === 'pending')
        return this.db.$queryRawUnsafe<Item[]>(sql.pending);
      const status = action === 'delete' ? 'REJECTED' : data?.status;
      if (!uuid(id) || (status !== 'APPROVED' && status !== 'REJECTED'))
        throw new BadRequestException();
      const [change] = await this.db.$queryRawUnsafe<unknown[]>(
        sql.moderate,
        randomUUID(),
        id,
        status,
        action === 'delete',
      );
      if (!change) throw new ConflictException('Missing or already moderated');
      return change;
    }
    if (!match || !/^[\w-]{1,64}$/.test(match)) throw new BadRequestException();
    if (action === 'send') {
      if (!uid) throw new ForbiddenException();
      const text = sql.clean(data?.text),
        cycle = data?.cycle;
      if (
        !text ||
        typeof cycle !== 'number' ||
        !Number.isInteger(cycle) ||
        cycle < 1 ||
        cycle > 2147483647
      )
        throw new BadRequestException('Provide cycle and 1–300 characters');
      const limit = await this.redis.eval(
        sql.throttle,
        2,
        ...sql.limitKeys(uid, match, cycle, text),
      );
      if (limit === 2)
        throw new ConflictException('Duplicate within 30 seconds');
      if (limit === 1)
        throw new HttpException(
          'Slow down. Five messages per 10 seconds.',
          429,
        );
      const status = await moderateChat(text, {
        enabled: moderationEnabled,
        apiKey: moderationKey,
        model: moderationModel,
        needsReview: sql.review(text),
        reserveBudget: async () => {
          if (!Number.isSafeInteger(moderationBudget) || moderationBudget < 1) return false;
          if (await this.redis.exists('chat:moderation:backoff')) return false;
          const day = new Date().toISOString().slice(0, 10);
          return Number(await this.redis.eval(moderationCounter, 1, 'chat:moderation:budget:' + day, '90000')) <= moderationBudget;
        },
        onProviderError: async () => {
          Logger.warn('Chat AI moderation unavailable; message queued for review');
          await this.redis.set('chat:moderation:backoff', '1', 'EX', 30);
        },
      });
      if (status === 'REJECTED')
        throw new HttpException('Message rejected by chat moderation.', 422);
      const [row] = await this.db.$queryRawUnsafe<unknown[]>(
        sql.insert,
        randomUUID(),
        randomUUID(),
        uid,
        match,
        cycle,
        text,
        status,
      );
      if (!row)
        throw new ConflictException('Cycle changed or account unavailable');
      return row;
    }
    const game = await this.db.match.findUnique({
      where: { id: match },
      select: { currentCycle: true },
    });
    if (!game) throw new NotFoundException();
    const cycle = game.currentCycle;
    if (action === 'viewers')
      return {
        matchId: match,
        viewers: Number(await this.redis.eval(VIEWERS_LUA, 1, viewerKey(match), '', 0)),
      };
    if (action !== 'history' || (before !== undefined && !uuid(before)))
      throw new BadRequestException();
    const rows = await this.db.$queryRawUnsafe<Item[]>(
      sql.history,
      match,
      cycle,
      before ?? null,
    );
    return {
      matchId: match,
      cycle,
      next: rows.length > 30 ? rows[29].id : null,
      messages: rows.slice(0, 30).reverse(),
    };
  }
}
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    KafkaModule,
  ],
  controllers: [Chat],
})
class ChatApp {}
async function start() {
  if (!key || key.length < 32 || !process.env.REDIS_URL)
    throw Error('Check MATCH_INTERNAL_KEY and REDIS_URL');
  const app = await NestFactory.create(ChatApp);
  app.enableShutdownHooks();
  await app.listen(4006, '127.0.0.1');
  Logger.log('Chat listening on 4006');
}
void start();
