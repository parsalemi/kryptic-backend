import { Message, MessageCreateDTO, MessageQueryFilters } from '../../models/message.model.js';
import knex from '../knex.js';

const MESSAGE_READ_RETENTION_MINUTES = 30;
const MESSAGE_UNREAD_RETENTION_DAYS = 7;

/**
 * O(1): primary-key lookup on messages.id (indexed).
 */
function getMessageById(messageId: string): Promise<Message | undefined> {
  return knex('messages').where('id', messageId).where('is_deleted', false).first();
}

/**
 * O(1) lookup once the (media_id) index migration has run.
 * Used to authorize media downloads and to delete files with their message.
 */
function getMessageByMediaId(mediaId: string): Promise<Message | undefined> {
  return knex('messages')
    .where('media_id', mediaId)
    .where('is_deleted', false)
    .first();
}

/**
 * Indexed lookup on (sender_id, receiver_id) composite index.
 * Fetches the most recent messages between two users.
 */
function getMessagesBetweenUsers(
  userId1: string,
  userId2: string,
  filters: MessageQueryFilters = {},
): Promise<Message[]> {
  const limit = filters.limit ?? 50;
  const offset = filters.offset ?? 0;

  return knex('messages')
    .where(function () {
      this.where('sender_id', userId1).andWhere('receiver_id', userId2)
        .orWhere('sender_id', userId2).andWhere('receiver_id', userId1);
    })
    .where('is_deleted', false)
    .orderBy('created_at', 'desc')
    .limit(limit)
    .offset(offset);
}

/**
 * Most recent messages involving a user (either as sender or receiver).
 * Used to build the conversation list: the service keeps the newest message
 * per counterpart. Bounded by `limit` so the query stays cheap.
 */
function getRecentMessagesForUser(userId: string, limit = 200): Promise<Message[]> {
  return knex('messages')
    .where('is_deleted', false)
    .where(function () {
      this.where('sender_id', userId).orWhere('receiver_id', userId);
    })
    .orderBy('created_at', 'desc')
    .limit(limit);
}

/**
 * Indexed lookup on (receiver_id, is_read) composite index.
 * Fetches unread (and not deleted) messages for a user.
 */
function getUnreadMessages(userId: string): Promise<Message[]> {
  return knex('messages')
    .where('receiver_id', userId)
    .where('is_read', false)
    .where('is_deleted', false)
    .orderBy('created_at', 'asc');
}

/** Fetch specific messages by ids. */
function getMessagesByIds(ids: string[]): Promise<Message[]> {
  if (ids.length === 0) {
    return Promise.resolve([]);
  }
  return knex('messages').whereIn('id', ids);
}

/**
 * O(1): primary-key lookup + update. Marks a message as read and stamps read_at.
 */
function markMessageAsRead(messageId: string): Promise<Message | undefined> {
  return knex('messages')
    .where('id', messageId)
    .where('is_deleted', false)
    .update({
      is_read: true,
      read_at: knex.fn.now(),
      updated_at: knex.fn.now(),
    })
    .then(() => getMessageById(messageId));
}

/**
 * Messages eligible for permanent removal: already soft-deleted rows, read
 * messages past the 30-minute read retention, and unread messages older than
 * 7 days. Sources of pending resend requests are always kept.
 */
function expiredMessagesQuery() {
  const readCutoff = new Date(
    Date.now() - MESSAGE_READ_RETENTION_MINUTES * 60 * 1000,
  );
  const unreadCutoff = new Date(
    Date.now() - MESSAGE_UNREAD_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  );

  return knex('messages')
    .where(function () {
      this.where('is_deleted', true)
        .orWhere(function () {
          this.where('is_read', true).andWhere('read_at', '<', readCutoff);
        })
        .orWhere(function () {
          this.where('is_read', false).andWhere('created_at', '<', unreadCutoff);
        });
    })
    .whereNotExists(
      knex('resend_requests')
        .select(knex.raw('1'))
        .whereRaw('resend_requests.message_id = messages.id')
        .where('resend_requests.status', 'pending'),
    );
}

/**
 * Permanently delete expired messages (read after the retention window,
 * unread after 7 days, or already soft-deleted). Returns the row count.
 */
function purgeExpiredMessages(): Promise<number> {
  return expiredMessagesQuery().del();
}

/**
 * Media paths belonging to messages the cleanup job is about to permanently
 * delete. Collected before the delete so the files can be unlinked afterwards.
 */
function getExpiredMediaPaths(): Promise<string[]> {
  return expiredMessagesQuery()
    .whereNotNull('media_path')
    .select('media_path')
    .then((rows: Array<{ media_path: string | null }>) =>
      rows
        .map((row) => row.media_path)
        .filter((mediaPath): mediaPath is string => !!mediaPath),
    );
}

/**
 * Subset of media paths still referenced by a non-deleted message, so deleting
 * an old message never unlinks a file reused by a resent media message.
 */
function getActiveMediaPaths(mediaPaths: string[]): Promise<string[]> {
  if (mediaPaths.length === 0) {
    return Promise.resolve([]);
  }
  return knex('messages')
    .distinct('media_path')
    .whereIn('media_path', mediaPaths)
    .where('is_deleted', false)
    .then((rows: Array<{ media_path: string | null }>) =>
      rows
        .map((row) => row.media_path)
        .filter((mediaPath): mediaPath is string => !!mediaPath),
    );
}

/**
 * O(1): permanently delete a single message by id.
 */
function hardDeleteMessage(messageId: string): Promise<number> {
  return knex('messages').where('id', messageId).del();
}

/**
 * Insert a new message record and return its generated id.
 *
 * PostgreSQL only returns inserted rows when RETURNING is requested, so the
 * `.returning('id')` call is required — without it `created[0]` is undefined
 * and sending fails with "Failed to create message".
 */
function createMessage(message: MessageCreateDTO): Promise<Array<{ id: string }>> {
  return knex('messages').insert(message).returning('id');
}

export default {
  getMessageById,
  getMessageByMediaId,
  getMessagesBetweenUsers,
  getRecentMessagesForUser,
  getUnreadMessages,
  getMessagesByIds,
  markMessageAsRead,
  purgeExpiredMessages,
  getExpiredMediaPaths,
  getActiveMediaPaths,
  hardDeleteMessage,
  createMessage,
};
