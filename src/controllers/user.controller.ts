import { Request, Response, NextFunction } from 'express';
import { UserService } from '../services/user.service.js';
import { sendError } from '../utils/api-error.js';
import { isValidUuid } from '../utils/helpers.js';
import { emitToAll } from '../sockets/emitter.js';

export class UserController {
  private readonly userService: UserService;

  constructor() {
    this.userService = new UserService();
  }

  async getProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }

      const user = await this.userService.getSelfProfile(userId);
      if (!user) {
        sendError(res, 404, 'USER_NOT_FOUND', 'User not found');
        return;
      }

      res.status(200).json({ user });
    } catch (error) {
      next(error);
    }
  }

  async getProfileById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = req.params;
      if (!userId) {
        sendError(res, 400, 'USER_ID_REQUIRED', 'User ID required');
        return;
      }
      if (!isValidUuid(userId)) {
        sendError(res, 400, 'USER_ID_INVALID', 'Invalid user ID');
        return;
      }

      const user = await this.userService.getPublicProfile(userId);
      if (!user) {
        sendError(res, 404, 'USER_NOT_FOUND', 'User not found');
        return;
      }

      res.status(200).json({ user });
    } catch (error) {
      next(error);
    }
  }

  async getPublicKey(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = req.params;
      if (!userId) {
        sendError(res, 400, 'USER_ID_REQUIRED', 'User ID required');
        return;
      }
      if (!isValidUuid(userId)) {
        sendError(res, 400, 'USER_ID_INVALID', 'Invalid user ID');
        return;
      }

      const result = await this.userService.getPublicKey(userId);
      if (!result) {
        sendError(res, 404, 'USER_NOT_FOUND', 'User not found');
        return;
      }

      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  async findUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }

      const { username } = req.query;
      if (!username || typeof username !== 'string') {
        sendError(res, 400, 'USERNAME_QUERY_REQUIRED', 'Username query parameter required');
        return;
      }

      const user = await this.userService.findUserByUsername(username, userId);
      if (!user) {
        sendError(res, 404, 'USER_NOT_FOUND', 'User not found');
        return;
      }

      res.status(200).json({ user });
    } catch (error) {
      next(error);
    }
  }

  async updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }

      const { username, password, public_key, avatar_id } = req.body;
      const user = await this.userService.updateProfile(userId, {
        username,
        password,
        public_key,
        avatar_id,
      });
      if (!user) {
        sendError(res, 404, 'USER_NOT_FOUND', 'User not found');
        return;
      }

      res.status(200).json({ user });
    } catch (error) {
      next(error);
    }
  }

  async updateStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }

      const { status } = req.body;
      const validStatuses: string[] = ['online', 'offline', 'busy', 'away'];
      if (!status || !validStatuses.includes(status)) {
        sendError(res, 400, 'STATUS_INVALID', 'Status must be online, offline, busy or away');
        return;
      }

      await this.userService.updateStatus(
        userId,
        status as 'online' | 'offline' | 'busy' | 'away',
      );
      emitToAll('presence_update', { userId, status });
      res.status(200).json({ status });
    } catch (error) {
      next(error);
    }
  }

  async deleteAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }

      await this.userService.deleteAccount(userId);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
}

export const userController = new UserController();
