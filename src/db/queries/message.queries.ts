import { Message, MessageCreateDTO, MessageQueryFilters } from '../../models/message.model.js';
import knex from '../knex.js';

const MESSAGE_READ_RETENTION_MINUTES = 30;
const MESSAGE_UNREAD_RETENTION_DAYS = 7;

function getMessageById(messageId: string): Promise<Message | undefined> {
  return knex('messages').where('id', messageId).where('is_deleted', false).first();
}

function getMessageByMediaId(mediaId: string): Promise<Message | undefined> {
  return knex('messages')
    .where('media_id', mediaId)
    .where('is_deleted', false)
    .first();
}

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

function getRecentMessagesForUser(userId: string, limit = 200): Promise<Message[]> {
  return knex('messages')
    .where('is_deleted', false)
    .where(function () {
      this.where('sender_id', userId).orWhere('receiver_id', userId);
    })
    .orderBy('created_at', 'desc')
    .limit(limit);
}

function getUnreadMessages(userId: string): Promise<Message[]> {
  return knex('messages')
    .where('receiver_id', userId)
    .where('is_read', false)
    .where('is_deleted', false)
    .orderBy('created_at', 'asc');
}

function getMessagesByIds(ids: string[]): Promise<Message[]> {
  if (ids.length === 0) {
    return Promise.resolve([]);
  }
  return knex('messages').whereIn('id', ids);
}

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

function purgeExpiredMessages(): Promise<number> {
  return expiredMessagesQuery().del();
}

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

function getAllMediaPaths(): Promise<string[]> {
  return knex('messages')
    .distinct('media_path')
    .whereNotNull('media_path')
    .then((rows: Array<{ media_path: string | null }>) =>
      rows
        .map((row) => row.media_path)
        .filter((mediaPath): mediaPath is string => !!mediaPath),
    );
}

function hardDeleteMessage(messageId: string): Promise<number> {
  return knex('messages').where('id', messageId).del();
}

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
  getAllMediaPaths,
  hardDeleteMessage,
  createMessage,
};
