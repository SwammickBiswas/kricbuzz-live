import { Controller, Get, Header } from '@nestjs/common';
import { Public, CurrentUser } from '@app/common';
import { Roles } from './account.guard';
import type { AccountUser } from './account.guard';

@Controller()
export class AppController {
  @Public()
  @Get('health')
  health() {
    return {
      status: 'ok',
    };
  }

  @Get('auth/me')
  @Header('Cache-Control', 'no-store')
  getProfile(@CurrentUser() user: AccountUser) {
    return {
      user: {
        id: user.id,
        clerkId: user.clerkId,
        name: user.name,
        email: user.email,
        imageUrl: user.imageUrl,
        role: user.role.toLowerCase(),
      },
    };
  }

  @Roles('ADMIN')
  @Get('auth/admin-check')
  adminCheck() {
    return {
      success: true,
      message: 'Admin access granted',
    };
  }
}
