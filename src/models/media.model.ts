export interface Media {
  id: string;
  message_id: string;
  uploader_id: string;
  file_name: string;
  file_path: string;
  file_type: 'image' | 'video' | 'audio';
  file_size: number;
  mime_type: string;
  enc_key: string;
  iv: string;
  auth_tag: string;
  is_deleted: boolean;
  deleted_at?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface MediaCreateDTO {
  message_id: string;
  uploader_id: string;
  file_name: string;
  file_path: string;
  file_type: 'image' | 'video' | 'audio';
  file_size: number;
  mime_type: string;
  enc_key: string;
  iv: string;
  auth_tag: string;
}

export interface MediaUploadResponse {
  mediaId: string;
  fileName: string;
  filePath: string;
  fileType: 'image' | 'video' | 'audio';
  fileSize: number;
  mimeType: string;
  encKey: string;
  iv: string;
  authTag: string;
}
