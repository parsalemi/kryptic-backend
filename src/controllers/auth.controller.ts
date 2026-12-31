import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service.js';
import { UserCreateDTO, UserLoginDTO } from '../models/user.model.js';
import { body, validationResult } from 'express-validator';
import type { AuthenticatedRequest } from '../middlewares/auth.middelware.js';
import { sendError } from '../utils/api-error.js';

export class AuthController {
  private authService: AuthService;

  constructor() {
    this.authService = new AuthService();
  }

  async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Invalid request data');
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
      next(error);
    }
  }

  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Invalid request data');
        return;
      }

      const { username, password } = req.body;

      const data: UserLoginDTO = {
        username, password
      };

      const result = await this.authService.login(data);
      res.status(200).json(result);

    } catch (error) {
      next(error);
    }
  }

  async verifyTwoFactor(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Invalid request data');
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
      next(error);
    }
  }

  async enableTwoFactor(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Invalid request data');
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
      next(error);
    }
  }

  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const body: unknown = req.body;
      const refreshToken =
        body && typeof body === 'object'
          ? (body as { refreshToken?: unknown }).refreshToken
          : undefined;
      if (typeof refreshToken !== 'string' || refreshToken.trim().length === 0) {
        sendError(res, 400, 'REFRESH_TOKEN_REQUIRED', 'Refresh token required');
        return;
      }

      await this.authService.logout(refreshToken);
      res.status(204).send();

    } catch (error) {
      next(error);
    }
  }

  async refreshToken(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const body: unknown = req.body;
      const refreshToken =
        body && typeof body === 'object'
          ? (body as { refreshToken?: unknown }).refreshToken
          : undefined;
      if (typeof refreshToken !== 'string' || refreshToken.trim().length === 0) {
        sendError(res, 400, 'REFRESH_TOKEN_REQUIRED', 'Refresh token required');
        return;
      }

      const result = await this.authService.refreshToken(refreshToken);
      res.status(200).json(result);

    } catch (error) {
      next(error);
    }
  }

  async me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as AuthenticatedRequest).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }

      const user = await this.authService.getUserProfile(userId);
      if (!user) {
        sendError(res, 404, 'USER_NOT_FOUND', 'User not found');
        return;
      }

      res.status(200).json({ user });

    } catch (error) {
      next(error);
    }
  }

  async getRecoveryCodes(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as AuthenticatedRequest).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }

      const result = await this.authService.getRecoveryCodeStatus(userId);
      res.status(200).json(result);

    } catch (error) {
      next(error);
    }
  }

  async generateRecoveryCodes(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Invalid request data');
        return;
      }

      const userId = (req as AuthenticatedRequest).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }

      const { password } = req.body;
      const result = await this.authService.regenerateRecoveryCodes(userId, password);
      res.status(201).json(result);

    } catch (error) {
      next(error);
    }
  }

  async verifyRecoveryCode(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Invalid request data');
        return;
      }

      const { username, recoveryCode } = req.body;
      const result = await this.authService.verifyRecoveryCode(username, recoveryCode);
      res.status(200).json(result);

    } catch (error) {
      next(error);
    }
  }

  async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Invalid request data');
        return;
      }

      const { resetToken, newPassword } = req.body;
      await this.authService.resetPassword(resetToken, newPassword);
      res.status(204).send();

    } catch (error) {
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
