export type MediaType = 'image' | 'video' | 'audio' | 'file';

export interface MediaUploadResult {
  id: string;
  type: MediaType;
  size: number;
}

export interface ClaimedMedia {
  id: string;
  type: MediaType;
  relativePath: string;
}
