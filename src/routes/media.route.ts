import { Router } from 'express';
import { mediaController } from '../controllers/media.controller.js';
import { authMiddleware } from '../middlewares/auth.middelware.js';

const router = Router();

/**
 * Generate a media encryption key + IV (protected).
 * Client uses these to encrypt a file before upload.
 */
router.post(
  '/key',
  authMiddleware.authenticate.bind(authMiddleware),
  mediaController.generateKey.bind(mediaController),
);

export default router;
