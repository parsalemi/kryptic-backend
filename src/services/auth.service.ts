import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import jwt from 'jsonwebtoken';
import { DEFAULT_AVATAR_ID, toAvatarId } from '../configs/avatars.js';
import { JWTService, TokenPayload } from '../configs/jwt.js';
import { UserLoginDTO, UserCreateDTO, User, AuthUserDTO, isUserRole } from '../models/user.model.js';
import {
  AuthenticatedResponse,
  EnableTwoFactorResponse,
  LoginResponse,
  PasswordResetChallengeResponse,
  RecoveryCodeStatusResponse,
  RecoveryCodesResponse,
  RegisterResponse,
} from '../models/auth.model.js';
import userDB from '../db/queries/user.queries.js';
import sessionDB from '../db/queries/session.queries.js';
import recoveryDB from '../db/queries/recovery-code.queries.js';
import { twoFactorService } from './two-factor.service.js';
import {
  generateRecoveryCodes,
  hashRecoveryCode,
} from './recovery-code.service.js';
import { authEvents } from '../events/auth.events.js';
import { ApiError, isUniqueViolation } from '../utils/api-error.js';

export class AuthService {
  private readonly SALT_ROUNDS = 12;

  async register(data: UserCreateDTO): Promise<RegisterResponse> {
    const existingUsername = await userDB.getUserByUsername(data.username);
    if (existingUsername) {
      throw new ApiError(409, 'USERNAME_TAKEN', 'Username already taken');
    }

    const passwordHash = await bcrypt.hash(data.password, this.SALT_ROUNDS);
    const setup = await twoFactorService.generateSetup(data.username);
    const userId = uuidv4();

    try {
      await userDB.registerUser({
        id: userId,
        username: data.username,
        password: passwordHash,
        public_key: data.public_key,
        role: 'user',
        token_version: 0,
        two_factor_enabled: false,
        two_factor_secret: setup.secret,
        avatar_id: DEFAULT_AVATAR_ID,
        status: 'online',
        last_seen_at: new Date(),
        created_at: new Date(),
        updated_at: new Date()
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ApiError(409, 'USERNAME_TAKEN', 'Username already taken');
      }
      throw error;
    }

    const user = await userDB.getUserById(userId);
    if(!user) {
      throw new Error('Failed to create user');
    }

    console.log(`[users] created ${user.username} (${user.id})`);

    return {
      user: this.toAuthUser(user),
      two_factor: setup,
      challengeToken: JWTService.generateTwoFactorToken(user.id, '2fa-setup'),
    };
  };

  // If enrolment was never completed, reuse its stored secret so a scanned QR stays valid.
  async login(data: UserLoginDTO): Promise<LoginResponse> {
    const user = await userDB.getUserByUsername(data.username.trim());
    if(!user) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid credentials');
    }

    const isValidPassword = await bcrypt.compare(data.password, user.password);
    if(!isValidPassword) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid credentials');
    }

    if (user.two_factor_enabled) {
      if (!user.two_factor_secret) {
        throw new ApiError(
          400,
          'TWO_FACTOR_NOT_CONFIGURED',
          'Two-factor authentication is not configured for this account',
        );
      }
      return {
        requires_2fa: true,
        challengeToken: JWTService.generateTwoFactorToken(user.id, '2fa-login'),
      };
    }

    const setup = user.two_factor_secret
      ? await twoFactorService.describeSetup(user.username, user.two_factor_secret)
      : await twoFactorService.generateSetup(user.username);

    if (!user.two_factor_secret) {
      await userDB.updateTwoFactor(user.id, {
        two_factor_enabled: false,
        two_factor_secret: setup.secret,
      });
    }

