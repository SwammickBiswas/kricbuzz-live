import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Param,
  Query,
  Header,
  HttpCode,
  HttpException,
  ServiceUnavailableException,
  GatewayTimeoutException,
} from '@nestjs/common';
import { Public } from '@app/common';
import { Roles } from './account.guard';

@Controller('matches')
export class MatchesController {
  private async forward(id?: string, path = '', method = 'GET') {
    if (id !== undefined && !/^[\w-]{1,64}$/.test(id))
      throw new BadRequestException('Invalid match id');
    const key = process.env.MATCH_INTERNAL_KEY;
    if (!key || key.length < 32)
      throw new ServiceUnavailableException('Check MATCH_INTERNAL_KEY');
    const base = process.env.MATCH_SERVICE_URL || 'http://127.0.0.1:4002';
    const url =
      base.replace(/\/$/, '') +
      '/internal/matches' +
      (id ? '/' + id : '') +
      path;
    try {
      const response = await fetch(url, {
        method,
        headers: { 'x-match-key': key },
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      });
      if ([400, 404, 409].includes(response.status))
        throw new HttpException(await response.json(), response.status);
      if (!response.ok)
        throw new ServiceUnavailableException('Match service unavailable');
      return (await response.json()) as unknown;
    } catch (e) {
      if (e instanceof HttpException) throw e;
      if (e instanceof Error && e.name === 'TimeoutError')
        throw new GatewayTimeoutException();
      throw new ServiceUnavailableException('Match service unreachable');
    }
  }
  @Public()
  @Get()
  @Header('Cache-Control', 'no-store')
  list() {
    return this.forward();
  }
  @Public()
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  detail(@Param('id') id: string) {
    return this.forward(id);
  }
  @Public()
  @Get(':id/scorecard')
  @Header('Cache-Control', 'no-store')
  card(@Param('id') id: string) {
    return this.forward(id, '/scorecard');
  }
  @Public()
  @Get(':id/balls')
  @Header('Cache-Control', 'no-store')
  balls(@Param('id') id: string, @Query('since') since: unknown = '0') {
    if (
      typeof since !== 'string' ||
      !/^\d+$/.test(since) ||
      Number(since) > 2147483647
    )
      throw new BadRequestException('since must be a nonnegative Int');
    return this.forward(id, '/balls?since=' + Number(since));
  }
  @Roles('ADMIN')
  @Post(':id/simulate')
  @HttpCode(200)
  simulate(@Param('id') id: string) {
    return this.forward(id, '/simulate', 'POST');
  }
}
