import { Request, Response, NextFunction } from 'express';
import { MessageService } from '../services/message.service.js';
import { MessageMarkReadDTO } from '../models/message.model.js';
import { emitToUser } from '../sockets/emitter.js';

function handleResendError(error: unknown, res: Response, next: NextFunction): void {
  const message = error instanceof Error ? error.message : '';
  if (
    message === 'This message is no longer available to resend' ||
    message === 'Message not found' ||
    message === 'Resend request not found'
  ) {
    res.status(404).json({ message });
    return;
  }
  if (
    message.startsWith('You can only') ||
    message.startsWith('Not authorized')
  ) {
    res.status(403).json({ message });
    return;
  }
  if (message.startsWith('Generate a new key pair')) {
    res.status(400).json({ message });
    return;
  }
  next(error);
}

export class MessageController {
  private readonly messageService: MessageService;

  constructor() {
    this.messageService = new MessageService();
  }

  /**
   * POST /messages
   * Body: { receiverId, content (base64 ciphertext), sessionKey (base64 RSA-encrypted),
   *         iv (base64), authTag (base64), mediaId?, mediaType? }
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
        resentFromMessageId,
        iv,
        authTag,
        mediaId,
        mediaType,
      } = req.body;

      if (!receiverId || !content || !sessionKey || !iv || !authTag) {
        res.status(400).json({
          message: 'Missing required fields: receiverId, content, sessionKey, iv, authTag',
        });
        return;
      }

      const { message } = await this.messageService.sendMessage(senderId, {
        receiver_id: receiverId,
        content,
        session_key: sessionKey,
        ...(senderKey !== undefined && { sender_key: senderKey }),
        ...(resentFromMessageId !== undefined && {
          resent_from_message_id: resentFromMessageId,
        }),
        iv,
        auth_tag: authTag,
        ...(mediaId !== undefined && { media_id: mediaId }),
        ...(mediaType !== undefined && { media_type: mediaType }),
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
   * POST /messages/resend-requests/:requestId/dismiss
   * Sender declines a pending request without resending.
   */
  async dismissResendRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }
      const requestId = req.params['requestId'];
      if (typeof requestId !== 'string' || !requestId) {
        res.status(400).json({ message: 'Resend request ID required' });
        return;
      }
      const request = await this.messageService.dismissResendRequest(requestId, userId);
      const event = { request };
      emitToUser(request.requester_id, 'resend_request_resolved', event);
      emitToUser(request.sender_id, 'resend_request_resolved', event);
      res.status(200).json({ request });
    } catch (error) {
      handleResendError(error, res, next);
    }
  }

  /**
   * GET /messages/resend-requests
   * Pending requests waiting for the authenticated sender.
   */
  async getResendRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }
      const requests = await this.messageService.listPendingResendRequests(userId);
      res.status(200).json({ requests });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /messages/resend-requests/requested
   * Requests created by the authenticated recipient (for status badges).
   */
  async getRequestedResendRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }
      const requests = await this.messageService.listRequestedResendRequests(userId);
      res.status(200).json({ requests });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /messages/:messageId/resend-request
   * Recipient asks the sender to re-encrypt this message for their current key.
   */
  async requestResend(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }
      const messageId = req.params['messageId'];
      if (typeof messageId !== 'string' || !messageId) {
        res.status(400).json({ message: 'Message ID required' });
        return;
      }
      const request = await this.messageService.requestResend(messageId, userId);
      emitToUser(request.sender_id, 'resend_requested', { request });
      res.status(201).json({ request });
    } catch (error) {
      handleResendError(error, res, next);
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
