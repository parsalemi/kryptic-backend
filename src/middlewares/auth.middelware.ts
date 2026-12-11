import { Request, Response, NextFunction } from "express";
import { JWTService, TokenPayload } from "../configs/jwt.js";
import userDB from "../db/queries/user.queries.js";

export interface AuthenticatedRequest extends Request {
  user?: {
    userId: string;
    username: string;
  }
};

export class AuthMiddleware {
  async authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const authHeader = req.headers.authorization;
      if(!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ message: 'Authorization token required' });
        return;
      }

      const token = authHeader.split(' ')[1];
      if(!token) {
        res.status(401).json({ message: 'Invalid authorization format' });
        return;
      }

      const payload: TokenPayload = JWTService.verifyAccessToken(token);
      if (!(await this.isCurrentToken(payload))) {
        res.status(401).json({ message: 'Invalid or expired access token' });
        return;
      }

      (req as AuthenticatedRequest).user = {
        userId: payload.userId,
        username: payload.username
      };

      next();
    } catch (error) {
      if(error instanceof Error && error.message.includes('Invalid or expired access token')) {
        res.status(401).json({ message: error.message });
        return;
      }
      next(error);
    }
  }

  async optionalAuthenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
    const authHeader = req.headers.authorization;
    if(authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      if(token) {
        try {
          const payload: TokenPayload = JWTService.verifyAccessToken(token);
          if (await this.isCurrentToken(payload)) {
            (req as AuthenticatedRequest).user = {
              userId: payload.userId,
              username: payload.username
            };
          }
        } catch (error) {
          // Optional auth: ignore invalid tokens and continue unauthenticated.
        }
      }
    }
    next();
  }

  /**
   * A password reset bumps `users.token_version`; tokens issued before that
   * must stop working immediately, even though their signature is still valid.
   */
  private async isCurrentToken(payload: TokenPayload): Promise<boolean> {
    const user = await userDB.getUserById(payload.userId);
    return !!user && user.token_version === payload.tokenVersion;
  }
}

export const authMiddleware = new AuthMiddleware();
