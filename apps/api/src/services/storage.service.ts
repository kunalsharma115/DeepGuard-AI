import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { logger } from '../lib/logger';

export interface StorageService {
  saveBuffer(buffer: Buffer, extension: string, subDir: 'images' | 'videos'): Promise<string>;
  deleteFile(storedFileKey: string): Promise<void>;
  fileExists(storedFileKey: string): Promise<boolean>;
}

/**
 * Local disk storage implementation with strict path traversal prevention.
 * Only relative keys (e.g., "images/<uuid>.jpg") are persisted in the database;
 * absolute server paths are never exposed in API responses.
 */
export class LocalDiskStorageService implements StorageService {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  private resolveSafePath(storedFileKey: string): string {
    const normalized = path.normalize(storedFileKey).replace(/^(\.\.(\/|\\|$))+/, '');
    const resolved = path.resolve(this.rootDir, normalized);
    if (!resolved.startsWith(this.rootDir + path.sep) && resolved !== this.rootDir) {
      throw new Error('Invalid storage key');
    }
    return resolved;
  }

  async saveBuffer(
    buffer: Buffer,
    extension: string,
    subDir: 'images' | 'videos'
  ): Promise<string> {
    const safeExt = extension.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
    const fileKey = path.posix.join(subDir, `${crypto.randomUUID()}.${safeExt}`);
    const targetPath = this.resolveSafePath(fileKey);

    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, buffer);
    return fileKey;
  }

  async deleteFile(storedFileKey: string): Promise<void> {
    if (!storedFileKey) {
      return;
    }
    try {
      const targetPath = this.resolveSafePath(storedFileKey);
      await fs.unlink(targetPath);
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code !== 'ENOENT') {
        logger.warn('Failed to remove stored media file', { code: err.code });
      }
    }
  }

  async fileExists(storedFileKey: string): Promise<boolean> {
    try {
      const targetPath = this.resolveSafePath(storedFileKey);
      await fs.access(targetPath);
      return true;
    } catch {
      return false;
    }
  }
}
