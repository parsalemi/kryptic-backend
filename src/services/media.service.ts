import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MEDIA, isMediaType } from '../configs/media.js';
import type {
  ClaimedMedia,
  MediaUploadResult,
} from '../models/media.model.js';

const UPLOAD_ROOT = path.resolve(process.cwd(), MEDIA.UPLOAD_ROOT);
const MEDIA_ROOT = path.join(UPLOAD_ROOT, MEDIA.STORAGE_DIR);
const MEDIA_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Error with an HTTP status so the global error handler can answer correctly. */
export class MediaError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
    this.name = 'MediaError';
  }
}

/**
 * Stores and resolves client-encrypted media files.
 *
 * Layout: uploads/media/<uploaderId>/<mediaId>.bin
 * The user id segment lets a sender prove ownership of a file when attaching it
 * to a message, without a separate media table.
 */
export class MediaService {
  /**
   * Persist an encrypted file. The bytes are opaque ciphertext; the server does
   * not know the media key or IV (both travel inside the encrypted message).
   */
  async saveEncryptedFile(
    userId: string,
    fileBuffer: Buffer,
    type: unknown,
  ): Promise<MediaUploadResult> {
    if (!isMediaType(type)) {
      throw new MediaError('Media type must be image, video, audio or file.');
    }
    if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
      throw new MediaError('Encrypted media payload is empty.');
    }
    if (fileBuffer.length > MEDIA.MAX_FILE_SIZE_BYTES) {
      throw new MediaError(
        `Media files must be ${Math.floor(MEDIA.MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB or smaller.`,
        413,
      );
    }

    const id = randomUUID();
    const directory = path.join(MEDIA_ROOT, userId);
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, `${id}.bin`), fileBuffer, { flag: 'wx' });

    return { id, type, size: fileBuffer.length };
  }

  /**
   * Verify that a media id belongs to the sender and still exists on disk.
   * Returns the relative path stored on the message row.
   */
  claimOwned(userId: string, mediaId: unknown, type: unknown): ClaimedMedia {
    if (typeof mediaId !== 'string' || !MEDIA_ID_PATTERN.test(mediaId)) {
      throw new MediaError('Invalid media id.');
    }
    if (!isMediaType(type)) {
      throw new MediaError('Media type must be image, video, audio or file.');
    }

    const relativePath = path.posix.join(
      MEDIA.STORAGE_DIR,
      userId,
      `${mediaId}.bin`,
    );
    if (!existsSync(this.resolvePath(relativePath))) {
      throw new MediaError('Media not found.', 404);
    }

    return { id: mediaId, type, relativePath };
  }

  /** Resolve a stored media path and ensure it is inside the media root. */
  resolveAbsolutePath(relativePath: string): string {
    const absolutePath = this.resolvePath(relativePath);
    if (!existsSync(absolutePath)) {
      throw new MediaError('Media not found.', 404);
    }
    return absolutePath;
  }

  /** Best-effort deletion; missing files are ignored. */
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

  private resolvePath(relativePath: string): string {
    const absolutePath = path.resolve(UPLOAD_ROOT, relativePath);
    const insideMediaRoot =
      absolutePath === MEDIA_ROOT ||
      absolutePath.startsWith(`${MEDIA_ROOT}${path.sep}`);

    if (!insideMediaRoot) {
      throw new MediaError('Invalid media path.');
    }
    return absolutePath;
  }
}

export const mediaService = new MediaService();
