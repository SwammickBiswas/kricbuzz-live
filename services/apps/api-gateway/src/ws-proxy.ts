import {
  Injectable,
  Module,
  OnApplicationBootstrap,
  BeforeApplicationShutdown,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { request } from 'node:http';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { realtimePorts, roundRobin } from './realtime-ports';

@Injectable()
export class WsProxy
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private sockets = new Set<Duplex>();
  private server!: Server;
  private readonly selectPort = roundRobin(realtimePorts(process.env.REALTIME_SERVICE_PORTS, process.env.REALTIME_SERVICE_PORT || '4004'));
  constructor(private readonly host: HttpAdapterHost) {}
  onApplicationBootstrap() {
    this.server = this.host.httpAdapter.getHttpServer() as Server;
    this.server.on('upgrade', this.upgrade);
  }
  beforeApplicationShutdown() {
    this.server.off('upgrade', this.upgrade);
    for (const socket of this.sockets) socket.destroy();
  }
  private upgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const fail = (code: string) => {
      if (!socket.destroyed)
        socket.end(
          'HTTP/1.1 ' +
            code +
            '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n',
        );
    };
    socket.on('error', () => socket.destroy());
    const path = req.url || '';
    if (path.split('?')[0] !== '/ws') return fail('404 Not Found');
    const key = req.headers['sec-websocket-key'];
    if (
      req.method !== 'GET' ||
      req.headers.upgrade?.toLowerCase() !== 'websocket' ||
      !key ||
      req.headers['sec-websocket-version'] !== '13'
    )
      return fail('400 Bad Request');
    if (
      req.headers.origin &&
      req.headers.origin !==
        new URL(process.env.CLIENT_URL || 'http://localhost:3000').origin
    )
      return fail('403 Forbidden');
    this.sockets.add(socket);
    const upstream = request({
      hostname: '127.0.0.1',
      port: this.selectPort(),
      path,
      method: 'GET',
      agent: false,
      headers: {
        connection: 'Upgrade',
        upgrade: 'websocket',
        'sec-websocket-key': key,
        'sec-websocket-version': '13',
      },
    });
    socket.once('close', () => {
      this.sockets.delete(socket);
      upstream.destroy();
    });
    upstream.setTimeout(8000, () => upstream.destroy());
    upstream.on('error', () => fail('502 Bad Gateway'));
    upstream.on('response', (res) => {
      res.resume();
      fail(
        res.statusCode === 400 ? '400 Bad Request' : '503 Service Unavailable',
      );
    });
    upstream.on('upgrade', (res, peer, extra) => {
      peer.setTimeout(0);
      if (socket.destroyed) return peer.destroy();
      peer.on('error', () => socket.destroy());
      peer.once('close', () => socket.end());
      socket.once('close', () => peer.destroy());
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: ' +
          res.headers['sec-websocket-accept'] +
          '\r\n\r\n',
      );
      if (extra.length) socket.write(extra);
      if (head.length) peer.write(head);
      peer.pipe(socket).pipe(peer);
    });
    upstream.end();
  };
}
@Module({ providers: [WsProxy] })
export class WsProxyModule {}
