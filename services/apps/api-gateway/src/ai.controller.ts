import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  Req,
  HttpException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Public } from '@app/common';
type Account = { user?: { id?: string } };
@Controller('matches/:id/ai')
export class AiController {
  private async forward(
    action: string,
    id: string,
    req?: Account,
    question?: unknown,
  ) {
    const key = process.env.MATCH_INTERNAL_KEY;
    if (!key || key.length < 32) throw new ServiceUnavailableException();
    if (req && !req.user?.id) throw new UnauthorizedException();
    const response = await fetch('http://127.0.0.1:4007/internal/ai', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-match-key': key },
      body: JSON.stringify({ action, id, uid: req?.user?.id, question }),
      redirect: 'error',
      signal: AbortSignal.timeout(11000),
    }).catch(() => {
      throw new ServiceUnavailableException();
    });
    const body = (await response.json()) as Record<string, unknown>;
    if (!response.ok) throw new HttpException(body, response.status);
    return body;
  }
  @Public() @Get('feed') feed(@Param('id') id: string) {
    return this.forward('feed', id);
  }
  @Get('questions') list(@Param('id') id: string, @Req() req: Account) {
    return this.forward('history', id, req);
  }
  @Post('questions') ask(
    @Param('id') id: string,
    @Req() req: Account,
    @Body('question') q: unknown,
  ) {
    return this.forward('ask', id, req, q);
  }
}
