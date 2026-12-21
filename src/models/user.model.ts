import type { AvatarId } from '../configs/avatars.js';

export type UserStatus = 'online' | 'offline' | 'away' | 'busy';

export type UserRole = 'user' | 'admin' | 'super_admin';

export const USER_ROLES = ['user', 'admin', 'super_admin'] as const satisfies readonly UserRole[];

export function isUserRole(value: unknown): value is UserRole {
  return value === 'user' || value === 'admin' || value === 'super_admin';
}

export function isAdminRole(role: UserRole | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin';
}

export interface User {
  id: string;
  username: string;
  password: string;
  public_key: string;
  role: UserRole;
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

export interface PublicProfileDTO {
  id: string;
  username: string;
  public_key: string;
  avatar_id: AvatarId | null;
  status: UserStatus;
  created_at: string;
}

export interface SelfProfileDTO extends PublicProfileDTO {
  two_factor_enabled: boolean;
  role: UserRole;
}

export interface AuthUserDTO {
  id: string;
  username: string;
  public_key: string;
  avatar_id: AvatarId | null;
  role: UserRole;
  status: UserStatus;
  two_factor_enabled: boolean;
}
