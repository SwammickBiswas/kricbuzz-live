import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Query,
  Param,
  Body,
  Req,
  HttpCode,
  HttpException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Public } from '@app/common';
import { Roles } from './account.guard';
type Account = { user?: { id?: string } };
@Controller()
export class ChatController {
  private async call(
    action: string,
    params: Record<string, unknown>,
    req?: Account,
  ) {
    const key = process.env.MATCH_INTERNAL_KEY;
    if (!key || key.length < 32) throw new ServiceUnavailableException();
    if (req && !req.user?.id) throw new UnauthorizedException();
    const r = await fetch('http://127.0.0.1:4006/internal/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-match-key': key },
      body: JSON.stringify({ action, uid: req?.user?.id, ...params }),
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    }).catch(() => {
      throw new ServiceUnavailableException();
    });
    const data = (await r.json()) as Record<string, unknown>;
    if (!r.ok) throw new HttpException(data, r.status);
    return data;
  }
  @Public() @Get('matches/:id/chat') history(
    @Param('id') match: string,
    @Query('before') before?: string,
  ) {
    return this.call('history', { match, before });
  }
  @Public() @Get('matches/:id/viewers') viewers(@Param('id') match: string) {
    return this.call('viewers', { match });
  }
  @Post('matches/:id/chat') @HttpCode(201) send(
    @Param('id') match: string,
    @Req() req: Account,
    @Body() data: unknown,
  ) {
    return this.call('send', { match, data }, req);
  }
  @Roles('ADMIN') @Get('chat/moderation/pending') pending(@Req() req: Account) {
    return this.call('pending', {}, req);
  }
  @Roles('ADMIN') @Delete('chat/:id') remove(
    @Req() req: Account,
    @Param('id') id: string,
  ) {
    return this.call('delete', { id }, req);
  }
  @Roles('ADMIN') @Patch('chat/:id/moderate') moderate(
    @Req() req: Account,
    @Param('id') id: string,
    @Body() data: unknown,
  ) {
    return this.call('moderate', { id, data }, req);
  }
}
