import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClerkClient } from '@clerk/backend';

@Injectable()
export class ClerkService {
  readonly client: ReturnType<typeof createClerkClient>;

  constructor(private readonly configService: ConfigService) {
    this.client = createClerkClient({
      secretKey: this.configService.getOrThrow<string>('CLERK_SECRET_KEY'),
      publishableKey: this.configService.getOrThrow<string>(
        'CLERK_PUBLISHABLE_KEY',
      ),
    });
  }
}
