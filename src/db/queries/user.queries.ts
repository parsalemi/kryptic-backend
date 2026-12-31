import { User } from '../../models/user.model.js';
import knex from '../knex.js';

function getUserById(id: string): Promise<User | undefined> {
  return knex('users').where('id', id).first();
}

function getUserByUsername(username: string): Promise<User | undefined> {
  return knex('users').where('username', username).first();
}

function registerUser(user: User) {
  return knex('users').insert(user);
}

function updateStatus(
  user: User,
  status: 'online' | 'offline' | 'busy' | 'away',
) {
  return knex('users')
    .where('id', user.id)
    .update({
      status: status,
      last_seen_at: knex.fn.now(),
      updated_at: knex.fn.now(),
    });
}

function updateProfile(
  userId: string,
  updates: Partial<
    Pick<User, 'username' | 'password' | 'public_key' | 'avatar_id' | 'token_version'>
  >,
): Promise<number> {
  return knex('users')
    .where('id', userId)
    .update({
      ...updates,
      updated_at: knex.fn.now(),
    });
}

function updateTwoFactor(
  userId: string,
  updates: Pick<User, 'two_factor_enabled' | 'two_factor_secret'>,
): Promise<number> {
  return knex('users')
    .where('id', userId)
    .update({
      ...updates,
      updated_at: knex.fn.now(),
    });
}

function getMediaPathsForUser(userId: string): Promise<string[]> {
  return knex('messages')
    .select('media_path')
    .where(function () {
      this.where('sender_id', userId).orWhere('receiver_id', userId);
    })
    .whereNotNull('media_path')
    .then((rows: Array<{ media_path: string | null }>) =>
      rows
        .map((row) => row.media_path)
        .filter((mediaPath): mediaPath is string => !!mediaPath),
    );
}

function deleteUser(userId: string): Promise<number> {
  return knex('users').where('id', userId).del();
}

export default {
  getUserById,
  getUserByUsername,
  registerUser,
  updateStatus,
  updateProfile,
  updateTwoFactor,
  getMediaPathsForUser,
  deleteUser,
};
