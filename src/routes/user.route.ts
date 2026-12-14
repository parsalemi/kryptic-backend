import { Router } from 'express';
import { body } from 'express-validator';
import { AVATAR_IDS } from '../configs/avatars.js';
import { userController } from '../controllers/user.controller.js';
import { authMiddleware } from '../middlewares/auth.middelware.js';
import { validationMiddleware } from '../middlewares/validation.middleware.js';

const router = Router();

const updateStatusValidation = [
  body('status')
    .isIn(['online', 'offline', 'busy', 'away'])
    .withMessage('Status must be online, offline, busy, or away'),
];

const updateProfileValidation = [
  body('username')
    .optional()
    .isString()
    .isLength({ min: 3, max: 50 })
    .withMessage('Username must be 3-50 characters'),
  body('password')
    .optional()
    .isString()
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters'),
  body('public_key')
    .optional()
    .isString()
    .withMessage('Public key must be a PEM string'),
  body('avatar_id')
    .optional({ nullable: true })
    .isString()
    .isIn([...AVATAR_IDS])
    .withMessage('Avatar must be one of the supported ids, or null'),
];

/**
 * Get the authenticated user's profile (protected).
 */
router.get(
  '/me',
  authMiddleware.authenticate.bind(authMiddleware),
  userController.getProfile.bind(userController),
);

/**
 * Update the authenticated user's profile (protected).
 * Must be registered before `/:userId`.
 */
router.put(
  '/me',
  authMiddleware.authenticate.bind(authMiddleware),
  updateProfileValidation,
  validationMiddleware.validate(updateProfileValidation),
  userController.updateProfile.bind(userController),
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
 * Get a user's profile by ID (protected).
 */
router.get(
  '/:userId',
  authMiddleware.authenticate.bind(authMiddleware),
  userController.getProfileById.bind(userController),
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
 * Update user online status (protected).
 * Body: { status: 'online' | 'offline' | 'busy' | 'away' }
 */
router.post(
  '/status',
  authMiddleware.authenticate.bind(authMiddleware),
  updateStatusValidation,
  validationMiddleware.validate(updateStatusValidation),
  userController.updateStatus.bind(userController),
);

export default router;
