import multer from 'multer';
import { ALLOWED_IMAGE_MIME_TYPES, ALLOWED_VIDEO_MIME_TYPES } from '@deepguard/shared';
import type { AppEnv } from '../config/env';
import { BadRequestError } from '../utils/errors';

export function createUploadMiddleware(env: AppEnv) {
  const storage = multer.memoryStorage();

  const imageUpload = multer({
    storage,
    limits: {
      fileSize: Math.round(env.MAX_IMAGE_SIZE_MB * 1024 * 1024),
      files: 1,
    },
    fileFilter: (_req, file, cb) => {
      if (
        !ALLOWED_IMAGE_MIME_TYPES.includes(
          file.mimetype as (typeof ALLOWED_IMAGE_MIME_TYPES)[number]
        )
      ) {
        cb(
          new BadRequestError(
            'Unsupported image type. Allowed formats: JPEG, PNG, WEBP.'
          )
        );
        return;
      }
      cb(null, true);
    },
  });

  const videoUpload = multer({
    storage,
    limits: {
      fileSize: Math.round(env.MAX_VIDEO_SIZE_MB * 1024 * 1024),
      files: 1,
    },
    fileFilter: (_req, file, cb) => {
      if (
        !ALLOWED_VIDEO_MIME_TYPES.includes(
          file.mimetype as (typeof ALLOWED_VIDEO_MIME_TYPES)[number]
        )
      ) {
        cb(
          new BadRequestError(
            'Unsupported video type. Allowed formats: MP4, MOV, AVI, WEBM.'
          )
        );
        return;
      }
      cb(null, true);
    },
  });

  return { imageUpload, videoUpload };
}
