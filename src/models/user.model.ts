import type { AvatarId } from '../configs/avatars.js';

export type UserStatus = 'online' | 'offline' | 'away' | 'busy';

export interface User {
  id: string;
  username: string;
  password: string;
  public_key: string;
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
}

/** Public fields returned for an authenticated user. */
export interface AuthUserDTO {
  id: string;
  username: string;
  public_key: string;
  avatar_id: AvatarId | null;
  status: UserStatus;
  two_factor_enabled: boolean;
}
