import { Router, type NextFunction, type Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';
import type { DashboardService } from '../services/dashboard.service';
import { UnauthorizedError } from '../utils/errors';

export function createDashboardRouter(
  dashboardService: DashboardService,
  requireAuth: (req: AuthenticatedRequest, res: Response, next: NextFunction) => void
): Router {
  const router = Router();

  router.get(
    '/summary',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        if (!req.user) {
          throw new UnauthorizedError();
        }
        const summary = await dashboardService.getSummary(req.user.id);
        res.status(200).json({ success: true, data: summary });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
