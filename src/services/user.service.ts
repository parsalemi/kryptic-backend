import { User, UserCreateDTO } from '../models/user.model.js';
import userDB from '../db/queries/user.queries.js';
import { generateId, omit } from '../utils/helpers.js';
import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 10;

export interface ProfileUpdateDTO {
  username?: string;
  email?: string;
  password?: string;
  public_key?: string;
}

export class UserService {
  /**
   * Get a user's public profile (without password) by id. O(1) PK lookup.
   */
  async getUserProfile(userId: string): Promise<Omit<User, 'password'> | null> {
    const user = await userDB.getUserById(userId);
    if (!user) {
      return null;
    }
    return omit(user, ['password']);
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
   * Get a user's public profile by ID (excluding password). O(1) PK lookup.
   */
  async getUserProfileById(userId: string): Promise<Omit<User, 'password'> | null> {
    return this.getUserProfile(userId);
  }

  /**
   * Look up a user by exact username. O(1) indexed lookup on username (unique index).
   * Returns null if not found or if it's the current user.
   */
  async findUserByUsername(
    username: string,
    currentUserId: string,
  ): Promise<User | null> {
    const user = await userDB.getUserByUsername(username);
    if (!user || user.id === currentUserId) {
      return null;
    }
    return user;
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
   * Username and email must remain unique; password is hashed when supplied.
   */
  async updateProfile(
    userId: string,
    updates: ProfileUpdateDTO,
  ): Promise<Omit<User, 'password'> | null> {
    const user = await userDB.getUserById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    const patch: Partial<Pick<User, 'username' | 'email' | 'password' | 'public_key'>> = {};

    if (updates.username && updates.username !== user.username) {
      const existing = await userDB.getUserByUsername(updates.username);
      if (existing && existing.id !== userId) {
        throw new Error('Username already taken');
      }
      patch.username = updates.username;
    }

    if (updates.email && updates.email !== user.email) {
      const existing = await userDB.getUserByEmail(updates.email);
      if (existing && existing.id !== userId) {
        throw new Error('User with this email already exists');
      }
      patch.email = updates.email;
    }

    if (updates.password) {
      patch.password = await bcrypt.hash(updates.password, SALT_ROUNDS);
    }

    // Used to backfill accounts created before the client uploaded a key.
    if (updates.public_key && updates.public_key !== user.public_key) {
      patch.public_key = updates.public_key;
    }

    if (Object.keys(patch).length > 0) {
      await userDB.updateProfile(userId, patch);
    }

    return this.getUserProfile(userId);
  }

  /**
   * Create a new user record.
   */
  async createUser(data: UserCreateDTO): Promise<string> {
    const existing = await userDB.getUserByEmail(data.email);
    if (existing) {
      throw new Error('User with this email already exists');
    }

    const existingUsername = await userDB.getUserByUsername(data.username);
    if (existingUsername) {
      throw new Error('Username already taken');
    }

    const userId = generateId();
    await userDB.registerUser({
      id: userId,
      ...data,
      status: 'online',
      last_seen_at: new Date(),
      created_at: new Date(),
      updated_at: new Date(),
    });

    return userId;
  }
}

export const userService = new UserService();
