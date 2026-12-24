import {
  Body,
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Req,
  HttpCode,
  HttpException,
  ForbiddenException,
  ServiceUnavailableException,
  BadRequestException,
} from '@nestjs/common';
import { Roles } from './account.guard';
type Account = { user?: { id: string; role: string } };
@Controller('simulations')
@Roles('ADMIN')
export class SimulationsController {
  private async call(
    req: Account,
    action: string,
    id?: string,
    data?: unknown,
  ) {
    if (req.user?.role !== 'ADMIN' || !req.user.id)
      throw new ForbiddenException();
    const key = process.env.MATCH_INTERNAL_KEY;
    if (!key || key.length < 32) throw new ServiceUnavailableException();
    const base = process.env.SIMULATOR_SERVICE_URL || 'http://127.0.0.1:4003';
    const r = await fetch(base + '/internal/simulations', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-match-key': key },
      body: JSON.stringify({ action, id, data, uid: req.user.id }),
      signal: AbortSignal.timeout(22000),
      redirect: 'error',
    }).catch(() => {
      throw new ServiceUnavailableException('Simulator offline');
    });
    const result = (await r.json()) as Record<string, unknown>;
    if (!r.ok) throw new HttpException(result, r.status);
    return result;
  }

  @Get('ops/summary')
  opsSummary(@Req() req: Account) {
    return this.call(req, 'ops-summary');
  }
  @Get('ops/activity')
  opsActivity(@Req() req: Account) {
    return this.call(req, 'ops-activity');
  }
  @Post('ops/users')
  opsUsers(@Req() req: Account, @Body() data: unknown) {
    return this.call(req, 'ops-users', undefined, data);
  }
  @Patch('ops/account')
  opsAccount(@Req() req: Account, @Body() data: unknown) {
    return this.call(req, 'ops-account', undefined, data);
  }
  @Get('ops/health')
  async opsHealth(@Req() req: Account) {
    if (req.user?.role !== 'ADMIN' || !req.user.id)
      throw new ForbiddenException();
    const net = await import('node:net');
    const services = [
      'auth',
      'match',
      'simulator',
      'realtime',
      'prediction',
      'chat',
      'ai',
    ];
    return Promise.all(
      services.map(async (name, i) => {
        const port = 4001 + i;
        const host = process.env[name.toUpperCase() + '_SERVICE_URL'];
        const fallback = process.env.SIMULATOR_SERVICE_URL?.includes(
          'simulator-service',
        )
          ? name + '-service'
          : '127.0.0.1';
        const endpoint = new URL(host || 'http://' + fallback + ':' + port);
        const up = await new Promise<boolean>((resolve) => {
          const socket = net.createConnection({
            host: endpoint.hostname,
            port: Number(endpoint.port || port),
          });
          const finish = (ok: boolean) => {
            socket.destroy();
            resolve(ok);
          };
          socket.setTimeout(1800, () => finish(false));
          socket.once('connect', () => finish(true));
          socket.once('error', () => finish(false));
        });
        return { name, port: Number(endpoint.port || port), up };
      }),
    );
  }

  @Get() list(@Req() req: Account) {
    return this.call(req, 'list');
  }
  @Post() create(@Req() req: Account, @Body() data: unknown) {
    return this.call(req, 'create', undefined, data);
  }
  @Get(':id/status') status(@Req() req: Account, @Param('id') id: string) {
    return this.call(req, 'status', id);
  }
  @Patch(':id/config') config(
    @Req() req: Account,
    @Param('id') id: string,
    @Body() data: unknown,
  ) {
    return this.call(req, 'config', id, data);
  }
  @Post(':id/:action') @HttpCode(200) command(
    @Req() req: Account,
    @Param('id') id: string,
    @Param('action') action: string,
  ) {
    if (!['start', 'pause', 'resume', 'stop'].includes(action))
      throw new BadRequestException();
    return this.call(req, action, id);
  }
}
