import { Request, Response, NextFunction } from 'express';
import { MessageService } from '../services/message.service.js';
import { MessageMarkReadDTO } from '../models/message.model.js';
import { emitToUser } from '../sockets/emitter.js';
import { sendError } from '../utils/api-error.js';

export class MessageController {
  private readonly messageService: MessageService;

  constructor() {
    this.messageService = new MessageService();
  }

  async sendMessage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const senderId = (req as any).user?.userId;
      if (!senderId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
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
        sendError(res, 400, 'MISSING_REQUIRED_FIELDS', 'Missing required fields');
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

  async getMessagesBetweenUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }

      const { userId: otherUserId } = req.params;
      if (!otherUserId) {
        sendError(res, 400, 'USER_ID_REQUIRED', 'User ID required');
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

  async getConversations(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }

      const messages = await this.messageService.getConversations(userId);
      res.status(200).json({ messages });
    } catch (error) {
      next(error);
    }
  }

  async getUnreadMessages(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }

      const messages = await this.messageService.getUnreadMessages(userId);
      res.status(200).json({ messages });
    } catch (error) {
      next(error);
    }
  }

  async markMessageAsRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const readerId = (req as any).user?.userId;
      if (!readerId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }

      const { messageId } = req.params;
      if (!messageId) {
        sendError(res, 400, 'MESSAGE_ID_REQUIRED', 'Message ID required');
        return;
      }

      const data: MessageMarkReadDTO = { messageId: messageId as string, readerId };
      const message = await this.messageService.markMessageAsRead(data);
      res.status(200).json({ message });
    } catch (error) {
      next(error);
    }
  }

  async dismissResendRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }
      const requestId = req.params['requestId'];
      if (typeof requestId !== 'string' || !requestId) {
        sendError(res, 400, 'RESEND_REQUEST_ID_REQUIRED', 'Resend request ID required');
        return;
      }
      const request = await this.messageService.dismissResendRequest(requestId, userId);
      const event = { request };
      emitToUser(request.requester_id, 'resend_request_resolved', event);
      emitToUser(request.sender_id, 'resend_request_resolved', event);
      res.status(200).json({ request });
    } catch (error) {
      next(error);
    }
  }

  async getResendRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }
      const requests = await this.messageService.listPendingResendRequests(userId);
      res.status(200).json({ requests });
    } catch (error) {
      next(error);
    }
  }

  async getRequestedResendRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }
      const requests = await this.messageService.listRequestedResendRequests(userId);
      res.status(200).json({ requests });
    } catch (error) {
      next(error);
    }
  }

  async requestResend(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }
      const messageId = req.params['messageId'];
      if (typeof messageId !== 'string' || !messageId) {
        sendError(res, 400, 'MESSAGE_ID_REQUIRED', 'Message ID required');
        return;
      }
      const request = await this.messageService.requestResend(messageId, userId);
      emitToUser(request.sender_id, 'resend_requested', { request });
      res.status(201).json({ request });
    } catch (error) {
      next(error);
    }
  }

  async deleteMessage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }

      const { messageId } = req.params;
      if (!messageId) {
        sendError(res, 400, 'MESSAGE_ID_REQUIRED', 'Message ID required');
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
