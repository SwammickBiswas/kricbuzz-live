import {
  BadRequestException,
  Controller,
  HttpCode,
  Post,
  Req,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { verifyWebhook } from '@clerk/backend/webhooks';
import { Accounts } from '@app/common/clerk-accounts';

@Controller('webhooks')
export class ClerkWebhookController {
  private readonly secret: string;
  constructor(
    config: ConfigService,
    private readonly accounts: Accounts,
  ) {
    this.secret = config.getOrThrow<string>('CLERK_WEBHOOK_SIGNING_SECRET');
    if (!this.secret.startsWith('whsec_'))
      throw new Error('Missing Clerk webhook signing secret');
  }
  @Post('clerk')
  @HttpCode(200)
  async handle(
    @Req()
    req: {
      rawBody?: Buffer;
      headers: Record<string, string | undefined>;
    },
  ) {
    if (!req.rawBody) throw new BadRequestException('Missing raw body');
    const headers = new Headers({ 'content-type': 'application/json' });
    for (const key of ['svix-id', 'svix-timestamp', 'svix-signature']) {
      const value = req.headers[key];
      if (!value) throw new BadRequestException('Missing signature headers');
      headers.set(key, value);
    }
    const event = await verifyWebhook(
      new Request('http://localhost/webhooks/clerk', {
        method: 'POST',
        headers,
        body: req.rawBody.toString('utf8'),
      }),
      { signingSecret: this.secret },
    ).catch(() => {
      throw new BadRequestException('Invalid webhook');
    });
    if (event.type === 'user.deleted') {
      if (!event.data.id) throw new BadRequestException();
      await this.accounts.remove(event.data.id);
    } else if (event.type === 'user.created' || event.type === 'user.updated') {
      const u = event.data;
      const primary = u.email_addresses.find(
        (a) => a.id === u.primary_email_address_id,
      );
      await this.accounts.save({
        id: u.id,
        email:
          primary?.verification?.status === 'verified'
            ? primary.email_address
            : null,
        name:
          [u.first_name, u.last_name].filter(Boolean).join(' ') ||
          u.username ||
          null,
        image: u.image_url || null,
        blocked: Boolean(u.banned || u.locked),
        version: u.updated_at,
      });
    }
    return { received: true };
  }
}
