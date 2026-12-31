import {
  Message,
  MessageMarkReadDTO,
  ResendRequestDTO,
  ResendRequestRow,
  ResendRequestStatus,
} from '../models/message.model.js';
import messageDB from '../db/queries/message.queries.js';
import resendRequestDB, {
  normalizeResendRequestStatus,
} from '../db/queries/resend-request.queries.js';
import userDB from '../db/queries/user.queries.js';
import { ApiError } from '../utils/api-error.js';
import {
  parsePagination,
  validateSendMessagePayload,
  validateUuidField,
  type MessageSendPayload,
} from '../utils/validators.js';
import { MediaService } from './media.service.js';

export interface SendMessageResult {
  message: Message;
  resolvedResendRequests: ResendRequestDTO[];
}

export interface MarkReadResult {
  message: Message;
  changed: boolean;
}

export class MessageService {
  private readonly media: MediaService;

  constructor() {
    this.media = new MediaService();
  }

  // Stores client-encrypted content; resends must reference the sender's own message
  // for the same recipient and resolve any pending resend request.
  async sendMessage(senderId: string, dto: MessageSendPayload): Promise<SendMessageResult> {
    const validated = validateSendMessagePayload(dto);
    const {
      receiver_id: receiverId,
      content,
      session_key,
      sender_key,
      iv,
      auth_tag,
      resent_from_message_id,
      media_id,
      media_type,
    } = validated;

    const receiver = await userDB.getUserById(receiverId);
    if (!receiver) {
      throw new ApiError(404, 'RECIPIENT_NOT_FOUND', 'Recipient not found');
    }
    if (!receiver.public_key) {
      throw new ApiError(400, 'RECIPIENT_NO_PUBLIC_KEY', 'Recipient has no public key');
    }

    let resentSource: Message | undefined;
    if (resent_from_message_id) {
      resentSource = await messageDB.getMessageById(resent_from_message_id);
      if (!resentSource) {
        throw new ApiError(
          404,
          'ORIGINAL_UNAVAILABLE',
          'The original message is no longer available to resend',
        );
      }
      if (resentSource.sender_id !== senderId || resentSource.receiver_id !== receiverId) {
        throw new ApiError(
          403,
          'RESEND_OWN_ONLY',
          'You can only resend your own message to the same recipient',
        );
      }
    }

    const claimedMedia =
      media_id !== undefined
        ? this.media.claimOwned(senderId, media_id, media_type)
        : undefined;

    const created = await messageDB.createMessage({
      sender_id: senderId,
      receiver_id: receiverId,
      content,
      session_key,
      ...(sender_key !== undefined && { sender_key }),
      ...(resentSource !== undefined && { resent_from_message_id: resentSource.id }),
      iv,
      auth_tag,
      ...(claimedMedia !== undefined && {
        media_id: claimedMedia.id,
        media_type: claimedMedia.type,
        media_path: claimedMedia.relativePath,
      }),
    });

    const messageId = created[0]?.id;
    if (!messageId) {
      throw new Error('Failed to create message');
    }

    const message = await messageDB.getMessageById(messageId);
    if (!message) {
      throw new Error('Failed to create message');
    }

    let resolvedResendRequests: ResendRequestDTO[] = [];
    if (resentSource) {
      const resolved = await resendRequestDB.markSentForMessage(resentSource.id, senderId);
      resolvedResendRequests = resolved.map((row) => this.toResendRequestDto(row));
    }

    return { message, resolvedResendRequests };
  }

  async getMessagesBetweenUsers(
    userId1: string,
    userId2: string,
    limit = 50,
    offset = 0,
  ): Promise<Message[]> {
    const pagination = parsePagination(limit, offset, { limit: 50, offset: 0 });
    return messageDB.getMessagesBetweenUsers(userId1, userId2, pagination);
  }

  async getConversations(userId: string): Promise<Message[]> {
    const messages = await messageDB.getRecentMessagesForUser(userId, 200);
    const seen = new Set<string>();
    const conversations: Message[] = [];

    for (const message of messages) {
      const otherId =
        message.sender_id === userId ? message.receiver_id : message.sender_id;
      if (seen.has(otherId)) {
        continue;
      }
      seen.add(otherId);
      conversations.push(message);
    }

    return conversations;
  }

  async getUnreadMessages(userId: string): Promise<Message[]> {
    return messageDB.getUnreadMessages(userId);
  }

  async markMessageAsRead(data: MessageMarkReadDTO): Promise<MarkReadResult> {
    const messageId = validateUuidField(
      data.messageId,
      'MESSAGE_ID_INVALID',
      'Invalid message ID',
    );
    const readerId = validateUuidField(data.readerId, 'USER_ID_INVALID', 'Invalid user ID');

    const message = await messageDB.getMessageById(messageId);
    if (!message) {
      throw new ApiError(404, 'MESSAGE_NOT_FOUND', 'Message not found');
    }
    if (message.receiver_id !== readerId) {
      throw new ApiError(
        403,
        'ONLY_RECIPIENT_MARK_READ',
        'Only the recipient can mark a message as read',
      );
    }
    if (message.is_read) {
      return { message, changed: false };
    }

    const updated = await messageDB.markMessageAsRead(messageId);
    if (!updated) {
      throw new Error('Failed to mark message as read');
    }

    return { message: updated, changed: true };
  }

  async cleanupOrphanedMedia(maxAgeMs = 24 * 60 * 60 * 1000): Promise<number> {
    const referenced = new Set(await messageDB.getAllMediaPaths());
    return this.media.cleanupOrphanedFiles(referenced, maxAgeMs);
  }

