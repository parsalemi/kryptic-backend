import { Message, MessageCreateDTO, MessageQueryFilters } from '../../models/message.model.js';
import knex from '../knex.js';

const MESSAGE_DELETE_AFTER_MINUTES = 30;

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

/** Fetch specific messages (including soft-deleted rows for status checks). */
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
 * Indexed cleanup: marks as soft-deleted any read message older than 30 minutes.
 * Uses the (is_read, read_at, is_deleted) partial index. No raw SQL — the cutoff
 * is computed in JavaScript and bound as a parameter. Messages with a pending
 * resend request are kept so the sender still has something to resend.
 */
function cleanOldMessages(): Promise<number> {
  const cutoff = new Date(Date.now() - MESSAGE_DELETE_AFTER_MINUTES * 60 * 1000);
  return knex('messages')
    .where('is_read', true)
    .where('read_at', '<', cutoff)
    .where('is_deleted', false)
    .whereNotExists(
      knex('resend_requests')
        .select(knex.raw('1'))
        .whereRaw('resend_requests.message_id = messages.id')
        .where('resend_requests.status', 'pending'),
    )
    .update({
      is_deleted: true,
      deleted_at: knex.fn.now(),
      updated_at: knex.fn.now(),
    });
}

/**
 * Media paths belonging to messages the cleanup job is about to soft-delete.
 * Collected before the update so the files can be unlinked afterwards.
 */
function getExpiredMediaPaths(): Promise<string[]> {
  const cutoff = new Date(Date.now() - MESSAGE_DELETE_AFTER_MINUTES * 60 * 1000);
  return knex('messages')
    .select('media_path')
    .where('is_read', true)
    .where('read_at', '<', cutoff)
    .where('is_deleted', false)
    .whereNotNull('media_path')
    .whereNotExists(
      knex('resend_requests')
        .select(knex.raw('1'))
        .whereRaw('resend_requests.message_id = messages.id')
        .where('resend_requests.status', 'pending'),
    )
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
 * O(1): soft-delete a single message by id.
 */
function softDeleteMessage(messageId: string): Promise<number> {
  return knex('messages')
    .where('id', messageId)
    .where('is_deleted', false)
    .update({
      is_deleted: true,
      deleted_at: knex.fn.now(),
      updated_at: knex.fn.now(),
    });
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
  cleanOldMessages,
  getExpiredMediaPaths,
  getActiveMediaPaths,
  softDeleteMessage,
  createMessage,
};
