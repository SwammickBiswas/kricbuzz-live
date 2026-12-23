import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Accounts } from '@app/common/clerk-accounts';
import { ClerkService, IS_PUBLIC_KEY } from '@app/common';
import type { AuthenticatedUser } from '@app/common';

type Role = 'FAN' | 'ADMIN';
export const Roles = (...roles: Role[]) => SetMetadata('kricbuzz.roles', roles);
export type AccountUser = AuthenticatedUser & {
  id: string;
  name: string | null;
  email: string;
  imageUrl: string | null;
  role: Role;
};

@Injectable()
export class AccountGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accounts: Accounts,
    private readonly clerk: ClerkService,
  ) {}
  async canActivate(ctx: ExecutionContext) {
    const targets = [ctx.getHandler(), ctx.getClass()];
    const roles = this.reflector.getAllAndOverride<Role[]>(
      'kricbuzz.roles',
      targets,
    );
    if (
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets) &&
      !roles?.length
    )
      return true;
    const req = ctx.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    const id = req.user?.clerkId;
    if (!id) throw new UnauthorizedException();
    let row = await this.accounts.find(id);
    if (!row) {
      // A legitimate first request may beat the webhook.
      const u = await this.clerk.client.users
        .getUser(id)
        .catch((e: unknown) => {
          if ((e as { status?: number })?.status === 404)
            throw new ForbiddenException();
          throw new ServiceUnavailableException('Clerk unavailable');
        });
      const primary = u.emailAddresses.find(
        (a) => a.id === u.primaryEmailAddressId,
      );
      await this.accounts.save({
        id,
        email:
          primary?.verification?.status === 'verified'
            ? primary.emailAddress
            : null,
        name:
          [u.firstName, u.lastName].filter(Boolean).join(' ') ||
          u.username ||
          null,
        image: u.imageUrl || null,
        blocked: Boolean(u.banned || u.locked),
        version: u.updatedAt,
      });
      row = await this.accounts.find(id);
    }
    if (
      !row ||
      row.deletedAt ||
      row.disabled ||
      row.clerkBlocked ||
      (roles?.length && !roles.includes(row.role))
    )
      throw new ForbiddenException();
    const { name, email, imageUrl, role } = row;
    Object.assign(req.user!, { id: row.id, name, email, imageUrl, role });
    return true;
  }
}
