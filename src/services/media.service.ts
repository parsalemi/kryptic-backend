import { EncryptionService } from '../encryption.service.js';

export class MediaService {
  private readonly encryption: EncryptionService;

  constructor() {
    this.encryption = new EncryptionService();
  }

  /**
   * Generate a media encryption key + IV for the client to encrypt a file
   * before upload. Returns base64 strings.
   */
  generateMediaKeyBundle(): {
    mediaKey: string;
    iv: string;
  } {
    const mediaKey = this.encryption.generateMediaKey();
    const iv = this.encryption.generateIV();
    return {
      mediaKey: mediaKey.toString('base64'),
      iv: iv.toString('base64'),
    };
  }

  /**
   * Prepare metadata for a media attachment that will be stored with a message.
   * The actual file is uploaded to object storage by the client; the server
   * only stores the reference and encryption metadata.
   */
  buildMediaMetadata(fileBuffer: Buffer): {
    mediaKey: string;
    mediaIv: string;
    mediaAuthTag: string;
    encryptedSize: number;
  } {
    const mediaKey = this.encryption.generateMediaKey();
    const { encrypted, iv, authTag } = this.encryption.encryptMedia(
      fileBuffer,
      mediaKey,
    );

    return {
      mediaKey: mediaKey.toString('base64'),
      mediaIv: iv.toString('base64'),
      mediaAuthTag: authTag.toString('base64'),
      encryptedSize: encrypted.length,
    };
  }
}

export const mediaService = new MediaService();
