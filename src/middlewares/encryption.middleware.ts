import { Request, Response, NextFunction } from 'express';
import { EncryptionService } from '../encryption.service.js';

export class EncryptionMiddleware {
  private readonly encryption: EncryptionService;

  constructor() {
    this.encryption = new EncryptionService();
  }

  /**
   * Validate that an outgoing message payload contains all required
   * hybrid-encryption fields before it reaches the controller.
   */
  validateEncryptPayload(req: Request, res: Response, next: NextFunction): void {
    const { receiverId, encryptedContent, iv, authTag, encryptedSessionKey } = req.body;

    const missing: string[] = [];
    if (!receiverId) missing.push('receiverId');
    if (!encryptedContent) missing.push('encryptedContent');
    if (!iv) missing.push('iv');
    if (!authTag) missing.push('authTag');
    if (!encryptedSessionKey) missing.push('encryptedSessionKey');

    if (missing.length > 0) {
      res.status(400).json({ message: `Missing required fields: ${missing.join(', ')}` });
      return;
    }

    next();
  }

  /**
   * Attach a fresh AES session key + IV to the request so the controller
   * can encrypt the message before storage. Used when the client wants the
   * server to participate in key generation.
   */
  attachSessionKey(_req: Request, _res: Response, next: NextFunction): void {
    (_req as any).sessionKey = this.encryption.generateAESKey();
    (_req as any).iv = this.encryption.generateIV();
    next();
  }
}

export const encryptionMiddleware = new EncryptionMiddleware();
