import type { MediaType } from '../models/media.model.js';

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
