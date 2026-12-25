import {
  Injectable,
  Module,
  OnApplicationBootstrap,
  BeforeApplicationShutdown,
  Logger,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'stream';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { VIEWERS_LUA, viewerKey } from '@app/redis/viewers';
import { WebSocket, WebSocketServer } from 'ws';

type Ball = { type: 'ball'; matchId: string; seq: number };
type Peer = {
  ws: WebSocket;
  seq: number;
  alive: boolean;
  ready: boolean;
  queue: Map<number, string>;
};
type Room = {
  id: string;
  peers: Set<Peer>;
  waiting: Set<Peer>;
  timer?: NodeJS.Timeout;
  last: number;
  windowSeq?: number;
  lock?: NodeJS.Timeout;
};
function valid(b: Ball, id: string) {
  return (
    b?.type === 'ball' &&
    b.matchId === id &&
    Number.isSafeInteger(b.seq) &&
    b.seq > 0
  );
}
@Injectable()
export class LiveFeed
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private readonly log = new Logger('LiveFeed');
  private readonly rooms = new Map<string, Room>();
  private readonly hub = new WebSocketServer({
    noServer: true,
    maxPayload: 1024,
    perMessageDeflate: false,
  });
  private server!: Server;
  private counts!: Redis;
  private presence?: NodeJS.Timeout;
  private lastCounts = new Map<string, number>();
  private readonly instanceId = randomUUID();
  private broadcast(room: Room, raw: string) {
    for (const p of room.peers)
      if (p.ws.readyState === WebSocket.OPEN) {
        if (p.ws.bufferedAmount > 2097152) p.ws.terminate();
        else p.ws.send(raw);
      }
  }
  private sub!: Redis;
  private tick?: NodeJS.Timeout;
  private heartbeat?: NodeJS.Timeout;
  private readonly base: string;
  private readonly key: string;
  constructor(
    private host: HttpAdapterHost,
    private config: ConfigService,
  ) {
    this.base = (
      config.get<string>('MATCH_SERVICE_URL') || 'http://127.0.0.1:4002'
    ).replace(/\/$/, '');
    this.key = config.getOrThrow<string>('MATCH_INTERNAL_KEY');
    if (this.key.length < 32) throw Error('Check MATCH_INTERNAL_KEY');
  }
  async onApplicationBootstrap() {
    this.sub = new Redis(this.config.getOrThrow<string>('REDIS_URL'), {
      lazyConnect: true,
      autoResubscribe: true,
    });
    this.sub.on('error', (err) => this.log.warn(err.message));
    this.sub.on('pmessage', (_, channel, raw) => {
      const room = this.rooms.get(channel.split(':')[1]);
      if (!room) return;
      try {
        if (channel.endsWith(':ai')) {
          const f = JSON.parse(raw) as {
            type: string;
            matchId: string;
            seq: number;
            text: string;
          };
          if (
            f.matchId === room.id &&
            Number.isSafeInteger(f.seq) &&
            typeof f.text === 'string' &&
            f.text.length <= 1000 &&
            ['ai.commentary', 'ai.summary'].includes(f.type)
          )
            this.broadcast(room, raw);
          return;
        }
        if (channel.endsWith(':chat')) {
          const frame = JSON.parse(raw) as { type: string; matchId: string };
          if (
            frame.matchId === room.id &&
            ['chat.message', 'chat.deleted'].includes(frame.type)
          )
            this.broadcast(room, raw);
          return;
        }
        if (channel.endsWith(':windows')) {
          const w = JSON.parse(raw) as {
            seq: number;
            matchId: string;
            cycle: number;
            innings: number;
            over: number;
            closesAt: number;
            type: string;
          };
          const ms = w.closesAt - Date.now();
          if (
            w.type !== 'prediction.open' ||
            w.matchId !== room.id ||
            !Number.isSafeInteger(w.seq) ||
            !Number.isFinite(ms) ||
            ms <= 0 ||
            ms > 20000 ||
            w.seq <= (room.windowSeq ?? -1)
          )
            return;
          room.windowSeq = w.seq;
          clearTimeout(room.lock);
          const emit = (type: string) => {
            if (this.rooms.get(room.id) !== room) return;
            const frame = JSON.stringify({ ...w, type, serverNow: Date.now() });
            for (const p of room.peers)
              if (
                p.seq <= w.seq &&
                p.ws.readyState === WebSocket.OPEN &&
                p.ws.bufferedAmount < 2097152
              )
                p.ws.send(frame);
          };
          emit('prediction.open');
          room.lock = setTimeout(() => emit('prediction.locked'), ms);
          return;
        }
        if (channel.endsWith(':leaderboard')) {
          const change = JSON.parse(raw) as { cycle: number };
          for (const p of room.peers)
            if (
              p.ws.readyState === WebSocket.OPEN &&
              p.ws.bufferedAmount < 2097152
            ) {
              p.ws.send(
                JSON.stringify({
                  type: 'prediction.settled',
                  matchId: room.id,
                  cycle: change.cycle,
                }),
              );
              p.ws.send(
                JSON.stringify({
                  type: 'leaderboard.updated',
                  matchId: room.id,
                }),
              );
            }
          return;
        }
        const b = JSON.parse(raw) as Ball;
        if (!valid(b, room.id)) return;
        room.last = Date.now();
        for (const p of room.peers) {
          if (b.seq <= p.seq) continue;
          if (p.ready && b.seq === p.seq + 1) this.send(p, b.seq, raw);
          else {
            p.queue.set(b.seq, raw);
            if (p.queue.size > 256) {
              p.ws.terminate();
              continue;
            }
            if (p.ready) this.schedule(room, p);
          }
        }
      } catch {
        this.log.warn('Invalid Redis delivery');
      }
    });
    await this.sub.connect();
    await this.sub.psubscribe(
      'match:*:balls',
      'match:*:leaderboard',
      'match:*:windows',
      'match:*:chat',
      'match:*:ai',
    );
    this.counts = new Redis(this.config.getOrThrow<string>('REDIS_URL'), {
      maxRetriesPerRequest: 1,
    });
    this.counts.on('error', (e) => this.log.warn(e.message));
    this.presence = setInterval(() => {
      for (const [id, room] of this.rooms) {
        const local = Array.from(room.peers).filter(
          (p) => p.ready && p.ws.readyState === WebSocket.OPEN,
        ).length;
        void this.counts
          .eval(VIEWERS_LUA, 1, viewerKey(id), this.instanceId, local)
          .then((value) => {
            if (this.rooms.get(id) !== room) return;
            const viewers = Number(value);
            if (this.lastCounts.get(id) !== viewers) {
              this.lastCounts.set(id, viewers);
              this.broadcast(
                room,
                JSON.stringify({ type: 'chat.viewers', matchId: id, viewers }),
              );
            }
          })
          .catch(() => undefined);
      }
    }, 2000);
    this.server = this.host.httpAdapter.getHttpServer() as Server;
    this.server.on('upgrade', this.upgrade);
    this.tick = setInterval(() => {
      for (const room of this.rooms.values())
        if (Date.now() - room.last > 5000) {
          room.last = Date.now();
          for (const p of room.peers) if (p.ready) this.schedule(room, p);
        }
    }, 1000);
    this.heartbeat = setInterval(() => {
      for (const room of this.rooms.values())
        for (const p of room.peers) {
          if (!p.alive) p.ws.terminate();
          else if (p.ws.readyState === WebSocket.OPEN) {
            p.alive = false;
            p.ws.ping();
          }
        }
    }, 25000);
    this.log.log('Subscribed to match:*:balls');
  }
  private upgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    socket.on('error', () => socket.destroy());
    const reject = () =>
      socket.end(
        'HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n',
      );
    if (req.url?.split('?')[0] !== '/ws') return reject();
    const q = new URL(req.url, 'http://localhost').searchParams;
    const id = q.get('matchId') || '',
      cursor = q.get('since') ?? '0';
    if (
      !/^[\w-]{1,64}$/.test(id) ||
      q.getAll('matchId').length !== 1 ||
      q.getAll('since').length > 1 ||
      !/^\d+$/.test(cursor) ||
      Number(cursor) > 2147483647
    )
      return reject();
    this.hub.handleUpgrade(req, socket, head, (ws) =>
      this.join(id, Number(cursor), ws),
    );
  };
  private join(id: string, seq: number, ws: WebSocket) {
    const room: Room = this.rooms.get(id) ?? {
      id,
      peers: new Set(),
      waiting: new Set(),
      last: Date.now(),
    };
    this.rooms.set(id, room);
    const p: Peer = { ws, seq, ready: false, alive: true, queue: new Map() };
    room.peers.add(p);
    this.lastCounts.delete(id);
    ws.on('pong', () => {
      p.alive = true;
    });
    ws.on('message', () => ws.close(1008, 'Read-only feed'));
    ws.on('error', () => ws.terminate());
    ws.once('close', () => {
      room.peers.delete(p);
      room.waiting.delete(p);
      p.queue.clear();
      if (!room.peers.size) {
        clearTimeout(room.timer);
        clearTimeout(room.lock);
        this.rooms.delete(id);
        this.lastCounts.delete(id);
        void this.counts
          .eval(VIEWERS_LUA, 1, viewerKey(id), this.instanceId, 0)
          .catch(() => undefined);
      }
    });
    this.schedule(room, p);
  }
  private schedule(room: Room, p: Peer) {
    p.ready = false;
    room.waiting.add(p);
    if (room.timer) return;
    room.timer = setTimeout(() => {
      room.timer = undefined;
      const batch = Array.from(room.waiting);
      room.waiting.clear();
      if (batch.length) void this.replay(room, batch);
    }, 20);
  }
  private send(p: Peer, n: number, data: string) {
    if (p.ws.readyState !== WebSocket.OPEN) return;
    if (p.ws.bufferedAmount > 2 * 1024 * 1024) {
      p.ws.terminate();
      return;
    }
    p.ws.send(data);
    p.seq = n;
    if (
      data.includes('"inningsComplete":true') ||
      data.includes('"matchComplete":true')
    ) {
      const event = JSON.parse(data) as Ball & {
        inningsComplete: boolean;
        matchComplete: boolean;
        cycle: number;
        innings: number;
      };
      if (event.inningsComplete || event.matchComplete)
        p.ws.send(
          JSON.stringify({
            type: event.matchComplete ? 'match.completed' : 'innings.break',
            matchId: event.matchId,
            cycle: event.cycle,
            innings: event.innings,
            asOf: n,
          }),
        );
    }
  }
  private async replay(room: Room, batch: Peer[]) {
    try {
      const since = batch.reduce((n, p) => Math.min(n, p.seq), Infinity);
      const res = await fetch(
        this.base + '/internal/matches/' + room.id + '/balls?since=' + since,
        {
          headers: { 'x-match-key': this.key },
          signal: AbortSignal.timeout(15000),
          redirect: 'error',
        },
      );
      if (res.status === 404) {
        for (const p of batch) p.ws.close(1008, 'Unknown match');
        return;
      }
      if (!res.ok) throw Error('Replay HTTP ' + res.status);
      const { balls } = (await res.json()) as { balls: Ball[] };
      let next = since + 1;
      for (const b of balls) {
        if (!valid(b, room.id) || b.seq !== next++)
          throw Error('Non-contiguous replay');
        const raw = JSON.stringify(b);
        for (const p of batch) if (b.seq > p.seq) this.send(p, b.seq, raw);
        if (next % 64 === 0)
          await new Promise<void>((done) => setImmediate(done));
      }
      for (const p of batch) {
        if (p.ws.readyState !== WebSocket.OPEN) continue;
        for (const [n, data] of [...p.queue].sort(([a], [b]) => a - b)) {
          if (n <= p.seq) continue;
          if (n !== p.seq + 1) {
            p.ws.close(1013, 'Sequence gap; reconnect');
            break;
          }
          this.send(p, n, data);
        }
        p.queue.clear();
        p.ready = true;
      }
    } catch (err) {
      this.log.warn(err instanceof Error ? err.message : 'Replay failed');
      for (const p of batch) p.ws.close(1013, 'Replay unavailable; reconnect');
    }
  }
  async beforeApplicationShutdown() {
    clearInterval(this.tick);
    clearInterval(this.heartbeat);
    this.server?.off('upgrade', this.upgrade);
    clearInterval(this.presence);
    const removals: Promise<unknown>[] = [];
    for (const room of this.rooms.values()) {
      clearTimeout(room.timer);
      clearTimeout(room.lock);
      if (this.counts)
        removals.push(
          this.counts
            .eval(VIEWERS_LUA, 1, viewerKey(room.id), this.instanceId, 0)
            .catch(() => undefined),
        );
      for (const p of room.peers) p.ws.terminate();
    }
    this.hub.close();
    await Promise.all(removals);
    this.counts?.disconnect();
    this.sub?.disconnect();
  }
}
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  providers: [LiveFeed],
})
export class LiveFeedModule {}
