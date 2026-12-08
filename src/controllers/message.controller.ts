import { Request, Response, NextFunction } from 'express';
import { MessageService } from '../services/message.service.js';
import { MessageMarkReadDTO } from '../models/message.model.js';

export class MessageController {
  private readonly messageService: MessageService;

  constructor() {
    this.messageService = new MessageService();
  }

  /**
   * POST /messages
   * Body: { receiverId, content (base64 ciphertext), sessionKey (base64 RSA-encrypted),
   *         iv (base64), authTag (base64), mediaId?, mediaType?, mediaPath?, mediaEncKey? }
   */
  async sendMessage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const senderId = (req as any).user?.userId;
      if (!senderId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const {
        receiverId,
        content,
        sessionKey,
        senderKey,
        iv,
        authTag,
        mediaId,
        mediaType,
        mediaPath,
        mediaEncKey,
      } = req.body;

      if (!receiverId || !content || !sessionKey || !iv || !authTag) {
        res.status(400).json({
          message: 'Missing required fields: receiverId, content, sessionKey, iv, authTag',
        });
        return;
      }

      const message = await this.messageService.sendMessage(senderId, {
        receiver_id: receiverId,
        content,
        session_key: sessionKey,
        ...(senderKey !== undefined && { sender_key: senderKey }),
        iv,
        auth_tag: authTag,
        media_id: mediaId,
        media_type: mediaType,
        media_path: mediaPath,
        media_enc_key: mediaEncKey,
      });

      res.status(201).json({ message });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /messages/:userId
   * Query: ?limit=50&offset=0
   */
  async getMessagesBetweenUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const { userId: otherUserId } = req.params;
      if (!otherUserId) {
        res.status(400).json({ message: 'User ID required' });
        return;
      }

      const limit = parseInt((req.query['limit'] as string) || '50', 10);
      const offset = parseInt((req.query['offset'] as string) || '0', 10);

      const messages = await this.messageService.getMessagesBetweenUsers(
        userId,
        otherUserId as string,
        limit,
        offset,
      );

      res.status(200).json({ messages });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /messages/conversations
   * Latest message per conversation for the authenticated user.
   */
  async getConversations(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const messages = await this.messageService.getConversations(userId);
      res.status(200).json({ messages });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /messages/unread
   */
  async getUnreadMessages(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const messages = await this.messageService.getUnreadMessages(userId);
      res.status(200).json({ messages });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /messages/:messageId/read
   */
  async markMessageAsRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const readerId = (req as any).user?.userId;
      if (!readerId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const { messageId } = req.params;
      if (!messageId) {
        res.status(400).json({ message: 'Message ID required' });
        return;
      }

      const data: MessageMarkReadDTO = { messageId: messageId as string, readerId };
      const message = await this.messageService.markMessageAsRead(data);
      res.status(200).json({ message });
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /messages/:messageId
   */
  async deleteMessage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const { messageId } = req.params;
      if (!messageId) {
        res.status(400).json({ message: 'Message ID required' });
        return;
      }

      await this.messageService.deleteMessage(messageId as string, userId);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
}

export const messageController = new MessageController();
