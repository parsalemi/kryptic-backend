import knex from '../knex.js';
import type { ResendRequestRow, ResendRequestStatus } from '../../models/message.model.js';

function baseQuery() {
  return knex('resend_requests as rr')
    .leftJoin('users as ru', 'ru.id', 'rr.requester_id')
    .select('rr.*', 'ru.username as requester_username');
}

function getById(id: string): Promise<ResendRequestRow | undefined> {
  return baseQuery().where('rr.id', id).first();
}

/** Pending requests waiting for a sender to resend, oldest first. */
function listPendingForSender(senderId: string): Promise<ResendRequestRow[]> {
  return baseQuery()
    .where('rr.sender_id', senderId)
    .where('rr.status', 'pending')
    .orderBy('rr.created_at', 'asc');
}

/** Requests created by a recipient (for request-state badges in the UI). */
function listForRequester(requesterId: string): Promise<ResendRequestRow[]> {
  return baseQuery()
    .where('rr.requester_id', requesterId)
    .orderBy('rr.created_at', 'desc')
    .limit(200);
}

/**
 * Create a pending request, or re-open a dismissed/sent one for the same
 * message and requester. One row per (message, requester) keeps duplicate
 * tabs/clicks idempotent.
 */
async function upsertPending(input: {
  message_id: string;
  requester_id: string;
  sender_id: string;
}): Promise<ResendRequestRow | undefined> {
  const inserted = await knex('resend_requests')
    .insert({
      message_id: input.message_id,
      requester_id: input.requester_id,
      sender_id: input.sender_id,
      status: 'pending',
    })
    .onConflict(['message_id', 'requester_id'])
    .merge({
      sender_id: input.sender_id,
      status: 'pending',
      resolved_at: null,
      updated_at: knex.fn.now(),
    })
    .returning('id');
  const id = (inserted[0] as { id?: string } | undefined)?.id;
  return id ? getById(id) : undefined;
}

async function markDismissed(
  requestId: string,
  senderId: string,
): Promise<ResendRequestRow | undefined> {
  const updated = await knex('resend_requests')
    .where('id', requestId)
    .where('sender_id', senderId)
    .where('status', 'pending')
    .update({
      status: 'dismissed',
      resolved_at: knex.fn.now(),
      updated_at: knex.fn.now(),
    })
    .returning('id');
  const id = (updated[0] as { id?: string } | undefined)?.id;
  return id ? getById(id) : undefined;
}

/** Mark every pending request for a resent source message as fulfilled. */
function markSentForMessage(
  messageId: string,
  senderId: string,
): Promise<ResendRequestRow[]> {
  return knex('resend_requests')
    .where('message_id', messageId)
    .where('sender_id', senderId)
    .where('status', 'pending')
    .update({
      status: 'sent',
      resolved_at: knex.fn.now(),
      updated_at: knex.fn.now(),
    })
    .returning('*');
}

/** Close pending requests when the source message is deleted by a user. */
function dismissForMessage(messageId: string): Promise<number> {
  return knex('resend_requests')
    .where('message_id', messageId)
    .where('status', 'pending')
    .update({
      status: 'dismissed',
      resolved_at: knex.fn.now(),
      updated_at: knex.fn.now(),
    });
}

function normalizeStatus(status: string): ResendRequestStatus {
  if (status === 'sent' || status === 'dismissed') {
    return status;
  }
  return 'pending';
}

export { normalizeStatus as normalizeResendRequestStatus };

export default {
  getById,
  listPendingForSender,
  listForRequester,
  upsertPending,
  markDismissed,
  markSentForMessage,
  dismissForMessage,
};
