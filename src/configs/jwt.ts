import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import type { UserRole } from '../models/user.model.js';

dotenv.config({path: `.env.${process.env['NODE_ENV']}`});

const JWT_SECRET = process.env['JWT_SECRET'] || '';
const JWT_RESRESH_SECRET = process.env['JWT_REFRESH_SECRET'] || '';
const JWT_EXPIRES_IN: jwt.SignOptions['expiresIn'] = (process.env['JWT_EXPIRES_IN'] || '7d') as jwt.SignOptions['expiresIn'];
const JWT_REFRESH_EXPIRES_IN: jwt.SignOptions['expiresIn'] = (process.env['JWT_REFRESH_EXPIRES_IN'] || '30d') as jwt.SignOptions['expiresIn'];

/**
 * Two-step login tokens are signed with a different secret than access tokens,
 * so a challenge token can never be accepted by the normal auth middleware.
 */
const JWT_2FA_SECRET =
  process.env['JWT_2FA_SECRET'] || `${JWT_SECRET}:two-factor`;

const TWO_FACTOR_EXPIRES_IN = '10m';

/**
 * Password-reset tokens are signed with their own secret and are only valid for
 * the single recovery code that was verified.
 */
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
  /** Informational claim; admin routes re-check the role from the database. */
  role: UserRole;
  /** Must match `users.token_version` or the token is rejected. */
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

export class JWTService {
  static generateTokens(payload: TokenPayload): TokenResponse {
    const accessToken = jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN || '7d' });
    const refreshPayload: RefreshTokenPayload = {
      userId: payload.userId,
      tokenVersion: payload.tokenVersion,
    };
    const refreshToken = jwt.sign(
      refreshPayload,
      JWT_RESRESH_SECRET,
      { expiresIn: JWT_REFRESH_EXPIRES_IN || '30d' }
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: 7 * 24 * 60 * 60
    };
  }

  static verifyAccessToken(token: string): TokenPayload {
    try {
      return jwt.verify(token, JWT_SECRET) as TokenPayload;
    } catch (error) {
      throw new Error('Invalid or expired access token');
    }
  }

  static verifyRefreshToken(token: string): RefreshTokenPayload {
    try {
      return jwt.verify(token, JWT_RESRESH_SECRET) as RefreshTokenPayload;
    } catch (error) {
      throw new Error('Invalid or expired refresh token');
    }
  }

  static decodeToken(token: string): TokenPayload | null {
    try {
      return jwt.decode(token) as TokenPayload;
    } catch (error) {
      return null;
    }
  }

  static generateTwoFactorToken(userId: string, purpose: TwoFactorPurpose): string {
    return jwt.sign({ userId, purpose }, JWT_2FA_SECRET, {
      expiresIn: TWO_FACTOR_EXPIRES_IN,
    });
  }

  /** Returns the user id when the token is valid for the expected step. */
  static verifyTwoFactorToken(token: string, purpose: TwoFactorPurpose): string {
    try {
      const payload = jwt.verify(token, JWT_2FA_SECRET) as TwoFactorTokenPayload;
      if (payload.purpose !== purpose || !payload.userId) {
        throw new Error('wrong purpose');
      }
      return payload.userId;
    } catch (error) {
      throw new Error('Invalid or expired verification session');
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
    });
  }

  static verifyPasswordResetToken(token: string): { userId: string; codeId: string } {
    try {
      const payload = jwt.verify(token, JWT_RESET_SECRET) as PasswordResetTokenPayload;
      if (payload.purpose !== 'password-reset' || !payload.userId || !payload.codeId) {
        throw new Error('wrong purpose');
      }
      return { userId: payload.userId, codeId: payload.codeId };
    } catch (error) {
      throw new Error('Invalid or expired reset session');
    }
  }
}
