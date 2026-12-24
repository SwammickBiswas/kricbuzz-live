import {
  Controller,
  Get,
  Post,
  Param,
  Req,
  Body,
  HttpException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Public } from '@app/common';
type RequestWithAccount = { user?: { id?: string } };
@Controller()
export class PredictionsController {
  private async call(
    action: string,
    id?: string,
    req?: RequestWithAccount,
    pick?: unknown,
  ) {
    const key = process.env.MATCH_INTERNAL_KEY;
    if (!key || key.length < 32) throw new ServiceUnavailableException();
    if (req && !req.user?.id) throw new UnauthorizedException();
    const res = await fetch('http://127.0.0.1:4005/internal/predictions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-match-key': key },
      body: JSON.stringify({ action, id, userId: req?.user?.id, pick }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => {
      throw new ServiceUnavailableException();
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) throw new HttpException(data, res.status);
    return data;
  }
  @Public() @Get('matches/:id/questions') questions(@Param('id') id: string) {
    return this.call('questions', id);
  }
  @Public() @Get('matches/:id/leaderboard') board(@Param('id') id: string) {
    return this.call('board', id);
  }
  @Public() @Get('leaderboard/global') global() {
    return this.call('global');
  }
  @Post('predictions') submit(
    @Req() req: RequestWithAccount,
    @Body() pick: unknown,
  ) {
    return this.call('submit', undefined, req, pick);
  }

  @Get('predictions/me/profile')
  fanProfile(@Req() req: RequestWithAccount) {
    return this.call('fan-profile', undefined, req);
  }
  @Post('predictions/me/profile')
  saveFanProfile(@Req() req: RequestWithAccount, @Body() body: unknown) {
    return this.call('fan-save', undefined, req, body);
  }

  @Get('predictions/me') history(@Req() req: RequestWithAccount) {
    return this.call('history', undefined, req);
  }
  @Get('predictions/me/stats') stats(@Req() req: RequestWithAccount) {
    return this.call('stats', undefined, req);
  }
}
