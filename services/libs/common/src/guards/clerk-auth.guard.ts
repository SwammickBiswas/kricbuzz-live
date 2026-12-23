import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { ClerkService } from '../clerk/clerk.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import type { AuthenticatedRequest } from '../interfaces/authenticated-request.interface';

@Injectable()
export class ClerkAuthGuard implements CanActivate {
  constructor(
    private readonly clerkService: ClerkService,
    private readonly configService: ConfigService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const authorization = request.headers.authorization;

    if (!authorization || !/^Bearer \S+$/i.test(authorization)) {
      throw new UnauthorizedException('Missing authentication token');
    }

    const origin = new URL(this.configService.getOrThrow<string>('CLIENT_URL'))
      .origin;

    const clerkRequest = new Request('http://localhost/api', {
      headers: {
        authorization,
      },
    });

    const requestState = await this.clerkService.client.authenticateRequest(
      clerkRequest,
      {
        acceptsToken: 'session_token',
        authorizedParties: [origin],
      },
    );

    if (!requestState.isAuthenticated) {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const auth = requestState.toAuth();

    if (!auth.userId || !auth.sessionId || auth.sessionClaims.azp !== origin) {
      throw new UnauthorizedException('Invalid session');
    }

    request.user = {
      clerkId: auth.userId,
      sessionId: auth.sessionId,
    };

    return true;
  }
}
