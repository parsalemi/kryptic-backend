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

router.post(
  '/',
  authMiddleware.authenticate.bind(authMiddleware),
  sendMessageValidation,
  validationMiddleware.validate(sendMessageValidation),
  messageController.sendMessage.bind(messageController),
);

router.get(
  '/conversations',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.getConversations.bind(messageController),
);

router.get(
  '/unread',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.getUnreadMessages.bind(messageController),
);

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

router.get(
  '/:userId',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.getMessagesBetweenUsers.bind(messageController),
);

router.post(
  '/:messageId/read',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.markMessageAsRead.bind(messageController),
);

router.delete(
  '/:messageId',
  authMiddleware.authenticate.bind(authMiddleware),
  messageController.deleteMessage.bind(messageController),
);

export default router;
