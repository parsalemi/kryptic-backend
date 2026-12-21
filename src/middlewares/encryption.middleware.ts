import { Request, Response, NextFunction } from 'express';
import { EncryptionService } from '../encryption.service.js';
import { sendError } from '../utils/api-error.js';

export class EncryptionMiddleware {
  private readonly encryption: EncryptionService;

  constructor() {
    this.encryption = new EncryptionService();
  }

  validateEncryptPayload(req: Request, res: Response, next: NextFunction): void {
    const { receiverId, encryptedContent, iv, authTag, encryptedSessionKey } = req.body;

    const missing: string[] = [];
    if (!receiverId) missing.push('receiverId');
    if (!encryptedContent) missing.push('encryptedContent');
    if (!iv) missing.push('iv');
    if (!authTag) missing.push('authTag');
    if (!encryptedSessionKey) missing.push('encryptedSessionKey');

    if (missing.length > 0) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid request data');
      return;
    }

    next();
  }

  attachSessionKey(_req: Request, _res: Response, next: NextFunction): void {
    (_req as any).sessionKey = this.encryption.generateAESKey();
    (_req as any).iv = this.encryption.generateIV();
    next();
  }
}

export const encryptionMiddleware = new EncryptionMiddleware();
