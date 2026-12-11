import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';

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

export type TwoFactorPurpose = '2fa-login' | '2fa-setup';

interface TwoFactorTokenPayload {
  userId: string;
  purpose: TwoFactorPurpose;
}

export interface TokenPayload {
  userId: string;
  username: string;
}

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export class JWTService {
  static generateTokens(payload: TokenPayload): TokenResponse {
    const accessToken = jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN || '7d' });
    const refreshToken = jwt.sign(
      { userId: payload.userId },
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

  static verifyRefreshToken(token: string): { userId: string} {
    try {
      return jwt.verify(token, JWT_RESRESH_SECRET) as { userId: string };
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
}
