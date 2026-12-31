import { Request, Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from '../middlewares/auth.middelware.js';
import {
  adminService,
  type CreateUserInput,
} from '../services/admin.service.js';
import { sendError } from '../utils/api-error.js';
import { isValidUuid } from '../utils/helpers.js';

function parsePagination(
  req: Request,
  defaultLimit: number,
): { limit: number; offset: number } {
  const rawLimit = Number.parseInt(String(req.query['limit'] ?? defaultLimit), 10);
  const rawOffset = Number.parseInt(String(req.query['offset'] ?? '0'), 10);
  return {
    limit: Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : defaultLimit,
    offset: Number.isFinite(rawOffset) ? Math.max(rawOffset, 0) : 0,
  };
}

export class AdminController {
  async getStats(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const stats = await adminService.getStats();
      res.status(200).json({ stats });
    } catch (error) {
      next(error);
    }
  }

  async getSystemStatus(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const system = await adminService.getSystemStatus();
      res.status(200).json({ system });
    } catch (error) {
      next(error);
    }
  }

  async listUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const search = typeof req.query['search'] === 'string' ? req.query['search'].trim() : '';
      const { limit, offset } = parsePagination(req, 10);
      const page = await adminService.listUsers(search, limit, offset);
      res.status(200).json(page);
    } catch (error) {
      next(error);
    }
  }

  async createUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = (req as AuthenticatedRequest).user;
      if (!actor) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }
      const username = typeof req.body.username === 'string' ? req.body.username : '';
      const password = typeof req.body.password === 'string' ? req.body.password : '';
      const role: 'user' | 'admin' = req.body.role === 'admin' ? 'admin' : 'user';
      const input: CreateUserInput = { username, password, role };
      if (typeof req.body.public_key === 'string' && req.body.public_key.trim()) {
        input.public_key = req.body.public_key;
      }

      const user = await adminService.createUser(
        { userId: actor.userId, role: actor.role },
        input,
      );
      res.status(201).json({ user });
    } catch (error) {
      next(error);
    }
  }

  async updateRole(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = (req as AuthenticatedRequest).user;
      const userId = req.params['userId'];
      if (!actor) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }
      if (typeof userId !== 'string' || !userId) {
        sendError(res, 400, 'USER_ID_REQUIRED', 'User ID required');
        return;
      }
      if (!isValidUuid(userId)) {
        sendError(res, 400, 'USER_ID_INVALID', 'Invalid user ID');
        return;
      }

      const role: 'user' | 'admin' = req.body.role === 'admin' ? 'admin' : 'user';
      const user = await adminService.updateRole(
        { userId: actor.userId, role: actor.role },
        userId,
        role,
      );
      res.status(200).json({ user });
    } catch (error) {
      next(error);
    }
  }

  async updatePublicKey(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.params['userId'];
      if (typeof userId !== 'string' || !userId) {
        sendError(res, 400, 'USER_ID_REQUIRED', 'User ID required');
        return;
      }
      if (!isValidUuid(userId)) {
        sendError(res, 400, 'USER_ID_INVALID', 'Invalid user ID');
        return;
      }
      const publicKey = typeof req.body.public_key === 'string' ? req.body.public_key : '';
      const user = await adminService.updatePublicKey(userId, publicKey);
      res.status(200).json({ user });
    } catch (error) {
      next(error);
    }
  }

  async deleteUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = (req as AuthenticatedRequest).user;
      const userId = req.params['userId'];
      if (!actor) {
        sendError(res, 401, 'UNAUTHORIZED', 'Unauthorized');
        return;
      }
      if (typeof userId !== 'string' || !userId) {
        sendError(res, 400, 'USER_ID_REQUIRED', 'User ID required');
        return;
      }
      if (!isValidUuid(userId)) {
        sendError(res, 400, 'USER_ID_INVALID', 'Invalid user ID');
        return;
      }

      await adminService.deleteUser(
        { userId: actor.userId, role: actor.role },
        userId,
      );
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  async listMessages(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { limit, offset } = parsePagination(req, 20);
      const page = await adminService.listMessages(limit, offset);
      res.status(200).json(page);
    } catch (error) {
      next(error);
    }
  }
}

export const adminController = new AdminController();
