import { Router } from "express";
import {
  AuthController,
  registerValidation,
  loginValidation,
  twoFactorValidation,
  recoveryCodeValidation,
  recoverVerifyValidation,
  recoverResetValidation,
} from "../controllers/auth.controller.js";
import { AuthMiddleware } from "../middlewares/auth.middelware.js";

const router = Router();
const authController = new AuthController();
const authMiddleware = new AuthMiddleware();

router.post('/register',
  registerValidation,
  authController.register.bind(authController)
);

router.post('/login',
  loginValidation,
  authController.login.bind(authController)
);

router.post('/2fa/verify',
  twoFactorValidation,
  authController.verifyTwoFactor.bind(authController)
);

router.post('/2fa/enable',
  twoFactorValidation,
  authController.enableTwoFactor.bind(authController)
);

// Password recovery with one-time backup codes.
router.post('/recover/verify',
  recoverVerifyValidation,
  authController.verifyRecoveryCode.bind(authController)
);

router.post('/recover/reset',
  recoverResetValidation,
  authController.resetPassword.bind(authController)
);

// Backup-code management for an authenticated account.
router.get('/recovery-codes',
  authMiddleware.authenticate.bind(authMiddleware),
  authController.getRecoveryCodes.bind(authController)
);

router.post('/recovery-codes',
  authMiddleware.authenticate.bind(authMiddleware),
  recoveryCodeValidation,
  authController.generateRecoveryCodes.bind(authController)
);

router.post('/refresh',
  authController.refreshToken.bind(authController)
);

router.post('/logout',
  authController.logout.bind(authController)
);

router.get('/me',
  authMiddleware.authenticate.bind(authMiddleware),
  authController.me.bind(authController)
);

export default router;
