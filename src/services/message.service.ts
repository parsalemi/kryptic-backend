import { EncryptionService } from '../encryption.service.js';
import { Message, MessageCreateDTO, MessageMarkReadDTO } from '../models/message.model.js';
import messageDB from '../db/queries/message.queries.js';
import userDB from '../db/queries/user.queries.js';
import { MediaService } from './media.service.js';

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
  ): Promise<Message> {
    const { receiver_id: receiverId } = dto;

    // Verify recipient exists and has a public key (needed for the client to have encrypted)
    const receiver = await userDB.getUserById(receiverId);
    if (!receiver) {
      throw new Error('Recipient not found');
    }
    if (!receiver.public_key) {
      throw new Error('Recipient has no public key');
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

    return message;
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
   * deletion 30 minutes later via cleanOldMessages().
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
   * Soft-delete messages that have been read for more than 30 minutes.
   * Call this periodically (e.g. via a cron job) to purge old messages.
   */
  async deleteReadMessagesOlderThan30Minutes(): Promise<number> {
    // Capture media paths before the rows are soft-deleted, then remove the
    // encrypted files so expired conversations do not leave attachments behind.
    const mediaPaths = await messageDB.getExpiredMediaPaths();
    const deletedCount = await messageDB.cleanOldMessages();
    await this.deleteMediaFiles(mediaPaths);
    return deletedCount;
  }

  /**
   * Soft-delete a single message by id (recipient or sender can trigger).
   */
  async deleteMessage(messageId: string, userId: string): Promise<void> {
    const message = await messageDB.getMessageById(messageId);
    if (!message) {
      throw new Error('Message not found');
    }
    if (message.sender_id !== userId && message.receiver_id !== userId) {
      throw new Error('Not authorized to delete this message');
    }

    await messageDB.softDeleteMessage(messageId);
    await this.deleteMediaFiles([message.media_path]);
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
