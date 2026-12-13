import { Request, Response, NextFunction } from 'express';
import { UserService } from '../services/user.service.js';

export class UserController {
  private readonly userService: UserService;

  constructor() {
    this.userService = new UserService();
  }

  /**
   * GET /users/me
   * Get the authenticated user's profile.
   */
  async getProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const user = await this.userService.getSelfProfile(userId);
      if (!user) {
        res.status(404).json({ message: 'User not found' });
        return;
      }

      res.status(200).json({ user });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /users/:userId
   * Get another user's public profile by ID (protected).
   * Only safe public fields are returned.
   */
  async getProfileById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = req.params;
      if (!userId) {
        res.status(400).json({ message: 'User ID required' });
        return;
      }

      const user = await this.userService.getPublicProfile(userId as string);
      if (!user) {
        res.status(404).json({ message: 'User not found' });
        return;
      }

      res.status(200).json({ user });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /users/:userId/public-key
   * Get a user's RSA public key for client-side encryption.
   */
  async getPublicKey(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = req.params;
      if (!userId) {
        res.status(400).json({ message: 'User ID required' });
        return;
      }

      const result = await this.userService.getPublicKey(userId as string);
      if (!result) {
        res.status(404).json({ message: 'User not found' });
        return;
      }

      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /users/search?username=...
   * Find a user by exact username.
   */
  async findUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const { username } = req.query;
      if (!username || typeof username !== 'string') {
        res.status(400).json({ message: 'Username query parameter required' });
        return;
      }

      const user = await this.userService.findUserByUsername(username, userId);
      if (!user) {
        res.status(404).json({ message: 'User not found' });
        return;
      }

      res.status(200).json({ user });
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /users/me
   * Body: { username?, password?, public_key? }
   * Update the authenticated user's own profile.
   */
  async updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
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
        res.status(404).json({ message: 'User not found' });
        return;
      }

      res.status(200).json({ user });
    } catch (error) {
      if (error instanceof Error && error.message === 'Unknown avatar') {
        res.status(400).json({ message: error.message });
        return;
      }
      if (
        error instanceof Error &&
        (error.message.includes('already taken') || error.message.includes('already exists'))
      ) {
        res.status(409).json({ message: error.message });
        return;
      }
      next(error);
    }
  }

  /**
   * POST /users/status
   * Body: { status: 'online' | 'offline' | 'busy' | 'away' }
   */
  async updateStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const { status } = req.body;
      const validStatuses: string[] = ['online', 'offline', 'busy', 'away'];
      if (!status || !validStatuses.includes(status)) {
        res.status(400).json({ message: 'Valid status required' });
        return;
      }

      await this.userService.updateStatus(
        userId,
        status as 'online' | 'offline' | 'busy' | 'away',
      );
      res.status(200).json({ status });
    } catch (error) {
      next(error);
    }
  }
}

export const userController = new UserController();
