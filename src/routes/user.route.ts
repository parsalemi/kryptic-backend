import { Router } from 'express';
import { userController } from '../controllers/user.controller.js';
import { authMiddleware } from '../middlewares/auth.middelware.js';

const router = Router();

/**
 * Get the authenticated user's profile (protected).
 */
router.get(
  '/me',
  authMiddleware.authenticate.bind(authMiddleware),
  userController.getProfile.bind(userController),
);

/**
 * Get a user's RSA public key by id (protected).
 * Needed by clients to encrypt session keys before sending messages.
 */
router.get(
  '/:userId/public-key',
  authMiddleware.authenticate.bind(authMiddleware),
  userController.getPublicKey.bind(userController),
);

/**
 * Find a user by exact username (protected).
 * Query: ?username=...
 */
router.get(
  '/search',
  authMiddleware.authenticate.bind(authMiddleware),
  userController.findUser.bind(userController),
);

/**
 * Update user online status (protected).
 * Body: { status: 'online' | 'offline' | 'busy' | 'away' }
 */
router.post(
  '/status',
  authMiddleware.authenticate.bind(authMiddleware),
  userController.updateStatus.bind(userController),
);

export default router;
