import bcrypt from 'bcryptjs';
import { createPublicKey } from 'node:crypto';
import os from 'node:os';
import { statfs } from 'node:fs/promises';
import { DEFAULT_AVATAR_ID, toAvatarId, type AvatarId } from '../configs/avatars.js';
import type { MediaType } from '../models/media.model.js';
import type { User, UserRole, UserStatus } from '../models/user.model.js';
import adminDB, {
  type AdminMessageRow,
  type AdminUserRow,
} from '../db/queries/admin.queries.js';
import userDB from '../db/queries/user.queries.js';
import knex from '../db/knex.js';
import { generateId } from '../utils/helpers.js';
import { mediaService } from './media.service.js';

const SALT_ROUNDS = 12;

export interface AdminUserDTO {
  id: string;
  username: string;
  role: UserRole;
  public_key: string;
  avatar_id: AvatarId | null;
  status: UserStatus;
  two_factor_enabled: boolean;
  last_seen_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface AdminStatsDTO {
  totalUsers: number;
  adminUsers: number;
  totalMessages: number;
}

export interface AdminMessageDTO {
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
  read_at: string | null;
  is_delivered: boolean;
  delivered_at: string | null;
  is_deleted: boolean;
  deleted_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface AdminSystemStatusDTO {
  status: 'running';
  timestamp: string;
  uptimeSeconds: number;
  database: {
    up: boolean;
    latencyMs: number | null;
  };
  memory: {
    totalBytes: number;
    freeBytes: number;
    usedPercent: number;
    processRssBytes: number;
  };
  cpu: {
    usagePercent: number;
    cores: number;
    loadAverage: number[];
  };
  disk: {
    path: string;
    totalBytes: number;
    usedBytes: number;
    freeBytes: number;
    usedPercent: number;
  } | null;
}

export interface CreateUserInput {
  username: string;
  password: string;
  role: UserRole;
  public_key?: string | undefined;
}

/** The authenticated admin performing the action (role read from the DB). */
export interface AdminActor {
  userId: string;
  role: UserRole;
}

export interface AdminUserPage {
  users: AdminUserDTO[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminMessagePage {
  messages: AdminMessageDTO[];
  total: number;
  limit: number;
  offset: number;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normalizeRole(role: UserRole | string | null | undefined): UserRole {
  if (role === 'super_admin') {
    return 'super_admin';
  }
  return role === 'admin' ? 'admin' : 'user';
}

function toAdminUser(row: AdminUserRow): AdminUserDTO {
  return {
    id: row.id,
    username: row.username,
    role: normalizeRole(row.role),
    public_key: row.public_key,
    avatar_id: toAvatarId(row.avatar_id),
    status: row.status,
    two_factor_enabled: row.two_factor_enabled === true,
    last_seen_at: toIso(row.last_seen_at),
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  };
}

function toAdminMessage(row: AdminMessageRow): AdminMessageDTO {
  return {
    id: row.id,
    sender_id: row.sender_id,
    sender_username: row.sender_username,
    receiver_id: row.receiver_id,
    receiver_username: row.receiver_username,
    content: row.content,
    session_key: row.session_key,
    sender_key: row.sender_key,
    iv: row.iv,
    auth_tag: row.auth_tag,
    media_id: row.media_id,
    media_type: row.media_type,
    media_path: row.media_path,
    media_enc_key: row.media_enc_key,
    is_read: row.is_read,
    read_at: toIso(row.read_at),
    is_delivered: row.is_delivered,
    delivered_at: toIso(row.delivered_at),
    is_deleted: row.is_deleted,
    deleted_at: toIso(row.deleted_at),
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  };
}

/**
 * Admin key imports accept the same SPKI PEM the client generates and uploads.
 * The key is parsed so a typo or a private key pasted by mistake is rejected.
 */
function normalizePublicKey(input: string): string {
  const pem = input.trim().replace(/\r\n/g, '\n');
  const hasPublicKeyFrame =
    /-----BEGIN (RSA )?PUBLIC KEY-----/.test(pem) &&
    /-----END (RSA )?PUBLIC KEY-----/.test(pem);
  if (!hasPublicKeyFrame) {
    throw new Error(
      'Public key must be a PEM public key (-----BEGIN PUBLIC KEY----- ... -----END PUBLIC KEY-----)',
    );
  }

  let publicKey;
  try {
    publicKey = createPublicKey(pem);
  } catch {
    throw new Error('Public key is not a valid PEM key');
  }

  if (publicKey.asymmetricKeyType !== 'rsa') {
    throw new Error('Public key must be an RSA key');
  }

  return pem;
}

function roundPercent(value: number): number {
  return Math.round(value * 10) / 10;
}

interface CpuSnapshot {
  idle: number;
  total: number;
}

function readCpuTimes(): CpuSnapshot {
  return os.cpus().reduce<CpuSnapshot>(
    (acc, cpu) => {
      const times = cpu.times;
      acc.idle += times.idle;
      acc.total += times.user + times.nice + times.sys + times.idle + times.irq;
      return acc;
    },
    { idle: 0, total: 0 },
  );
}

async function getCpuUsagePercent(sampleMs = 150): Promise<number> {
  const start = readCpuTimes();
  await new Promise<void>((resolve) => setTimeout(resolve, sampleMs));
  const end = readCpuTimes();
  const totalDelta = end.total - start.total;
  const idleDelta = end.idle - start.idle;
  if (totalDelta <= 0) {
    return 0;
  }
  return roundPercent(Math.min(100, Math.max(0, (1 - idleDelta / totalDelta) * 100)));
}

export class AdminService {
  async getStats(): Promise<AdminStatsDTO> {
    return adminDB.getCounts();
  }

  async listUsers(search: string, limit: number, offset: number): Promise<AdminUserPage> {
    const term = search.trim();
    const [rows, total] = await Promise.all([
      adminDB.listUsers(term, limit, offset),
      adminDB.countUsers(term),
    ]);
    return {
      users: rows.map(toAdminUser),
      total,
      limit,
      offset,
    };
  }

  async createUser(actor: AdminActor, input: CreateUserInput): Promise<AdminUserDTO> {
    const username = input.username.trim();
    if (username.length < 3 || username.length > 50) {
      throw new Error('Username must be 3-50 characters');
    }
    if (input.password.length < 8) {
      throw new Error('Password must be at least 8 characters');
    }
    if (input.role !== 'user' && input.role !== 'admin') {
      throw new Error('Role must be user or admin');
    }
    if (input.role === 'admin' && actor.role !== 'super_admin') {
      throw new Error('Only the super admin can add admins');
    }

    const existing = await userDB.getUserByUsername(username);
    if (existing) {
      throw new Error('Username already taken');
    }

    const publicKey = input.public_key?.trim()
      ? normalizePublicKey(input.public_key)
      : '';
    const now = new Date();
    const user: User = {
      id: generateId(),
      username,
      password: await bcrypt.hash(input.password, SALT_ROUNDS),
      public_key: publicKey,
      role: input.role,
      token_version: 0,
      two_factor_enabled: false,
      two_factor_secret: null,
      avatar_id: DEFAULT_AVATAR_ID,
      status: 'offline',
      last_seen_at: now,
      created_at: now,
      updated_at: now,
    };

    await adminDB.insertUser(user);
    const created = await adminDB.getUserForAdmin(user.id);
    if (!created) {
      throw new Error('User not found');
    }
    return toAdminUser(created);
  }

  async updatePublicKey(userId: string, publicKeyInput: string): Promise<AdminUserDTO> {
    const user = await adminDB.getUserForAdmin(userId);
    if (!user) {
      throw new Error('User not found');
    }

    const publicKey = normalizePublicKey(publicKeyInput);
    await adminDB.updateUser(userId, { public_key: publicKey });
    const updated = await adminDB.getUserForAdmin(userId);
    if (!updated) {
      throw new Error('User not found');
    }
    return toAdminUser(updated);
  }

  async updateRole(
    actor: AdminActor,
    userId: string,
    role: UserRole,
  ): Promise<AdminUserDTO> {
    if (role !== 'user' && role !== 'admin') {
      throw new Error('Role must be user or admin');
    }
    if (actor.role !== 'super_admin') {
      throw new Error('Only the super admin can change roles');
    }
    if (actor.userId === userId) {
      throw new Error('You cannot change your own role');
    }

    const user = await adminDB.getUserForAdmin(userId);
    if (!user) {
      throw new Error('User not found');
    }
    if (user.role === 'super_admin') {
      throw new Error('The super admin role is managed through ADMIN_USERNAME');
    }

    if (user.role !== role) {
      await adminDB.updateUser(userId, { role });
    }

    const updated = await adminDB.getUserForAdmin(userId);
    if (!updated) {
      throw new Error('User not found');
    }
    return toAdminUser(updated);
  }

  async deleteUser(actor: AdminActor, userId: string): Promise<void> {
    if (actor.userId === userId) {
      throw new Error('You cannot delete your own account');
    }

    const user = await adminDB.getUserForAdmin(userId);
    if (!user) {
      throw new Error('User not found');
    }
    if ((user.role === 'admin' || user.role === 'super_admin') && actor.role !== 'super_admin') {
      throw new Error('Only the super admin can remove admins');
    }
    if (user.role === 'super_admin') {
      throw new Error('The super admin cannot be deleted');
    }

    const mediaPaths = await adminDB.getMediaPathsForUser(userId);
    await adminDB.deleteUser(userId);
    await Promise.all(
      mediaPaths.map(async (mediaPath) => {
        try {
          await mediaService.deleteFile(mediaPath);
        } catch (error) {
          console.error('[admin] failed to delete media file:', error);
        }
      }),
    );
  }

  async listMessages(limit: number, offset: number): Promise<AdminMessagePage> {
    const [rows, total] = await Promise.all([
      adminDB.listMessages(limit, offset),
      adminDB.countMessages(),
    ]);
    return {
      messages: rows.map(toAdminMessage),
      total,
      limit,
      offset,
    };
  }

  async getSystemStatus(): Promise<AdminSystemStatusDTO> {
    const startedAt = Date.now();
    let databaseUp = false;
    try {
      await knex.raw('SELECT 1');
      databaseUp = true;
    } catch {
      databaseUp = false;
    }
    const latencyMs = Date.now() - startedAt;

    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMemPercent = totalMem > 0 ? roundPercent(((totalMem - freeMem) / totalMem) * 100) : 0;

    let disk: AdminSystemStatusDTO['disk'] = null;
    try {
      const fsStats = await statfs(process.cwd());
      const totalBytes = fsStats.blocks * fsStats.bsize;
      const freeBytes = fsStats.bavail * fsStats.bsize;
      const usedBytes = totalBytes - fsStats.bfree * fsStats.bsize;
      disk = {
        path: process.cwd(),
        totalBytes,
        usedBytes,
        freeBytes,
        usedPercent: totalBytes > 0 ? roundPercent((usedBytes / totalBytes) * 100) : 0,
      };
    } catch {
      disk = null;
    }

    return {
      status: 'running',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      database: {
        up: databaseUp,
        latencyMs: databaseUp ? latencyMs : null,
      },
      memory: {
        totalBytes: totalMem,
        freeBytes: freeMem,
        usedPercent: usedMemPercent,
        processRssBytes: process.memoryUsage().rss,
      },
      cpu: {
        usagePercent: await getCpuUsagePercent(),
        cores: os.cpus().length,
        loadAverage: os.loadavg().map((value) => Math.round(value * 100) / 100),
      },
      disk,
    };
  }
}

/**
 * Create or update the super administrator configured through environment variables.
 *
 * - `ADMIN_USERNAME` + `ADMIN_PASSWORD` create the account on first boot.
 * - The account is the single `super_admin`: it can add/remove admins.
 * - Any other account left with `super_admin` (e.g. after changing
 *   `ADMIN_USERNAME`) is demoted to `admin`.
 * - Re-running with a new password updates the hash and invalidates old tokens.
 * - Existing 2FA enrolment is kept, so the admin keeps their authenticator.
 */
export async function ensureBootstrapAdmin(): Promise<void> {
  const username = process.env['ADMIN_USERNAME']?.trim();
  const password = process.env['ADMIN_PASSWORD'];

  if (!username || !password) {
    console.warn(
      '[admin] ADMIN_USERNAME and ADMIN_PASSWORD are not set; skipping admin bootstrap',
    );
    return;
  }
  if (username.length < 3 || username.length > 50) {
    throw new Error('ADMIN_USERNAME must be 3-50 characters');
  }
  if (password.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters');
  }

  const existing = await userDB.getUserByUsername(username);
  if (!existing) {
    const id = generateId();
    await adminDB.insertUser({
      id,
      username,
      password: await bcrypt.hash(password, SALT_ROUNDS),
      public_key: '',
      role: 'super_admin',
      token_version: 0,
      two_factor_enabled: false,
      two_factor_secret: null,
      avatar_id: DEFAULT_AVATAR_ID,
      status: 'offline',
      last_seen_at: new Date(),
      created_at: new Date(),
      updated_at: new Date(),
    });
    const demoted = await adminDB.demoteSuperAdminsExcept(id);
    console.log(`[admin] Created bootstrap super admin account "${username}"`);
    if (demoted > 0) {
      console.log(`[admin] Demoted ${demoted} previous super admin account(s) to admin`);
    }
    return;
  }

  const updates: Partial<
    Pick<User, 'password' | 'role' | 'token_version'>
  > = {};

  if (existing.role !== 'super_admin') {
    updates.role = 'super_admin';
  }

  const passwordMatches = await bcrypt.compare(password, existing.password);
  if (!passwordMatches) {
    updates.password = await bcrypt.hash(password, SALT_ROUNDS);
    updates.token_version = existing.token_version + 1;
  }

  if (Object.keys(updates).length > 0) {
    await adminDB.updateUser(existing.id, updates);
    console.log(`[admin] Updated bootstrap super admin account "${username}"`);
  }

  const demoted = await adminDB.demoteSuperAdminsExcept(existing.id);
  if (demoted > 0) {
    console.log(`[admin] Demoted ${demoted} previous super admin account(s) to admin`);
  }
}

export const adminService = new AdminService();
