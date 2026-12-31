import { Session } from '../../models/session.model.js';
import knex from '../knex.js';

function isSessionExistsAndValid(refreshToken: string) {
  return knex('sessions')
    .where('refresh_token', refreshToken)
    .where('is_revoked', false)
    .where('expires_at', '>', knex.fn.now())
    .first();
}

function insertSession(session: Session) {
  return knex('sessions').insert(session);
}

function revokeSession(refreshToken: string) {
  return knex('sessions')
    .where('refresh_token', refreshToken)
    .update({
      is_revoked: true,
      updated_at: knex.fn.now(),
    });
}

function revokeAllSessionsForUser(userId: string) {
  return knex('sessions')
    .where('user_id', userId)
    .where('is_revoked', false)
    .update({
      is_revoked: true,
      updated_at: knex.fn.now(),
    });
}

export default {
  insertSession,
  isSessionExistsAndValid,
  revokeSession,
  revokeAllSessionsForUser,
};