    return {
      requires_2fa_setup: true,
      challengeToken: JWTService.generateTwoFactorToken(user.id, '2fa-setup'),
      two_factor: setup,
      user: this.toAuthUser(user),
    };
  }

  async verifyTwoFactorLogin(
    challengeToken: string,
    code: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<AuthenticatedResponse> {
    const userId = JWTService.verifyTwoFactorToken(challengeToken, '2fa-login');
    const user = await userDB.getUserById(userId);
    if (!user || !user.two_factor_enabled || !user.two_factor_secret) {
      throw new ApiError(
        400,
        'TWO_FACTOR_NOT_CONFIGURED',
        'Two-factor authentication is not configured for this account',
      );
    }

    if (!twoFactorService.verifyToken(code, user.two_factor_secret)) {
      throw new ApiError(401, 'INVALID_TWO_FACTOR_CODE', 'Invalid 2FA code');
    }

    return this.createSession(user, ipAddress, userAgent);
  }

  async enableTwoFactor(
    challengeToken: string,
    code: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<EnableTwoFactorResponse> {
    const userId = JWTService.verifyTwoFactorToken(challengeToken, '2fa-setup');
    const user = await userDB.getUserById(userId);
    if (!user || !user.two_factor_secret) {
      throw new ApiError(
        400,
        'TWO_FACTOR_SETUP_EXPIRED',
        'Two-factor setup has expired. Sign in again to restart it.',
      );
    }

    if (!twoFactorService.verifyToken(code, user.two_factor_secret)) {
      throw new ApiError(401, 'INVALID_TWO_FACTOR_CODE', 'Invalid 2FA code');
    }

    await userDB.updateTwoFactor(user.id, {
      two_factor_enabled: true,
      two_factor_secret: user.two_factor_secret,
    });

    const updated = await userDB.getUserById(user.id);
    if (!updated) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
    }

    const recoveryCodes = await this.replaceRecoveryCodes(updated.id);
    const session = await this.createSession(updated, ipAddress, userAgent);

    return { ...session, recovery_codes: recoveryCodes };
  }

  async getRecoveryCodeStatus(userId: string): Promise<RecoveryCodeStatusResponse> {
    return { remaining: await recoveryDB.countUnused(userId) };
  }

  async regenerateRecoveryCodes(
    userId: string,
    password: string,
  ): Promise<RecoveryCodesResponse> {
    const user = await userDB.getUserById(userId);
    if (!user) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
    }

    const isValidPassword = await bcrypt.compare(password, user.password);
    if (!isValidPassword) {
      throw new ApiError(400, 'INVALID_PASSWORD', 'Invalid password');
    }

    return { recovery_codes: await this.replaceRecoveryCodes(user.id) };
  }

  async verifyRecoveryCode(
    username: string,
    recoveryCode: string,
  ): Promise<PasswordResetChallengeResponse> {
    const codeHash = hashRecoveryCode(recoveryCode);
    const record = await recoveryDB.getUnusedByHash(codeHash);
    if (!record) {
      throw new ApiError(400, 'INVALID_RECOVERY', 'Invalid username or recovery code');
    }

    const user = await userDB.getUserById(record.user_id);
    if (!user || user.username !== username.trim()) {
      throw new ApiError(400, 'INVALID_RECOVERY', 'Invalid username or recovery code');
    }

    return {
      resetToken: JWTService.generatePasswordResetToken(user.id, record.id),
    };
  }

  async resetPassword(resetToken: string, newPassword: string): Promise<void> {
    const { userId, codeId } = JWTService.verifyPasswordResetToken(resetToken);
    const passwordHash = await bcrypt.hash(newPassword, this.SALT_ROUNDS);
    try {
      await recoveryDB.consumeAndResetPassword(userId, codeId, passwordHash);
    } catch (error) {
      if (error instanceof Error && error.message === 'Recovery code already used') {
        throw new ApiError(400, 'RECOVERY_CODE_ALREADY_USED', 'Recovery code already used');
      }
      throw error;
    }
    authEvents.emitCredentialsChanged(userId);
  }

  private async createSession(
    user: User,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<AuthenticatedResponse> {
    const payload: TokenPayload = {
      userId: user.id,
      username: user.username,
      role: user.role,
      tokenVersion: user.token_version,
    };

    const tokens = JWTService.generateTokens(payload);
    const now = new Date();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await sessionDB.insertSession({
      id: uuidv4(),
      user_id: user.id,
      token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
      ip_address: ipAddress || '',
      user_agent: userAgent || '',
      expires_at: expiresAt,
      is_revoked: false,
      created_at: now,
      updated_at: now
    });

    await userDB.updateStatus(user, 'online');

    return {
      user: this.toAuthUser({ ...user, status: 'online' }),
      tokens
    };
  }

  private async replaceRecoveryCodes(userId: string): Promise<string[]> {
    const codes = generateRecoveryCodes();
    await recoveryDB.replaceAll(
      userId,
      codes.map(({ id, code_hash }) => ({ id, code_hash })),
    );
    return codes.map(({ code }) => code);
  }

  private toAuthUser(user: User): AuthUserDTO {
    return {
      id: user.id,
      username: user.username,
      public_key: user.public_key,
      avatar_id: toAvatarId(user.avatar_id),
      role: isUserRole(user.role) ? user.role : 'user',
      status: user.status,
      two_factor_enabled: user.two_factor_enabled || false,
    };
  }

  async logout(refreshToken: string): Promise<void> {
    const session = await sessionDB.isSessionExistsAndValid(refreshToken);
    if(session) {
      await sessionDB.revokeSession(refreshToken);
    }
  }

  async refreshToken(refreshToken: string): Promise<{ accessToken: string}> {
    const payload = JWTService.verifyRefreshToken(refreshToken);

    const session = await sessionDB.isSessionExistsAndValid(refreshToken);
    if(!session) {
      throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Invalid or expired refresh token');
    }

    const user = await userDB.getUserById(payload.userId);
    if(!user) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
    }

    if (payload.tokenVersion !== user.token_version) {
      throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Invalid or expired refresh token');
    }

    const newPayload: TokenPayload = {
      userId: user.id,
      username: user.username,
      role: user.role,
      tokenVersion: user.token_version,
    };

    const newAccessToken = jwt.sign(
      newPayload,
      (process.env['JWT_SECRET'] as string),
      { expiresIn: process.env['JWT_EXPIRES_IN'] as jwt.SignOptions['expiresIn'] || '7d'}
    );

    return { accessToken: newAccessToken };
  }

  async getUserProfile(userId: string): Promise<AuthUserDTO | null> {
    const user = await userDB.getUserById(userId);
    if (!user) {
      return null;
    }
    return this.toAuthUser(user);
  }
}
