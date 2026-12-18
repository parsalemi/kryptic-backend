import { Request, Response, NextFunction } from 'express';
import { JWTService, TokenPayload } from '../configs/jwt.js';
import userDB from '../db/queries/user.queries.js';
import { isAdminRole, isUserRole, type UserRole } from '../models/user.model.js';

export interface AuthenticatedRequest extends Request {
  user?: {
    userId: string;
    username: string;
    /** Always read from the database so role changes apply immediately. */
    role: UserRole;
  };
}

export class AuthMiddleware {
  async authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ message: 'Authorization token required' });
        return;
      }

      const token = authHeader.split(' ')[1];
      if (!token) {
        res.status(401).json({ message: 'Invalid authorization format' });
        return;
      }

      const payload: TokenPayload = JWTService.verifyAccessToken(token);
      const user = await this.getCurrentUser(payload);
      if (!user) {
        res.status(401).json({ message: 'Invalid or expired access token' });
        return;
      }

      (req as AuthenticatedRequest).user = {
        userId: payload.userId,
        username: payload.username,
        role: user.role,
      };

      next();
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes('Invalid or expired access token')
      ) {
        res.status(401).json({ message: error.message });
        return;
      }
      next(error);
    }
  }

  async optionalAuthenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      if (token) {
        try {
          const payload: TokenPayload = JWTService.verifyAccessToken(token);
          const user = await this.getCurrentUser(payload);
          if (user) {
            (req as AuthenticatedRequest).user = {
              userId: payload.userId,
              username: payload.username,
              role: user.role,
            };
          }
        } catch (error) {
          // Optional auth: ignore invalid tokens and continue unauthenticated.
        }
      }
    }
    next();
  }

  /** Reject authenticated non-admin users. Must run after `authenticate`. */
  requireAdmin(req: Request, res: Response, next: NextFunction): void {
    const user = (req as AuthenticatedRequest).user;
    if (!user) {
      res.status(401).json({ message: 'Unauthorized' });
      return;
    }
    if (!isAdminRole(user.role)) {
      res.status(403).json({ message: 'Admin access required' });
      return;
    }
    next();
  }

  /**
   * Reject everyone except the bootstrap super admin. Role management (adding
   * or removing admins) is reserved for the account named in ADMIN_USERNAME.
   */
  requireSuperAdmin(req: Request, res: Response, next: NextFunction): void {
    const user = (req as AuthenticatedRequest).user;
    if (!user) {
      res.status(401).json({ message: 'Unauthorized' });
      return;
    }
    if (user.role !== 'super_admin') {
      res.status(403).json({ message: 'Super admin access required' });
      return;
    }
    next();
  }

  /**
   * A password reset bumps `users.token_version`; tokens issued before that
   * must stop working immediately, even though their signature is still valid.
   */
  private async getCurrentUser(
    payload: TokenPayload,
  ): Promise<{ role: UserRole } | null> {
    const user = await userDB.getUserById(payload.userId);
    if (!user || user.token_version !== payload.tokenVersion) {
      return null;
    }
    return { role: isUserRole(user.role) ? user.role : 'user' };
  }
}

export const authMiddleware = new AuthMiddleware();
