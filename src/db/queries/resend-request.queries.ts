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

function listPendingForSender(senderId: string): Promise<ResendRequestRow[]> {
  return baseQuery()
    .where('rr.sender_id', senderId)
    .where('rr.status', 'pending')
    .orderBy('rr.created_at', 'asc');
}

function listForRequester(requesterId: string): Promise<ResendRequestRow[]> {
  return baseQuery()
    .where('rr.requester_id', requesterId)
    .orderBy('rr.created_at', 'desc')
    .limit(200);
}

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
};
