import type { AvatarId } from '../configs/avatars.js';

export type UserStatus = 'online' | 'offline' | 'away' | 'busy';

/**
 * Account roles.
 *
 * - `user`: regular chat account.
 * - `admin`: can open the admin panel and manage users, public keys and
 *   encrypted messages, but cannot add or remove other admins.
 * - `super_admin`: the single account configured through `ADMIN_USERNAME`; it
 *   can additionally promote/demote admins and delete admin accounts.
 */
export type UserRole = 'user' | 'admin' | 'super_admin';

export const USER_ROLES = ['user', 'admin', 'super_admin'] as const satisfies readonly UserRole[];

export function isUserRole(value: unknown): value is UserRole {
  return value === 'user' || value === 'admin' || value === 'super_admin';
}

/** True for both admin tiers (panel access), false for regular users. */
export function isAdminRole(role: UserRole | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin';
}

export interface User {
  id: string;
  username: string;
  password: string;
  public_key: string;
  role: UserRole;
  /** Bumped on a password reset to invalidate previously issued tokens. */
  token_version: number;
  two_factor_enabled?: boolean;
  two_factor_secret?: string | null;
  avatar_id?: AvatarId | null;
  status: UserStatus;
  last_seen_at: Date;
  created_at: Date;
  updated_at: Date;
}

export interface UserCreateDTO {
  username: string;
  password: string;
  public_key: string;
}

export interface UserLoginDTO {
  username: string;
  password: string;
}

/**
 * Fields that are safe to show on another user's profile page.
 *
 * Deliberately excludes the password hash, TOTP secret, token version, last
 * seen timestamp and any contact details. Only presence and the public key are
 * shared.
 */
export interface PublicProfileDTO {
  id: string;
  username: string;
  public_key: string;
  avatar_id: AvatarId | null;
  status: UserStatus;
  created_at: string;
}

/** The authenticated user's own profile. Adds their security settings. */
export interface SelfProfileDTO extends PublicProfileDTO {
  two_factor_enabled: boolean;
  role: UserRole;
}

/** Public fields returned for an authenticated user. */
export interface AuthUserDTO {
  id: string;
  username: string;
  public_key: string;
  avatar_id: AvatarId | null;
  role: UserRole;
  status: UserStatus;
  two_factor_enabled: boolean;
}
