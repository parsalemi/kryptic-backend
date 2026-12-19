import { EncryptionService } from '../encryption.service.js';
import {
  Message,
  MessageCreateDTO,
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
import { MediaService } from './media.service.js';

export interface SendMessageResult {
  message: Message;
  /** Pending resend requests fulfilled by this resent message. */
  resolvedResendRequests: ResendRequestDTO[];
}

export class MessageService {
  private readonly encryption: EncryptionService;
  private readonly media: MediaService;

  constructor() {
    this.encryption = new EncryptionService();
    this.media = new MediaService();
  }

  /**
   * Store a hybrid-encrypted message.
   * The client is responsible for:
   *   - generating an AES session key + IV
   *   - AES-encrypting the content
   *   - RSA-encrypting the session key with the recipient's public key
   * The server only stores ciphertext and never sees plaintext or the raw session key.
   */
  async sendMessage(
    senderId: string,
    dto: Omit<MessageCreateDTO, 'sender_id'>,
  ): Promise<SendMessageResult> {
    const { receiver_id: receiverId } = dto;

    // Verify recipient exists and has a public key (needed for the client to have encrypted)
    const receiver = await userDB.getUserById(receiverId);
    if (!receiver) {
      throw new Error('Recipient not found');
    }
    if (!receiver.public_key) {
      throw new Error('Recipient has no public key');
    }

    // A resend must point at an original message from this sender to the same
    // recipient, otherwise it could be used to fudge resend-request state.
    let resentSource: Message | undefined;
    if (dto.resent_from_message_id) {
      resentSource = await messageDB.getMessageById(dto.resent_from_message_id);
      if (!resentSource) {
        throw new Error('The original message is no longer available to resend');
      }
      if (resentSource.sender_id !== senderId || resentSource.receiver_id !== receiverId) {
        throw new Error('You can only resend your own message to the same recipient');
      }
    }

    // Only the uploader can attach a file, and the path is built by the server
    // from the authenticated sender id — never trusted from the client.
    const claimedMedia =
      dto.media_id !== undefined
        ? this.media.claimOwned(senderId, dto.media_id, dto.media_type)
        : undefined;

    const created = await messageDB.createMessage({
      sender_id: senderId,
      receiver_id: receiverId,
      content: dto.content,
      session_key: dto.session_key,
      ...(dto.sender_key !== undefined && { sender_key: dto.sender_key }),
      ...(resentSource !== undefined && { resent_from_message_id: resentSource.id }),
      iv: dto.iv,
      auth_tag: dto.auth_tag,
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

  /**
   * Fetch messages between two users (encrypted). The client decrypts locally.
   * Uses the (sender_id, receiver_id) composite index — efficient lookup.
   */
  async getMessagesBetweenUsers(
    userId1: string,
    userId2: string,
    limit = 50,
    offset = 0,
  ): Promise<Message[]> {
    return messageDB.getMessagesBetweenUsers(userId1, userId2, { limit, offset });
  }

  /**
   * Latest message per conversation for a user. Used by the conversation list.
   * Bounded scan (most recent 200 messages) reduced in memory so no raw SQL is
   * needed; the result is the newest message for each counterpart.
   */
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

  /**
   * Fetch unread messages for a user (encrypted).
   * Uses the (receiver_id, is_read) composite index.
   */
  async getUnreadMessages(userId: string): Promise<Message[]> {
    return messageDB.getUnreadMessages(userId);
  }

  /**
   * Mark a message as read. After this, the message becomes eligible for
   * permanent deletion 30 minutes later via purgeExpiredMessages().
   * O(1) primary-key update.
   */
  async markMessageAsRead(data: MessageMarkReadDTO): Promise<Message> {
    const { messageId, readerId } = data;

    const message = await messageDB.getMessageById(messageId);
    if (!message) {
      throw new Error('Message not found');
    }
    if (message.receiver_id !== readerId) {
      throw new Error('Only the recipient can mark a message as read');
    }
    if (message.is_read) {
      return message;
    }

    const updated = await messageDB.markMessageAsRead(messageId);
    if (!updated) {
      throw new Error('Failed to mark message as read');
    }

    return updated;
  }

  /**
   * Permanently delete messages that were read more than 30 minutes ago,
   * unread messages older than 7 days, and any leftover soft-deleted rows.
   * Call this periodically (e.g. via a cron job) to purge expired messages.
   */
  async purgeExpiredMessages(): Promise<number> {
    // Capture media paths before the rows are deleted, then remove the
    // encrypted files so expired conversations do not leave attachments behind.
    const mediaPaths = await messageDB.getExpiredMediaPaths();
    const deletedCount = await messageDB.purgeExpiredMessages();
    const stillReferenced = new Set(await messageDB.getActiveMediaPaths(mediaPaths));
    await this.deleteMediaFiles(mediaPaths.filter((mediaPath) => !stillReferenced.has(mediaPath)));
    return deletedCount;
  }

  /**
   * Permanently delete a single message by id (recipient or sender can trigger).
   * Any resend requests for the message are removed by the foreign-key cascade.
   */
  async deleteMessage(messageId: string, userId: string): Promise<void> {
    const message = await messageDB.getMessageById(messageId);
    if (!message) {
      throw new Error('Message not found');
    }
    if (message.sender_id !== userId && message.receiver_id !== userId) {
      throw new Error('Not authorized to delete this message');
    }

    await messageDB.hardDeleteMessage(messageId);
    if (message.media_path) {
      const stillReferenced = await messageDB.getActiveMediaPaths([message.media_path]);
      if (stillReferenced.length === 0) {
        await this.deleteMediaFiles([message.media_path]);
      }
    }
  }

  /* --------------------------- Resend requests --------------------------- */

  /**
   * Ask the sender to re-encrypt a message for the requester's current public
   * key. The requester must be the original recipient and must already have a
   * current public key (so the sender has something to encrypt for).
   */
  async requestResend(messageId: string, requesterId: string): Promise<ResendRequestDTO> {
    const message = await messageDB.getMessageById(messageId);
    if (!message) {
      throw new Error('This message is no longer available to resend');
    }
    if (message.receiver_id !== requesterId) {
      throw new Error('You can only ask to resend messages sent to you');
    }

    const requester = await userDB.getUserById(requesterId);
    if (!requester?.public_key) {
      throw new Error('Generate a new key pair before asking for a resend');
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

  /** Pending requests addressed to the authenticated sender, newest source included. */
  async listPendingResendRequests(senderId: string): Promise<ResendRequestDTO[]> {
    const rows = await resendRequestDB.listPendingForSender(senderId);
    return this.attachSourceMessages(rows, true);
  }

  /** Requests created by the authenticated recipient, used to show status badges. */
  async listRequestedResendRequests(requesterId: string): Promise<ResendRequestDTO[]> {
    const rows = await resendRequestDB.listForRequester(requesterId);
    return this.attachSourceMessages(rows, false);
  }

  /** Sender declines a pending request (it can be asked again later). */
  async dismissResendRequest(requestId: string, senderId: string): Promise<ResendRequestDTO> {
    const existing = await resendRequestDB.getById(requestId);
    if (!existing) {
      throw new Error('Resend request not found');
    }
    if (existing.sender_id !== senderId) {
      throw new Error('Not authorized to update this resend request');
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

  /**
   * Generate a fresh AES session key + IV for the client to use before
   * encrypting a message. Returned as base64 strings.
   */
  generateSessionKeyBundle(): {
    sessionKey: string;
    iv: string;
  } {
    const sessionKey = this.encryption.generateAESKey();
    const iv = this.encryption.generateIV();
    return {
      sessionKey: sessionKey.toString('base64'),
      iv: iv.toString('base64'),
    };
  }
}

export const messageService = new MessageService();
