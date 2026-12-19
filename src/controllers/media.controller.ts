import { Request, Response, NextFunction } from 'express';
import { MEDIA, isMediaType } from '../configs/media.js';
import { AuthenticatedRequest } from '../middlewares/auth.middelware.js';
import messageDB from '../db/queries/message.queries.js';
import { mediaService } from '../services/media.service.js';

export class MediaController {
  /**
   * POST /media?type=image|video|audio|file
   *
   * Body is the client-encrypted file bytes (`application/octet-stream`).
   * The server stores opaque ciphertext and returns the id needed to attach it
   * to a message. Attachment keys never leave the client in plaintext.
   */
  async upload(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as AuthenticatedRequest).user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const type = req.query['type'];
      if (!isMediaType(type)) {
        res.status(400).json({
          message: 'Query parameter "type" must be image, video, audio or file.',
        });
        return;
      }

      const body: unknown = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        res.status(400).json({
          message: 'Send the encrypted file as an application/octet-stream body.',
        });
        return;
      }
      if (body.length > MEDIA.MAX_FILE_SIZE_BYTES) {
        res.status(413).json({
          message: `Media files must be ${Math.floor(
            MEDIA.MAX_FILE_SIZE_BYTES / (1024 * 1024),
          )} MB or smaller.`,
        });
        return;
      }

      const media = await mediaService.saveEncryptedFile(userId, body, type);
      res.status(201).json(media);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /media/:mediaId
   *
   * Streams the encrypted bytes back to a participant of the message that owns
   * the media. Unauthenticated users and unrelated accounts get a 404 so media
   * ids cannot be probed.
   */
  async download(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as AuthenticatedRequest).user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const mediaId = req.params['mediaId'];
      if (typeof mediaId !== 'string' || !mediaId) {
        res.status(400).json({ message: 'Media ID required' });
        return;
      }

      const message = await messageDB.getMessageByMediaId(mediaId);
      if (
        !message?.media_path ||
        (message.sender_id !== userId && message.receiver_id !== userId)
      ) {
        res.status(404).json({ message: 'Media not found' });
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
