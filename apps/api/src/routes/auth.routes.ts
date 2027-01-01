import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  updateProfileSchema,
} from '@deepguard/shared';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';
import type { AuthService } from '../services/auth.service';
import { UnauthorizedError } from '../utils/errors';

export function createAuthRouter(
  authService: AuthService,
  requireAuth: (req: AuthenticatedRequest, res: Response, next: NextFunction) => void
): Router {
  const router = Router();

  router.post('/register', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = registerSchema.parse(req.body);
      const data = await authService.register(parsed);
      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  });

  router.post('/login', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = loginSchema.parse(req.body);
      const data = await authService.login(parsed);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  });

  router.post('/refresh', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = refreshTokenSchema.parse(req.body);
      const data = await authService.refresh(parsed.refreshToken);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  });

  router.post('/logout', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const refreshToken =
        typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined;
      await authService.logout(refreshToken);
      res.status(200).json({
        success: true,
        data: { loggedOut: true },
        message: 'Logged out successfully',
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const user = await authService.getMe(req.user.id);
      res.status(200).json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/me', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const parsed = updateProfileSchema.parse(req.body);
      const user = await authService.updateMe(req.user.id, parsed);
      res.status(200).json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
