import bcrypt from 'bcryptjs';
import { AvatarId, isAvatarId, toAvatarId } from '../configs/avatars.js';
import {
  PublicProfileDTO,
  SelfProfileDTO,
  User,
  isUserRole,
} from '../models/user.model.js';
import userDB from '../db/queries/user.queries.js';
import sessionDB from '../db/queries/session.queries.js';
import messageDB from '../db/queries/message.queries.js';
import { authEvents } from '../events/auth.events.js';
import { ApiError, isUniqueViolation } from '../utils/api-error.js';
import { normalizePublicKey } from '../utils/public-key.js';
import { mediaService } from './media.service.js';

const SALT_ROUNDS = 12;

export interface ProfileUpdateDTO {
  username?: string;
  password?: string;
  public_key?: string;
  avatar_id?: AvatarId | null;
}

function toIso(value: Date | string | null | undefined): string {
  if (!value) {
    return '';
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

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
  async getSelfProfile(userId: string): Promise<SelfProfileDTO | null> {
    const user = await userDB.getUserById(userId);
    return user ? toSelfProfile(user) : null;
  }

  async getPublicProfile(userId: string): Promise<PublicProfileDTO | null> {
    const user = await userDB.getUserById(userId);
    return user ? toPublicProfile(user) : null;
  }

  async getPublicKey(userId: string): Promise<{ publicKey: string } | null> {
    const user = await userDB.getUserById(userId);
    if (!user) {
      return null;
    }
    return { publicKey: user.public_key };
  }

  async findUserByUsername(
    username: string,
    currentUserId: string,
  ): Promise<PublicProfileDTO | null> {
    const user = await userDB.getUserByUsername(username.trim());
    if (!user || user.id === currentUserId) {
      return null;
    }
    return toPublicProfile(user);
  }

  async updateStatus(
    userId: string,
    status: 'online' | 'offline' | 'busy' | 'away',
  ): Promise<void> {
    const user = await userDB.getUserById(userId);
    if (!user) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
    }
    await userDB.updateStatus(user, status);
  }

  async updateProfile(
    userId: string,
    updates: ProfileUpdateDTO,
  ): Promise<SelfProfileDTO | null> {
    const user = await userDB.getUserById(userId);
    if (!user) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
    }

    const patch: Partial<
      Pick<User, 'username' | 'password' | 'public_key' | 'avatar_id' | 'token_version'>
    > = {};
    let passwordChanged = false;

    const nextUsername = updates.username?.trim();
    if (nextUsername && nextUsername !== user.username) {
      const existing = await userDB.getUserByUsername(nextUsername);
      if (existing && existing.id !== userId) {
        throw new ApiError(409, 'USERNAME_TAKEN', 'Username already taken');
      }
      patch.username = nextUsername;
    }

    if (updates.password) {
      patch.password = await bcrypt.hash(updates.password, SALT_ROUNDS);
      patch.token_version = user.token_version + 1;
      passwordChanged = true;
    }

    if (updates.public_key) {
      const publicKey = normalizePublicKey(updates.public_key);
      if (publicKey !== user.public_key) {
        patch.public_key = publicKey;
      }
    }

    if (updates.avatar_id !== undefined && updates.avatar_id !== user.avatar_id) {
      if (updates.avatar_id !== null && !isAvatarId(updates.avatar_id)) {
        throw new ApiError(400, 'UNKNOWN_AVATAR', 'Unknown avatar');
      }
      patch.avatar_id = updates.avatar_id;
    }

    if (Object.keys(patch).length > 0) {
      try {
        await userDB.updateProfile(userId, patch);
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ApiError(409, 'USERNAME_TAKEN', 'Username already taken');
        }
        throw error;
      }
      if (patch.public_key) {
        console.log(`[users] generated new keys for ${patch.username ?? user.username} (${userId})`);
      }
      if (passwordChanged) {
        try {
          await sessionDB.revokeAllSessionsForUser(userId);
        } catch (error) {
          console.error('[users] failed to revoke sessions after password change:', error);
        }
        authEvents.emitCredentialsChanged(userId);
      }
    }

    return this.getSelfProfile(userId);
  }

  async deleteAccount(userId: string): Promise<void> {
    const user = await userDB.getUserById(userId);
    if (!user) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
    }
    if (user.role === 'super_admin') {
      throw new ApiError(
        400,
        'SUPER_ADMIN_CANNOT_BE_DELETED',
        'The super admin cannot be deleted',
      );
    }

    const mediaPaths = await userDB.getMediaPathsForUser(userId);
    const deleted = await userDB.deleteUser(userId);
    if (deleted === 0) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
    }

    authEvents.emitCredentialsChanged(userId);
    console.log(`[users] deleted ${user.username} (${userId})`);

    const stillReferenced = new Set(await messageDB.getActiveMediaPaths(mediaPaths));
    const unreferencedMedia = mediaPaths.filter((mediaPath) => !stillReferenced.has(mediaPath));
    await Promise.all(
      unreferencedMedia.map(async (mediaPath) => {
        try {
          await mediaService.deleteFile(mediaPath);
        } catch (error) {
          console.error('[users] failed to delete media file:', error);
        }
      }),
    );
    try {
      await mediaService.deleteUserDirectory(userId);
    } catch (error) {
      console.error('[users] failed to delete user media directory:', error);
    }
  }
}

export const userService = new UserService();
