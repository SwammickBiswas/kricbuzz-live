import type { Request } from 'express';

export interface AuthenticatedUser {
  clerkId: string;
  sessionId: string;
}

export interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
}
