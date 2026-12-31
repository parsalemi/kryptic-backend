import { Request, Response, NextFunction } from 'express';
import { MessageService } from '../services/message.service.js';
import { MessageMarkReadDTO } from '../models/message.model.js';
import type { MediaType } from '../models/media.model.js';
import { emitToConversation, emitToUser } from '../sockets/emitter.js';
import { sendError } from '../utils/api-error.js';
import { isValidUuid } from '../utils/helpers.js';
import { parsePagination } from '../utils/validators.js';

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

      const body = (req.body ?? {}) as Record<string, unknown>;
      const { message, resolvedResendRequests } = await this.messageService.sendMessage(
        senderId,
        {
          receiver_id: body['receiverId'],
          content: body['content'],
          session_key: body['sessionKey'],
          ...(body['senderKey'] !== undefined && { sender_key: body['senderKey'] }),
          ...(body['resentFromMessageId'] !== undefined && {
            resent_from_message_id: body['resentFromMessageId'],
          }),
          iv: body['iv'],
          auth_tag: body['authTag'],
          ...(body['mediaId'] !== undefined && { media_id: body['mediaId'] }),
          ...(body['mediaType'] !== undefined && {
            media_type: body['mediaType'] as MediaType,
          }),
        },
      );

      const room = [senderId, message.receiver_id].sort().join(':');
      const event = { message, conversationId: room };
      emitToConversation(senderId, message.receiver_id, 'message_received', event);
      emitToUser(message.receiver_id, 'new_message', event);
      for (const request of resolvedResendRequests) {
        const resolvedEvent = { request };
        emitToUser(request.requester_id, 'resend_request_resolved', resolvedEvent);
        emitToUser(request.sender_id, 'resend_request_resolved', resolvedEvent);
      }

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
      if (!isValidUuid(otherUserId)) {
        sendError(res, 400, 'USER_ID_INVALID', 'Invalid user ID');
        return;
      }

      const { limit, offset } = parsePagination(
        req.query['limit'],
        req.query['offset'],
        { limit: 50, offset: 0 },
      );

      const messages = await this.messageService.getMessagesBetweenUsers(
        userId,
        otherUserId,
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
      if (typeof messageId !== 'string' || !messageId) {
        sendError(res, 400, 'MESSAGE_ID_REQUIRED', 'Message ID required');
        return;
      }

      const data: MessageMarkReadDTO = { messageId, readerId };
      const { message, changed } = await this.messageService.markMessageAsRead(data);
      if (changed) {
        emitToUser(message.sender_id, 'message_read', {
          messageId: message.id,
          readerId,
          readAt: message.read_at
            ? new Date(message.read_at).toISOString()
            : new Date().toISOString(),
        });
      }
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
      if (typeof messageId !== 'string' || !messageId) {
        sendError(res, 400, 'MESSAGE_ID_REQUIRED', 'Message ID required');
        return;
      }

      await this.messageService.deleteMessage(messageId, userId);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
}

export const messageController = new MessageController();
