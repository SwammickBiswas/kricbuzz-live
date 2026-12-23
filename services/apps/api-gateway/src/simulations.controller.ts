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
