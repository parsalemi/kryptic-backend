import { Router } from 'express';
import { body } from 'express-validator';
import { adminController } from '../controllers/admin.controller.js';
import { authMiddleware } from '../middlewares/auth.middelware.js';
import { validationMiddleware } from '../middlewares/validation.middleware.js';

const router = Router();

const createUserValidation = [
  body('username')
    .isString()
    .trim()
    .isLength({ min: 3, max: 50 })
    .withMessage('Username must be 3-50 characters'),
  body('password')
    .isString()
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters'),
  body('role')
    .optional()
    .isIn(['user', 'admin'])
    .withMessage('Role must be user or admin'),
  body('public_key')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('Public key must be a PEM string'),
];

const updateRoleValidation = [
  body('role')
    .isIn(['user', 'admin'])
    .withMessage('Role must be user or admin'),
];

const updatePublicKeyValidation = [
  body('public_key')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Public key is required'),
];

// Every admin route requires a valid access token whose database role is
// `admin` or `super_admin`. Role changes are additionally restricted to the
// bootstrap super admin (`ADMIN_USERNAME`).
router.use(
  authMiddleware.authenticate.bind(authMiddleware),
  authMiddleware.requireAdmin.bind(authMiddleware),
);

router.get('/stats', adminController.getStats.bind(adminController));
router.get('/system', adminController.getSystemStatus.bind(adminController));

router.get('/users', adminController.listUsers.bind(adminController));
router.post(
  '/users',
  createUserValidation,
  validationMiddleware.validate(createUserValidation),
  adminController.createUser.bind(adminController),
);
router.patch(
  '/users/:userId/role',
  authMiddleware.requireSuperAdmin.bind(authMiddleware),
  updateRoleValidation,
  validationMiddleware.validate(updateRoleValidation),
  adminController.updateRole.bind(adminController),
);
router.put(
  '/users/:userId/public-key',
  updatePublicKeyValidation,
  validationMiddleware.validate(updatePublicKeyValidation),
  adminController.updatePublicKey.bind(adminController),
);
router.delete('/users/:userId', adminController.deleteUser.bind(adminController));

router.get('/messages', adminController.listMessages.bind(adminController));

export default router;
