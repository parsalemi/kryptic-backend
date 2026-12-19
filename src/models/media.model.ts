export type MediaType = 'image' | 'video' | 'audio' | 'file';

/** Result returned by POST /api/media after the encrypted file is stored. */
export interface MediaUploadResult {
  id: string;
  type: MediaType;
  size: number;
}

/** A media file resolved for a message send. */
export interface ClaimedMedia {
  id: string;
  type: MediaType;
  relativePath: string;
}
