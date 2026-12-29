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

router.get(
  '/me',
  authMiddleware.authenticate.bind(authMiddleware),
  userController.getProfile.bind(userController),
);

router.put(
  '/me',
  authMiddleware.authenticate.bind(authMiddleware),
  updateProfileValidation,
  validationMiddleware.validate(updateProfileValidation),
  userController.updateProfile.bind(userController),
);

router.delete(
  '/me',
  authMiddleware.authenticate.bind(authMiddleware),
  userController.deleteAccount.bind(userController),
);

router.get(
  '/search',
  authMiddleware.authenticate.bind(authMiddleware),
  userController.findUser.bind(userController),
);

router.get(
  '/:userId',
  authMiddleware.authenticate.bind(authMiddleware),
  userController.getProfileById.bind(userController),
);

router.get(
  '/:userId/public-key',
  authMiddleware.authenticate.bind(authMiddleware),
  userController.getPublicKey.bind(userController),
);

router.post(
  '/status',
  authMiddleware.authenticate.bind(authMiddleware),
  updateStatusValidation,
  validationMiddleware.validate(updateStatusValidation),
  userController.updateStatus.bind(userController),
);

export default router;
