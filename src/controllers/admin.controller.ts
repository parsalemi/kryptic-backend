import { Request, Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from '../middlewares/auth.middelware.js';
import {
  adminService,
  type CreateUserInput,
} from '../services/admin.service.js';

function handleAdminError(error: unknown, res: Response, next: NextFunction): void {
  if (error instanceof Error) {
    if (error.message === 'User not found') {
      res.status(404).json({ message: error.message });
      return;
    }
    if (error.message === 'Username already taken') {
      res.status(409).json({ message: error.message });
      return;
    }
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === '23505'
    ) {
      res.status(409).json({ message: 'Username already taken' });
      return;
    }
    if (
      error.message.startsWith('Only the super admin')
    ) {
      res.status(403).json({ message: error.message });
      return;
    }
    if (
      error.message.startsWith('Public key') ||
      error.message.startsWith('You cannot') ||
      error.message.startsWith('The super admin') ||
      error.message.startsWith('Username must') ||
      error.message.startsWith('Password must') ||
      error.message === 'Role must be user or admin'
    ) {
      res.status(400).json({ message: error.message });
      return;
    }
  }
  next(error);
}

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
        res.status(401).json({ message: 'Unauthorized' });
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
      handleAdminError(error, res, next);
    }
  }

  async updateRole(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = (req as AuthenticatedRequest).user;
      const userId = req.params['userId'];
      if (!actor) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }
      if (typeof userId !== 'string' || !userId) {
        res.status(400).json({ message: 'User ID required' });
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
      handleAdminError(error, res, next);
    }
  }

  async updatePublicKey(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.params['userId'];
      if (typeof userId !== 'string' || !userId) {
        res.status(400).json({ message: 'User ID required' });
        return;
      }
      const publicKey = typeof req.body.public_key === 'string' ? req.body.public_key : '';
      const user = await adminService.updatePublicKey(userId, publicKey);
      res.status(200).json({ user });
    } catch (error) {
      handleAdminError(error, res, next);
    }
  }

  async deleteUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = (req as AuthenticatedRequest).user;
      const userId = req.params['userId'];
      if (!actor) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }
      if (typeof userId !== 'string' || !userId) {
        res.status(400).json({ message: 'User ID required' });
        return;
      }

      await adminService.deleteUser(
        { userId: actor.userId, role: actor.role },
        userId,
      );
      res.status(204).send();
    } catch (error) {
      handleAdminError(error, res, next);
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