  // Delete expired rows first, then unlink media files no longer referenced by any live message.
  async purgeExpiredMessages(): Promise<number> {
    const mediaPaths = await messageDB.getExpiredMediaPaths();
    const deletedCount = await messageDB.purgeExpiredMessages();
    const stillReferenced = new Set(await messageDB.getActiveMediaPaths(mediaPaths));
    await this.deleteMediaFiles(mediaPaths.filter((mediaPath) => !stillReferenced.has(mediaPath)));
    return deletedCount;
  }

  async deleteMessage(messageId: string, userId: string): Promise<void> {
    validateUuidField(messageId, 'MESSAGE_ID_INVALID', 'Invalid message ID');
    const message = await messageDB.getMessageById(messageId);
    if (!message) {
      throw new ApiError(404, 'MESSAGE_NOT_FOUND', 'Message not found');
    }
    if (message.sender_id !== userId && message.receiver_id !== userId) {
      throw new ApiError(
        403,
        'NOT_AUTHORIZED_DELETE_MESSAGE',
        'Not authorized to delete this message',
      );
    }

    await messageDB.hardDeleteMessage(messageId);
    if (message.media_path) {
      const stillReferenced = await messageDB.getActiveMediaPaths([message.media_path]);
      if (stillReferenced.length === 0) {
        await this.deleteMediaFiles([message.media_path]);
      }
    }
  }

  async requestResend(messageId: string, requesterId: string): Promise<ResendRequestDTO> {
    validateUuidField(messageId, 'MESSAGE_ID_INVALID', 'Invalid message ID');
    const message = await messageDB.getMessageById(messageId);
    if (!message) {
      throw new ApiError(
        404,
        'RESEND_UNAVAILABLE',
        'This message is no longer available to resend',
      );
    }
    if (message.receiver_id !== requesterId) {
      throw new ApiError(
        403,
        'RESEND_OWN_MESSAGES_ONLY',
        'You can only ask to resend messages sent to you',
      );
    }

    const requester = await userDB.getUserById(requesterId);
    if (!requester?.public_key) {
      throw new ApiError(
        400,
        'GENERATE_KEY_BEFORE_RESEND',
        'Generate a new key pair before asking for a resend',
      );
    }

    const row = await resendRequestDB.upsertPending({
      message_id: message.id,
      requester_id: requesterId,
      sender_id: message.sender_id,
    });
    if (!row) {
      throw new Error('Failed to create the resend request');
    }
    return this.toResendRequestDto(row, message);
  }

  async listPendingResendRequests(senderId: string): Promise<ResendRequestDTO[]> {
    const rows = await resendRequestDB.listPendingForSender(senderId);
    return this.attachSourceMessages(rows, true);
  }

  async listRequestedResendRequests(requesterId: string): Promise<ResendRequestDTO[]> {
    const rows = await resendRequestDB.listForRequester(requesterId);
    return this.attachSourceMessages(rows, false);
  }

  async dismissResendRequest(requestId: string, senderId: string): Promise<ResendRequestDTO> {
    validateUuidField(requestId, 'RESEND_REQUEST_ID_INVALID', 'Invalid resend request ID');
    const existing = await resendRequestDB.getById(requestId);
    if (!existing) {
      throw new ApiError(404, 'RESEND_REQUEST_NOT_FOUND', 'Resend request not found');
    }
    if (existing.sender_id !== senderId) {
      throw new ApiError(
        403,
        'NOT_AUTHORIZED_UPDATE_RESEND',
        'Not authorized to update this resend request',
      );
    }

    const row =
      existing.status === 'pending'
        ? ((await resendRequestDB.markDismissed(requestId, senderId)) ?? undefined)
        : await resendRequestDB.getById(requestId);
    if (!row) {
      throw new Error('Failed to update the resend request');
    }
    const message = await messageDB.getMessageById(row.message_id);
    return this.toResendRequestDto(row, message);
  }

  private async attachSourceMessages(
    rows: ResendRequestRow[],
    onlyActiveMessages: boolean,
  ): Promise<ResendRequestDTO[]> {
    const ids = Array.from(new Set(rows.map((row) => row.message_id)));
    const messages = await messageDB.getMessagesByIds(ids);
    const byId = new Map(messages.map((message) => [message.id, message]));
    const result: ResendRequestDTO[] = [];
    for (const row of rows) {
      const message = byId.get(row.message_id);
      if (onlyActiveMessages && (!message || message.is_deleted)) {
        continue;
      }
      result.push(
        this.toResendRequestDto(row, message && !message.is_deleted ? message : undefined),
      );
    }
    return result;
  }

  private toResendRequestDto(row: ResendRequestRow, message?: Message): ResendRequestDTO {
    return {
      id: row.id,
      message_id: row.message_id,
      requester_id: row.requester_id,
      requester_username: row.requester_username ?? null,
      sender_id: row.sender_id,
      status: normalizeResendRequestStatus(row.status) as ResendRequestStatus,
      created_at: row.created_at,
      updated_at: row.updated_at,
      resolved_at: row.resolved_at ?? null,
      ...(message !== undefined && { message }),
    };
  }

  private async deleteMediaFiles(
    mediaPaths: Array<string | null | undefined>,
  ): Promise<void> {
    await Promise.all(
      mediaPaths.map(async (mediaPath) => {
        try {
          await this.media.deleteFile(mediaPath);
        } catch (error) {
          console.error('[media] failed to delete file:', error);
        }
      }),
    );
  }
}

export const messageService = new MessageService();
