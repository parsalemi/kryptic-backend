import knex from '../knex.js';
import type { MediaType } from '../../models/media.model.js';
import type { User, UserRole, UserStatus } from '../../models/user.model.js';

export interface AdminUserRow {
  id: string;
  username: string;
  role: UserRole;
  public_key: string;
  avatar_id: string | null;
  status: UserStatus;
  two_factor_enabled: boolean;
  last_seen_at: Date | string | null;
  created_at: Date | string | null;
  updated_at: Date | string | null;
}

export interface AdminMessageRow {
  id: string;
  sender_id: string;
  sender_username: string | null;
  receiver_id: string;
  receiver_username: string | null;
  content: string;
  session_key: string;
  sender_key: string | null;
  iv: string;
  auth_tag: string;
  media_id: string | null;
  media_type: MediaType | null;
  media_path: string | null;
  media_enc_key: string | null;
  is_read: boolean;
  read_at: Date | string | null;
  is_delivered: boolean;
  delivered_at: Date | string | null;
  is_deleted: boolean;
  deleted_at: Date | string | null;
  created_at: Date | string | null;
  updated_at: Date | string | null;
}

const SAFE_USER_COLUMNS = [
  'id',
  'username',
  'role',
  'public_key',
  'avatar_id',
  'status',
  'two_factor_enabled',
  'last_seen_at',
  'created_at',
  'updated_at',
] as const;

/** Escape `%`, `_` and `\` so user input is matched literally by ILIKE. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function usersQuery(search: string) {
  const query = knex('users').select(...SAFE_USER_COLUMNS);
  if (search) {
    query.whereRaw('username ILIKE ?', [`%${escapeLike(search)}%`]);
  }
  return query;
}

/**
 * One page of users, newest first. `search` is matched server-side against the
 * whole table, so it is not limited to the accounts already on screen.
 */
function listUsers(search: string, limit: number, offset: number): Promise<AdminUserRow[]> {
  return usersQuery(search).orderBy('created_at', 'desc').limit(limit).offset(offset);
}

async function countUsers(search: string): Promise<number> {
  const query = knex('users').count('* as count');
  if (search) {
    query.whereRaw('username ILIKE ?', [`%${escapeLike(search)}%`]);
  }
  const row = (await query.first()) as { count?: string | number } | undefined;
  return Number(row?.count ?? 0);
}

function getUserForAdmin(userId: string): Promise<AdminUserRow | undefined> {
  return knex('users').select(...SAFE_USER_COLUMNS).where('id', userId).first();
}

function insertUser(user: User): Promise<void> {
  return knex('users').insert(user);
}

function updateUser(
  userId: string,
  updates: Partial<
    Pick<
      User,
      | 'username'
      | 'password'
      | 'public_key'
      | 'role'
      | 'token_version'
      | 'two_factor_enabled'
      | 'two_factor_secret'
    >
  >,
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

/**
 * Keep exactly one super admin: the account named in ADMIN_USERNAME. Any
 * other account left with the role (for example after ADMIN_USERNAME changes)
 * is demoted to a regular admin.
 */
function demoteSuperAdminsExcept(userId: string): Promise<number> {
  return knex('users')
    .where('role', 'super_admin')
    .whereNot('id', userId)
    .update({ role: 'admin', updated_at: knex.fn.now() });
}

async function getCounts(): Promise<{
  totalUsers: number;
  adminUsers: number;
  totalMessages: number;
}> {
  const usersResult = (await knex.raw(
    "SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE role IN ('admin', 'super_admin'))::int AS admins FROM users",
  )) as { rows?: Array<{ total?: number; admins?: number }> };
  const usersRow = usersResult.rows?.[0];

  const messagesResult = (await knex.raw(
    'SELECT COUNT(*)::int AS total FROM messages',
  )) as { rows?: Array<{ total?: number }> };
  const messagesRow = messagesResult.rows?.[0];

  return {
    totalUsers: Number(usersRow?.total ?? 0),
    adminUsers: Number(usersRow?.admins ?? 0),
    totalMessages: Number(messagesRow?.total ?? 0),
  };
}

function listMessages(limit: number, offset: number): Promise<AdminMessageRow[]> {
  return knex('messages as m')
    .leftJoin('users as s', 'm.sender_id', 's.id')
    .leftJoin('users as r', 'm.receiver_id', 'r.id')
    .select(
      'm.id',
      'm.sender_id',
      's.username as sender_username',
      'm.receiver_id',
      'r.username as receiver_username',
      'm.content',
      'm.session_key',
      'm.sender_key',
      'm.iv',
      'm.auth_tag',
      'm.media_id',
      'm.media_type',
      'm.media_path',
      'm.media_enc_key',
      'm.is_read',
      'm.read_at',
      'm.is_delivered',
      'm.delivered_at',
      'm.is_deleted',
      'm.deleted_at',
      'm.created_at',
      'm.updated_at',
    )
    .orderBy('m.created_at', 'desc')
    .limit(limit)
    .offset(offset);
}

async function countMessages(): Promise<number> {
  const result = (await knex.raw(
    'SELECT COUNT(*)::int AS total FROM messages',
  )) as { rows?: Array<{ total?: number }> };
  return Number(result.rows?.[0]?.total ?? 0);
}

export default {
  listUsers,
  countUsers,
  getUserForAdmin,
  insertUser,
  updateUser,
  getMediaPathsForUser,
  deleteUser,
  demoteSuperAdminsExcept,
  getCounts,
  listMessages,
  countMessages,
};
