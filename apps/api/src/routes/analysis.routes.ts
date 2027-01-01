import { Router, type NextFunction, type Response } from 'express';
import { analysisListQuerySchema } from '@deepguard/shared';
import type multer from 'multer';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';
import type { AnalysisService } from '../services/analysis.service';
import { BadRequestError, UnauthorizedError } from '../utils/errors';

export function createAnalysisRouter(
  analysisService: AnalysisService,
  requireAuth: (req: AuthenticatedRequest, res: Response, next: NextFunction) => void,
  uploads: {
    imageUpload: multer.Multer;
    videoUpload: multer.Multer;
  }
): Router {
  const router = Router();

  router.use(requireAuth);

  router.post(
    '/image',
    uploads.imageUpload.single('file'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        if (!req.user) {
          throw new UnauthorizedError();
        }
        if (!req.file) {
          throw new BadRequestError('An image file field named "file" is required');
        }
        const record = await analysisService.analyzeImage(req.user.id, req.file);
        res.status(201).json({ success: true, data: record });
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    '/video',
    uploads.videoUpload.single('file'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        if (!req.user) {
          throw new UnauthorizedError();
        }
        if (!req.file) {
          throw new BadRequestError('A video file field named "file" is required');
        }
        const record = await analysisService.analyzeVideo(req.user.id, req.file);
        res.status(201).json({ success: true, data: record });
      } catch (error) {
        next(error);
      }
    }
  );

  router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const query = analysisListQuerySchema.parse(req.query);
      const data = await analysisService.listAnalyses(req.user.id, query);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const id = String(req.params.id ?? '');
      const record = await analysisService.getAnalysisById(
        id,
        req.user.id,
        req.user.role
      );
      res.status(200).json({ success: true, data: record });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:id', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const id = String(req.params.id ?? '');
      await analysisService.deleteAnalysis(id, req.user.id, req.user.role);
      res.status(200).json({
        success: true,
        data: { deleted: true, id },
        message: 'Analysis record and associated upload deleted',
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
