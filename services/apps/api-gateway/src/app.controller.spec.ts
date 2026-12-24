jest.mock('@app/common', () => ({
  Public: () => () => undefined,
  CurrentUser: () => () => undefined,
}));

jest.mock('./account.guard', () => ({
  Roles: () => () => undefined,
}));

import { AppController } from './app.controller';
import type { AccountUser } from './account.guard';

describe('AppController', () => {
  let controller: AppController;

  beforeEach(() => {
    controller = new AppController();
  });

  describe('health', () => {
    it('should return a healthy status', () => {
      expect(controller.health()).toEqual({
        status: 'ok',
      });
    });
  });

  describe('getProfile', () => {
    it('should return the authenticated user profile', () => {
      const user = {
        id: 'user-123',
        clerkId: 'clerk-123',
        name: 'Test User',
        email: 'test@example.com',
        imageUrl: null,
        role: 'FAN',
      } as AccountUser;

      expect(controller.getProfile(user)).toEqual({
        user: {
          id: 'user-123',
          clerkId: 'clerk-123',
          name: 'Test User',
          email: 'test@example.com',
          imageUrl: null,
          role: 'fan',
        },
      });
    });

    it('should convert admin role to lowercase', () => {
      const user = {
        id: 'admin-123',
        clerkId: 'clerk-admin',
        name: 'Admin User',
        email: 'admin@example.com',
        imageUrl: null,
        role: 'ADMIN',
      } as AccountUser;

      expect(controller.getProfile(user).user.role).toBe('admin');
    });
  });

  describe('adminCheck', () => {
    it('should return the admin access response', () => {
      expect(controller.adminCheck()).toEqual({
        success: true,
        message: 'Admin access granted',
      });
    });
  });
});
