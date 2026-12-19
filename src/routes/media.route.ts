import express, { Router } from 'express';
import { MEDIA } from '../configs/media.js';
import { mediaController } from '../controllers/media.controller.js';
import { authMiddleware } from '../middlewares/auth.middelware.js';

const router = Router();

/**
 * Upload an already-encrypted media file.
 * Query: ?type=image|video|audio|file
 * Body: application/octet-stream ciphertext.
 */
router.post(
  '/',
  authMiddleware.authenticate.bind(authMiddleware),
  express.raw({
    type: 'application/octet-stream',
    limit: MEDIA.MAX_FILE_SIZE_BYTES,
  }),
  mediaController.upload.bind(mediaController),
);

/**
 * Download the encrypted bytes for a media attachment. The controller checks
 * that the authenticated user is the sender or recipient of the message.
 */
router.get(
  '/:mediaId',
  authMiddleware.authenticate.bind(authMiddleware),
  mediaController.download.bind(mediaController),
);

export default router;
