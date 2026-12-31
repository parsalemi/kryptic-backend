import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rm, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MEDIA, isMediaType } from '../configs/media.js';
import type {
  ClaimedMedia,
  MediaUploadResult,
} from '../models/media.model.js';
import { ApiError } from '../utils/api-error.js';

const UPLOAD_ROOT = path.resolve(process.cwd(), MEDIA.UPLOAD_ROOT);
const MEDIA_ROOT = path.join(UPLOAD_ROOT, MEDIA.STORAGE_DIR);
const MEDIA_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class MediaError extends ApiError {
  constructor(status: number, code: string, message: string) {
    super(status, code, message);
    this.name = 'MediaError';
  }
}

export class MediaService {
  async saveEncryptedFile(
    userId: string,
    fileBuffer: Buffer,
    type: unknown,
  ): Promise<MediaUploadResult> {
    if (!isMediaType(type)) {
      throw new MediaError(
        400,
        'MEDIA_TYPE_INVALID',
        'Media type must be image, video, audio or file.',
      );
    }
    if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
      throw new MediaError(400, 'MEDIA_EMPTY', 'Encrypted media payload is empty.');
    }
    if (fileBuffer.length > MEDIA.MAX_FILE_SIZE_BYTES) {
      throw new MediaError(
        413,
        'MEDIA_TOO_LARGE',
        `Media files must be ${Math.floor(MEDIA.MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB or smaller.`,
      );
    }

    const id = randomUUID();
    const directory = path.join(MEDIA_ROOT, userId);
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, `${id}.bin`), fileBuffer, { flag: 'wx' });

    return { id, type, size: fileBuffer.length };
  }

  claimOwned(userId: string, mediaId: unknown, type: unknown): ClaimedMedia {
    if (typeof mediaId !== 'string' || !MEDIA_ID_PATTERN.test(mediaId)) {
      throw new MediaError(400, 'MEDIA_ID_INVALID', 'Invalid media id.');
    }
    if (!isMediaType(type)) {
      throw new MediaError(
        400,
        'MEDIA_TYPE_INVALID',
        'Media type must be image, video, audio or file.',
      );
    }

    const relativePath = path.posix.join(
      MEDIA.STORAGE_DIR,
      userId,
      `${mediaId}.bin`,
    );
    if (!existsSync(this.resolvePath(relativePath))) {
      throw new MediaError(404, 'MEDIA_NOT_FOUND', 'Media not found.');
    }

    return { id: mediaId, type, relativePath };
  }

  resolveAbsolutePath(relativePath: string): string {
    const absolutePath = this.resolvePath(relativePath);
    if (!existsSync(absolutePath)) {
      throw new MediaError(404, 'MEDIA_NOT_FOUND', 'Media not found.');
    }
    return absolutePath;
  }

  async deleteFile(relativePath: string | null | undefined): Promise<void> {
    if (!relativePath) {
      return;
    }
    try {
      await unlink(this.resolvePath(relativePath));
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }

  async deleteUserDirectory(userId: string): Promise<void> {
    const directory = path.resolve(MEDIA_ROOT, userId);
    if (!directory.startsWith(`${MEDIA_ROOT}${path.sep}`)) {
      return;
    }
    await rm(directory, { recursive: true, force: true });
  }

  async cleanupOrphanedFiles(
    referencedRelativePaths: Set<string>,
    maxAgeMs: number,
  ): Promise<number> {
    const cutoff = Date.now() - maxAgeMs;
    let directories;
    try {
      directories = await readdir(MEDIA_ROOT, { withFileTypes: true });
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return 0;
      }
      throw error;
    }

    let deleted = 0;
    for (const directory of directories) {
      if (!directory.isDirectory()) {
        continue;
      }
      const directoryPath = path.join(MEDIA_ROOT, directory.name);
      let files;
      try {
        files = await readdir(directoryPath, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const file of files) {
        if (!file.isFile() || !file.name.endsWith('.bin')) {
          continue;
        }
        const relativePath = path.posix.join(
          MEDIA.STORAGE_DIR,
          directory.name,
          file.name,
        );
        if (referencedRelativePaths.has(relativePath)) {
          continue;
        }
        const absolutePath = path.join(directoryPath, file.name);
        try {
          const fileStat = await stat(absolutePath);
          if (fileStat.mtimeMs > cutoff) {
            continue;
          }
          await unlink(absolutePath);
          deleted += 1;
        } catch (error: unknown) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
            console.error('[media] failed to clean up orphaned file:', error);
          }
        }
      }
    }
    return deleted;
  }

  private resolvePath(relativePath: string): string {
    const absolutePath = path.resolve(UPLOAD_ROOT, relativePath);
    const insideMediaRoot =
      absolutePath === MEDIA_ROOT ||
      absolutePath.startsWith(`${MEDIA_ROOT}${path.sep}`);

    if (!insideMediaRoot) {
      throw new MediaError(404, 'MEDIA_NOT_FOUND', 'Media not found.');
    }
    return absolutePath;
  }
}

export const mediaService = new MediaService();
