import type { MediaType } from '../models/media.model.js';

/**
 * Media attachment limits and storage layout.
 *
 * Files are encrypted in the browser before they reach the API, so the server
 * only ever stores opaque ciphertext. They live outside the public `/uploads`
 * tree (only `uploads/profile` is served statically) and are streamed back
 * through an authenticated endpoint.
 */
export const MEDIA = {
  MAX_FILE_SIZE_BYTES: 50 * 1024 * 1024,
  UPLOAD_ROOT: 'uploads',
  STORAGE_DIR: 'media',
  TYPES: ['image', 'video', 'audio', 'file'] as const satisfies readonly MediaType[],
} as const;

export function isMediaType(value: unknown): value is MediaType {
  return (
    value === 'image' ||
    value === 'video' ||
    value === 'audio' ||
    value === 'file'
  );
}
