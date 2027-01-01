import type { NextFunction, Request, Response } from 'express';
import type { AuthService } from '../services/auth.service';
import { UnauthorizedError } from '../utils/errors';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: 'USER' | 'ADMIN';
  };
}

export function createAuthMiddleware(authService: AuthService) {
  return function requireAuth(
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): void {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      next(new UnauthorizedError('Missing or malformed Authorization header'));
      return;
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      next(new UnauthorizedError('Access token is empty'));
      return;
    }

    try {
      const payload = authService.verifyAccessToken(token);
      req.user = {
        id: payload.sub,
        email: payload.email,
        role: payload.role,
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}
