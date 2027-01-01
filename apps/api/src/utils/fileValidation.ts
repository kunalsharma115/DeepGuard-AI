import { ALLOWED_IMAGE_MIME_TYPES, ALLOWED_VIDEO_MIME_TYPES } from '@deepguard/shared';
import { BadRequestError } from './errors';

export type ValidatedFileInfo = {
  detectedMimeType: string;
  extension: string;
};

const MAGIC_SIGNATURES = {
  JPEG: [0xff, 0xd8, 0xff],
  PNG: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  WEBM: [0x1a, 0x45, 0xdf, 0xa3],
} as const;

function startsWithBytes(buffer: Buffer, bytes: readonly number[]): boolean {
  if (buffer.length < bytes.length) {
    return false;
  }
  return bytes.every((byte, idx) => buffer[idx] === byte);
}

export function detectMagicMimeType(buffer: Buffer): ValidatedFileInfo | null {
  if (buffer.length < 12) {
    return null;
  }

  if (startsWithBytes(buffer, MAGIC_SIGNATURES.JPEG)) {
    return { detectedMimeType: 'image/jpeg', extension: 'jpg' };
  }

  if (startsWithBytes(buffer, MAGIC_SIGNATURES.PNG)) {
    return { detectedMimeType: 'image/png', extension: 'png' };
  }

  const riffHeader = buffer.subarray(0, 4).toString('ascii');
  const subType = buffer.subarray(8, 12).toString('ascii');

  if (riffHeader === 'RIFF' && subType === 'WEBP') {
    return { detectedMimeType: 'image/webp', extension: 'webp' };
  }

  if (riffHeader === 'RIFF' && subType === 'AVI ') {
    return { detectedMimeType: 'video/x-msvideo', extension: 'avi' };
  }

  if (startsWithBytes(buffer, MAGIC_SIGNATURES.WEBM)) {
    return { detectedMimeType: 'video/webm', extension: 'webm' };
  }

  // ISO Base Media File Format (MP4 / QuickTime MOV)
  const boxType = buffer.subarray(4, 8).toString('ascii');
  if (boxType === 'ftyp') {
    const brand = buffer.subarray(8, 12).toString('ascii');
    if (brand === 'qt  ') {
      return { detectedMimeType: 'video/quicktime', extension: 'mov' };
    }
    return { detectedMimeType: 'video/mp4', extension: 'mp4' };
  }

  // QuickTime MOV files without leading ftyp atom sometimes start with moov/wide/mdat
  if (boxType === 'moov' || boxType === 'wide' || boxType === 'free' || boxType === 'mdat') {
    return { detectedMimeType: 'video/quicktime', extension: 'mov' };
  }

  return null;
}

export function validateUploadedImage(buffer: Buffer, declaredMimeType?: string): ValidatedFileInfo {
  const detected = detectMagicMimeType(buffer);
  if (!detected || !ALLOWED_IMAGE_MIME_TYPES.includes(detected.detectedMimeType as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    throw new BadRequestError(
      'Invalid image file content. Supported formats verified by file header: JPEG, PNG, and WEBP.'
    );
  }

  if (
    declaredMimeType &&
    !ALLOWED_IMAGE_MIME_TYPES.includes(declaredMimeType as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])
  ) {
    throw new BadRequestError('Unsupported declared image MIME type.');
  }

  return detected;
}

export function validateUploadedVideo(buffer: Buffer, declaredMimeType?: string): ValidatedFileInfo {
  const detected = detectMagicMimeType(buffer);
  if (!detected || !ALLOWED_VIDEO_MIME_TYPES.includes(detected.detectedMimeType as (typeof ALLOWED_VIDEO_MIME_TYPES)[number])) {
    throw new BadRequestError(
      'Invalid video file content. Supported formats verified by file header: MP4, MOV, AVI, and WEBM.'
    );
  }

  if (
    declaredMimeType &&
    !ALLOWED_VIDEO_MIME_TYPES.includes(declaredMimeType as (typeof ALLOWED_VIDEO_MIME_TYPES)[number])
  ) {
    throw new BadRequestError('Unsupported declared video MIME type.');
  }

  return detected;
}

export function sanitizeFilename(rawName: string): string {
  const base = rawName.replace(/[/\\]/g, '_').replace(/[^\w.\- ]+/g, '_').trim();
  if (!base) {
    return 'upload.bin';
  }
  return base.slice(0, 120);
}
