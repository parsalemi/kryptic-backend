import bcrypt from 'bcryptjs';
import {
  AvatarId,
  DEFAULT_AVATAR_ID,
  isAvatarId,
  toAvatarId,
} from '../configs/avatars.js';
import {
  PublicProfileDTO,
  SelfProfileDTO,
  User,
  UserCreateDTO,
  isUserRole,
} from '../models/user.model.js';
import userDB from '../db/queries/user.queries.js';
import { generateId } from '../utils/helpers.js';

const SALT_ROUNDS = 10;

export interface ProfileUpdateDTO {
  username?: string;
  password?: string;
  public_key?: string;
  /** `null` clears the avatar and restores the initials fallback. */
  avatar_id?: AvatarId | null;
}

function toIso(value: Date | string | null | undefined): string {
  if (!value) {
    return '';
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

/**
 * Map a database row to the fields that are safe to expose to another user.
 * Never add private columns (password, TOTP secret, token version) here.
 */
function toPublicProfile(user: User): PublicProfileDTO {
  return {
    id: user.id,
    username: user.username,
    public_key: user.public_key,
    avatar_id: toAvatarId(user.avatar_id),
    status: user.status,
    created_at: toIso(user.created_at),
  };
}

function toSelfProfile(user: User): SelfProfileDTO {
  return {
    ...toPublicProfile(user),
    two_factor_enabled: user.two_factor_enabled === true,
    role: isUserRole(user.role) ? user.role : 'user',
  };
}

export class UserService {
  /**
   * Get the authenticated user's own profile (without private secrets).
   */
  async getSelfProfile(userId: string): Promise<SelfProfileDTO | null> {
    const user = await userDB.getUserById(userId);
    return user ? toSelfProfile(user) : null;
  }

  /**
   * Get another user's public profile by id. O(1) PK lookup.
   */
  async getPublicProfile(userId: string): Promise<PublicProfileDTO | null> {
    const user = await userDB.getUserById(userId);
    return user ? toPublicProfile(user) : null;
  }

  /**
   * Get a user's public key by id (needed for client-side RSA encryption).
   * O(1) PK lookup.
   */
  async getPublicKey(userId: string): Promise<{ publicKey: string } | null> {
    const user = await userDB.getUserById(userId);
    if (!user) {
      return null;
    }
    return { publicKey: user.public_key };
  }

  /**
   * Look up a user by exact username. O(1) indexed lookup on username (unique index).
   * Returns null if not found or if it's the current user.
   */
  async findUserByUsername(
    username: string,
    currentUserId: string,
  ): Promise<PublicProfileDTO | null> {
    const user = await userDB.getUserByUsername(username);
    if (!user || user.id === currentUserId) {
      return null;
    }
    return toPublicProfile(user);
  }

  /**
   * Update user status (online/offline/away/busy). O(1) PK update.
   */
  async updateStatus(
    userId: string,
    status: 'online' | 'offline' | 'busy' | 'away',
  ): Promise<void> {
    const user = await userDB.getUserById(userId);
    if (!user) {
      throw new Error('User not found');
    }
    await userDB.updateStatus(user, status);
  }

  /**
   * Update the authenticated user's own profile.
   * Username must remain unique; password is hashed when supplied.
   */
  async updateProfile(
    userId: string,
    updates: ProfileUpdateDTO,
  ): Promise<SelfProfileDTO | null> {
    const user = await userDB.getUserById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    const patch: Partial<
      Pick<User, 'username' | 'password' | 'public_key' | 'avatar_id'>
    > = {};

    if (updates.username && updates.username !== user.username) {
      const existing = await userDB.getUserByUsername(updates.username);
      if (existing && existing.id !== userId) {
        throw new Error('Username already taken');
      }
      patch.username = updates.username;
    }

    if (updates.password) {
      patch.password = await bcrypt.hash(updates.password, SALT_ROUNDS);
    }

    // Used to backfill accounts created before the client uploaded a key.
    if (updates.public_key && updates.public_key !== user.public_key) {
      patch.public_key = updates.public_key;
    }

    if (updates.avatar_id !== undefined && updates.avatar_id !== user.avatar_id) {
      if (updates.avatar_id !== null && !isAvatarId(updates.avatar_id)) {
        throw new Error('Unknown avatar');
      }
      patch.avatar_id = updates.avatar_id;
    }

    if (Object.keys(patch).length > 0) {
      await userDB.updateProfile(userId, patch);
    }

    return this.getSelfProfile(userId);
  }

  /**
   * Create a new user record.
   */
  async createUser(data: UserCreateDTO): Promise<string> {
    const existingUsername = await userDB.getUserByUsername(data.username);
    if (existingUsername) {
      throw new Error('Username already taken');
    }

    const userId = generateId();
    await userDB.registerUser({
      id: userId,
      ...data,
      role: 'user',
      token_version: 0,
      two_factor_enabled: false,
      two_factor_secret: null,
      avatar_id: DEFAULT_AVATAR_ID,
      status: 'online',
      last_seen_at: new Date(),
      created_at: new Date(),
      updated_at: new Date(),
    });

    return userId;
  }
}

export const userService = new UserService();
