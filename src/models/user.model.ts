export interface User {
  id: string;
  username: string;
  password: string;
  public_key: string;
  /** Bumped on a password reset to invalidate previously issued tokens. */
  token_version: number;
  two_factor_enabled?: boolean;
  two_factor_secret?: string | null;
  avatar_url?: string | undefined;
  status: 'online' | 'offline' | 'away' | 'busy';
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

/** Public fields returned for an authenticated user. */
export interface AuthUserDTO {
  id: string;
  username: string;
  public_key: string;
  avatar_url: string;
  status: 'online' | 'offline' | 'away' | 'busy';
  two_factor_enabled: boolean;
}
