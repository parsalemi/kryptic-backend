import { Router } from 'express';
import { messageController } from '../controllers/message.controller.js';
import { authMiddleware } from '../middlewares/auth.middelware.js';

const router = Router();

/**
 * Send a hybrid-encrypted message (protected).
 * Body: { receiverId, content, sessionKey, iv, authTag, mediaId?, mediaType?, mediaPath?, mediaEncKey? }
 */
router.post(
  '/',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.sendMessage.bind(messageController),
);

/**
 * Get messages between the authenticated user and another user (protected).
 * Query: ?limit=50&offset=0
 */
router.get(
  '/:userId',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.getMessagesBetweenUsers.bind(messageController),
);

/**
 * Get unread messages for the authenticated user (protected).
 */
router.get(
  '/unread',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.getUnreadMessages.bind(messageController),
);

/**
 * Mark a message as read (protected).
 */
router.post(
  '/:messageId/read',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.markMessageAsRead.bind(messageController),
);

/**
 * Soft-delete a message (protected).
 */
router.delete(
  '/:messageId',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.deleteMessage.bind(messageController),
);

export default router;
