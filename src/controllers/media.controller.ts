import { Request, Response, NextFunction } from 'express';
import { MEDIA, isMediaType } from '../configs/media.js';
import { AuthenticatedRequest } from '../middlewares/auth.middelware.js';
import messageDB from '../db/queries/message.queries.js';
import { mediaService } from '../services/media.service.js';
import { sendError } from '../utils/api-error.js';
import { isValidUuid } from '../utils/helpers.js';

export class MediaController {
  async upload(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as AuthenticatedRequest).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }

      const type = req.query['type'];
      if (!isMediaType(type)) {
        sendError(
          res,
          400,
          'MEDIA_TYPE_QUERY_INVALID',
          'Media type must be image, video, audio or file',
        );
        return;
      }

      const body: unknown = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        sendError(res, 400, 'MEDIA_EMPTY', 'Encrypted media payload is empty');
        return;
      }
      if (body.length > MEDIA.MAX_FILE_SIZE_BYTES) {
        sendError(
          res,
          413,
          'MEDIA_TOO_LARGE',
          `Media files must be ${Math.floor(MEDIA.MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB or smaller`,
        );
        return;
      }

      const media = await mediaService.saveEncryptedFile(userId, body, type);
      res.status(201).json(media);
    } catch (error) {
      next(error);
    }
  }

  async download(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as AuthenticatedRequest).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }

      const mediaId = req.params['mediaId'];
      if (typeof mediaId !== 'string' || !mediaId) {
        sendError(res, 400, 'MEDIA_ID_REQUIRED', 'Media ID required');
        return;
      }
      if (!isValidUuid(mediaId)) {
        sendError(res, 400, 'MEDIA_ID_INVALID', 'Invalid media id.');
        return;
      }

      const message = await messageDB.getMessageByMediaId(mediaId);
      if (
        !message?.media_path ||
        (message.sender_id !== userId && message.receiver_id !== userId)
      ) {
        sendError(res, 404, 'MEDIA_NOT_FOUND', 'Media not found');
        return;
      }

      const absolutePath = mediaService.resolveAbsolutePath(message.media_path);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.sendFile(absolutePath, (error) => {
        if (error) {
          next(error);
        }
      });
    } catch (error) {
      next(error);
    }
  }
}

export const mediaController = new MediaController();
