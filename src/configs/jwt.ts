import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { UserRole } from '../models/user.model.js';
import { ApiError } from '../utils/api-error.js';
import { loadEnv } from './load-env.js';

loadEnv();

function requiredSecret(name: 'JWT_SECRET' | 'JWT_REFRESH_SECRET'): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} environment variable is required`);
  }
  return value;
}

const JWT_SECRET = requiredSecret('JWT_SECRET');
const JWT_REFRESH_SECRET = requiredSecret('JWT_REFRESH_SECRET');

if (JWT_SECRET === JWT_REFRESH_SECRET) {
  throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be different values');
}

type ExpiresIn = NonNullable<jwt.SignOptions['expiresIn']>;
const JWT_EXPIRES_IN = (process.env['JWT_EXPIRES_IN'] || '7d') as ExpiresIn;
const JWT_REFRESH_EXPIRES_IN = (process.env['JWT_REFRESH_EXPIRES_IN'] || '30d') as ExpiresIn;

const JWT_2FA_SECRET =
  process.env['JWT_2FA_SECRET'] || `${JWT_SECRET}:two-factor`;

const TWO_FACTOR_EXPIRES_IN = '10m';

const JWT_RESET_SECRET =
  process.env['JWT_RESET_SECRET'] || `${JWT_SECRET}:password-reset`;

const PASSWORD_RESET_EXPIRES_IN = '10m';

export type TwoFactorPurpose = '2fa-login' | '2fa-setup';

interface TwoFactorTokenPayload {
  userId: string;
  purpose: TwoFactorPurpose;
}

interface PasswordResetTokenPayload {
  userId: string;
  codeId: string;
  purpose: 'password-reset';
}

export interface TokenPayload {
  userId: string;
  username: string;
  role: UserRole;
  tokenVersion: number;
}

export interface RefreshTokenPayload {
  userId: string;
  tokenVersion: number;
}

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

function signAccessToken(payload: TokenPayload): string {
  return jwt.sign(payload, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
    jwtid: randomUUID(),
  });
}

function tokenExpiry(token: string): Date {
  const decoded = jwt.decode(token);
  if (!decoded || typeof decoded !== 'object' || typeof decoded.exp !== 'number') {
    throw new Error('Failed to determine token expiry');
  }
  return new Date(decoded.exp * 1000);
}

export class JWTService {
  static generateTokens(payload: TokenPayload): TokenResponse {
    const accessToken = signAccessToken(payload);
    const refreshPayload: RefreshTokenPayload = {
      userId: payload.userId,
      tokenVersion: payload.tokenVersion,
    };
    const refreshToken = jwt.sign(refreshPayload, JWT_REFRESH_SECRET, {
      expiresIn: JWT_REFRESH_EXPIRES_IN,
      jwtid: randomUUID(),
    });

    const decodedAccess = jwt.decode(accessToken);
    const expiresIn =
      decodedAccess &&
      typeof decodedAccess === 'object' &&
      typeof decodedAccess.exp === 'number' &&
      typeof decodedAccess.iat === 'number'
        ? decodedAccess.exp - decodedAccess.iat
        : 0;

    return {
      accessToken,
      refreshToken,
      expiresIn,
    };
  }

  static signAccessToken(payload: TokenPayload): string {
    return signAccessToken(payload);
  }

  static getTokenExpiry(token: string): Date {
    return tokenExpiry(token);
  }

  static verifyAccessToken(token: string): TokenPayload {
    try {
      return jwt.verify(token, JWT_SECRET) as TokenPayload;
    } catch {
      throw new ApiError(401, 'INVALID_ACCESS_TOKEN', 'Invalid or expired access token');
    }
  }

  static verifyRefreshToken(token: string): RefreshTokenPayload {
    try {
      return jwt.verify(token, JWT_REFRESH_SECRET) as RefreshTokenPayload;
    } catch {
      throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Invalid or expired refresh token');
    }
  }

  static generateTwoFactorToken(userId: string, purpose: TwoFactorPurpose): string {
    return jwt.sign({ userId, purpose }, JWT_2FA_SECRET, {
      expiresIn: TWO_FACTOR_EXPIRES_IN,
      jwtid: randomUUID(),
    });
  }

  static verifyTwoFactorToken(token: string, purpose: TwoFactorPurpose): string {
    try {
      const payload = jwt.verify(token, JWT_2FA_SECRET) as TwoFactorTokenPayload;
      if (payload.purpose !== purpose || !payload.userId) {
        throw new Error('wrong purpose');
      }
      return payload.userId;
    } catch {
      throw new ApiError(401, 'INVALID_VERIFICATION_SESSION', 'Invalid or expired verification session');
    }
  }

  static generatePasswordResetToken(userId: string, codeId: string): string {
    const payload: PasswordResetTokenPayload = {
      userId,
      codeId,
      purpose: 'password-reset',
    };
    return jwt.sign(payload, JWT_RESET_SECRET, {
      expiresIn: PASSWORD_RESET_EXPIRES_IN,
      jwtid: randomUUID(),
    });
  }

  static verifyPasswordResetToken(token: string): { userId: string; codeId: string } {
    try {
      const payload = jwt.verify(token, JWT_RESET_SECRET) as PasswordResetTokenPayload;
      if (payload.purpose !== 'password-reset' || !payload.userId || !payload.codeId) {
        throw new Error('wrong purpose');
      }
      return { userId: payload.userId, codeId: payload.codeId };
    } catch {
      throw new ApiError(400, 'INVALID_RESET_SESSION', 'Invalid or expired reset session');
    }
  }
}
