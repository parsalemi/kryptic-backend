import { Router } from 'express';
import { body } from 'express-validator';
import { MEDIA } from '../configs/media.js';
import { messageController } from '../controllers/message.controller.js';
import { authMiddleware } from '../middlewares/auth.middelware.js';
import { validationMiddleware } from '../middlewares/validation.middleware.js';

const router = Router();

const sendMessageValidation = [
  body('receiverId').isString().notEmpty().withMessage('receiverId is required'),
  body('content').isString().notEmpty().withMessage('content is required'),
  body('sessionKey').isString().notEmpty().withMessage('sessionKey is required'),
  body('senderKey').optional().isString().withMessage('senderKey must be a string'),
  body('resentFromMessageId')
    .optional()
    .isUUID()
    .withMessage('resentFromMessageId must be a valid UUID'),
  body('iv').isString().notEmpty().withMessage('iv is required'),
  body('authTag').isString().notEmpty().withMessage('authTag is required'),
  body('mediaId')
    .optional()
    .isUUID()
    .withMessage('mediaId must be a valid UUID'),
  body('mediaType')
    .optional()
    .isIn([...MEDIA.TYPES])
    .withMessage('mediaType must be image, video, audio or file'),
];

/**
 * Send a hybrid-encrypted message (protected).
 * Body: { receiverId, content, sessionKey, iv, authTag, mediaId?, mediaType? }
 */
router.post(
  '/',
  authMiddleware.authenticate.bind(authMiddleware),
  sendMessageValidation,
  validationMiddleware.validate(sendMessageValidation),
  messageController.sendMessage.bind(messageController),
);

/**
 * Latest message per conversation (protected).
 * Must be registered before `/:userId` so "conversations" is not treated as a
 * user id.
 */
router.get(
  '/conversations',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.getConversations.bind(messageController),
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
 * Resend requests (protected). Registered before `/:userId` so the static
 * paths are not treated as a user id.
 */
router.get(
  '/resend-requests',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.getResendRequests.bind(messageController),
);

router.get(
  '/resend-requests/requested',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.getRequestedResendRequests.bind(messageController),
);

router.post(
  '/resend-requests/:requestId/dismiss',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.dismissResendRequest.bind(messageController),
);

router.post(
  '/:messageId/resend-request',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.requestResend.bind(messageController),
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
 * Mark a message as read (protected).
 */
router.post(
  '/:messageId/read',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.markMessageAsRead.bind(messageController),
);

/**
 * Permanently delete a message (protected).
 */
router.delete(
  '/:messageId',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.deleteMessage.bind(messageController),
);

export default router;
