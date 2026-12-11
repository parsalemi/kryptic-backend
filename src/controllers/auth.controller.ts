import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service.js';
import { UserCreateDTO, UserLoginDTO } from '../models/user.model.js';
import { body, validationResult } from 'express-validator';
import type { AuthenticatedRequest } from '../middlewares/auth.middelware.js';

export class AuthController {
  private authService: AuthService;

  constructor() {
    this.authService = new AuthService();
  }

  async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const errors = validationResult(req);
      if(!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const { username, password, public_key } = req.body;

      const data: UserCreateDTO = {
        username,
        password,
        public_key
      };

      const result = await this.authService.register(data);
      res.status(201).json(result);

    } catch (error) {
      if(error instanceof Error && error.message.includes('Username already taken')) {
        res.status(409).json({ message: error.message });
        return;
      }
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === '23505'
      ) {
        res.status(409).json({ message: 'Username already taken' });
        return;
      }

      next(error);
    }
  }

  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const errors = validationResult(req);
      if(!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const { username, password } = req.body;

      const data: UserLoginDTO = {
        username, password
      };

      const result = await this.authService.login(data);
      res.status(200).json(result);

    } catch (error) {
      if (error instanceof Error && error.message === 'Invalid credentials') {
        res.status(401).json({ message: error.message });
        return;
      }
      if (error instanceof Error && error.message.includes('not configured')) {
        res.status(400).json({ message: error.message });
        return;
      }

      next(error);
    }
  }

  async verifyTwoFactor(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const errors = validationResult(req);
      if(!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const { challengeToken, code } = req.body;
      const ipAddress = req.ip || req.socket.remoteAddress || '';
      const userAgent = req.headers['user-agent'] || '';

      const result = await this.authService.verifyTwoFactorLogin(
        challengeToken,
        code.trim(),
        ipAddress,
        userAgent,
      );
      res.status(200).json(result);

    } catch (error) {
      if (error instanceof Error && this.isTwoFactorError(error.message)) {
        res.status(401).json({ message: error.message });
        return;
      }

      next(error);
    }
  }

  async enableTwoFactor(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const errors = validationResult(req);
      if(!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const { challengeToken, code } = req.body;
      const ipAddress = req.ip || req.socket.remoteAddress || '';
      const userAgent = req.headers['user-agent'] || '';

      const result = await this.authService.enableTwoFactor(
        challengeToken,
        code.trim(),
        ipAddress,
        userAgent,
      );
      res.status(200).json(result);

    } catch (error) {
      if (error instanceof Error && this.isTwoFactorError(error.message)) {
        res.status(401).json({ message: error.message });
        return;
      }
      if (error instanceof Error && error.message.includes('User not found')) {
        res.status(404).json({ message: error.message });
        return;
      }

      next(error);
    }
  }

  private isTwoFactorError(message: string): boolean {
    return (
      message === 'Invalid 2FA code' ||
      message.includes('Invalid or expired verification session') ||
      message.includes('Two-factor setup has expired') ||
      message.includes('not configured')
    );
  }

  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { refreshToken } = req.body;
      if(!refreshToken) {
        res.status(400).json({ message: 'Refresh token expired '});
        return;
      }

      await this.authService.logout(refreshToken);
      res.status(204).send();

    } catch (error) {
      if (error instanceof Error && error.message.includes('Invalid or expired refresh token')) {
        res.status(401).json({ message: error.message });
        return;
      }

      next(error);
    }
  }

  async refreshToken(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const refreshToken = req.body;
      if(!refreshToken) {
        res.status(400).json({ message: 'Refresh token expired '});
        return;
      }

      const result = await this.authService.refreshToken(refreshToken);
      res.status(200).json(result);

    } catch (error) {
      if (error instanceof Error && error.message.includes('Invalid or expired refresh token')) {
        res.status(401).json({ message: error.message });
        return;
      }

      next(error);
    }
  }

  async me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as AuthenticatedRequest).user?.userId;
      if(!userId) {
        res.status(401).json({ message: 'Unauthorized '});
        return;
      }

      const user = await this.authService.getUserProfile(userId);
      if(!user) {
        res.status(404).json({ message: 'User not found '});
        return;
      }

      res.status(200).json({ user });

    } catch (error) {
      next(error);
    }
  }

  /** GET /auth/recovery-codes — how many unused backup codes remain. */
  async getRecoveryCodes(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as AuthenticatedRequest).user?.userId;
      if(!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const result = await this.authService.getRecoveryCodeStatus(userId);
      res.status(200).json(result);

    } catch (error) {
      next(error);
    }
  }

  /** POST /auth/recovery-codes — replace the set after confirming password. */
  async generateRecoveryCodes(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const errors = validationResult(req);
      if(!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const userId = (req as AuthenticatedRequest).user?.userId;
      if(!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const { password } = req.body;
      const result = await this.authService.regenerateRecoveryCodes(userId, password);
      res.status(201).json(result);

    } catch (error) {
      if (error instanceof Error && error.message === 'Invalid password') {
        res.status(400).json({ message: error.message });
        return;
      }
      if (error instanceof Error && error.message.includes('User not found')) {
        res.status(404).json({ message: error.message });
        return;
      }

      next(error);
    }
  }

  /** POST /auth/recover/verify — prove ownership with a backup code. */
  async verifyRecoveryCode(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const errors = validationResult(req);
      if(!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const { username, recoveryCode } = req.body;
      const result = await this.authService.verifyRecoveryCode(username, recoveryCode);
      res.status(200).json(result);

    } catch (error) {
      if (error instanceof Error && error.message === 'Invalid username or recovery code') {
        res.status(400).json({ message: error.message });
        return;
      }

      next(error);
    }
  }

  /** POST /auth/recover/reset — consume the code and set a new password. */
  async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const errors = validationResult(req);
      if(!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }

      const { resetToken, newPassword } = req.body;
      await this.authService.resetPassword(resetToken, newPassword);
      res.status(204).send();

    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('Invalid or expired reset session') ||
          error.message.includes('Recovery code already used'))
      ) {
        res.status(400).json({ message: error.message });
        return;
      }

      next(error);
    }
  }
}

export const registerValidation = [
  body('username')
    .isString()
    .trim()
    .isLength({ min: 3, max: 50 })
    .withMessage('Username must be 3-50 characters'),
  body('password').isString().isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  body('public_key').isString().withMessage('Public key required')
];

export const loginValidation = [
  body('username')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Username is required')
    .isLength({ max: 50 }),
  body('password').isString().withMessage('Password required'),
];

export const twoFactorValidation = [
  body('challengeToken').isString().notEmpty().withMessage('Verification session required'),
  body('code')
    .isString()
    .trim()
    .matches(/^\d{6}$/)
    .withMessage('Enter the 6-digit code'),
];

export const recoveryCodeValidation = [
  body('password')
    .isString()
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters'),
];

export const recoverVerifyValidation = [
  body('username')
    .isString()
    .trim()
    .isLength({ min: 3, max: 50 })
    .withMessage('Username is required'),
  body('recoveryCode')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Recovery code is required')
    .isLength({ max: 64 }),
];

export const recoverResetValidation = [
  body('resetToken').isString().notEmpty().withMessage('Reset session required'),
  body('newPassword')
    .isString()
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters'),
];
