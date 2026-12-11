import { TokenResponse } from '../configs/jwt.js';
import { AuthUserDTO } from './user.model.js';

/** Everything the client needs to enrol an authenticator app. */
export interface TwoFactorSetup {
  /** Base32 secret, also embedded in `otpauthUrl`. */
  secret: string;
  otpauthUrl: string;
  /** PNG data URL of the `otpauth://` QR code. */
  qrDataUrl: string;
}

/** Password accepted, but a TOTP code is still required. */
export interface TwoFactorChallengeResponse {
  requires_2fa: true;
  challengeToken: string;
}

/** Password accepted for an account that has not finished 2FA enrolment. */
export interface TwoFactorSetupChallengeResponse {
  requires_2fa_setup: true;
  challengeToken: string;
  two_factor: TwoFactorSetup;
  user: AuthUserDTO;
}

/** Fully authenticated. */
export interface AuthenticatedResponse {
  user: AuthUserDTO;
  tokens: TokenResponse;
}

/** Enabling 2FA also hands back the first set of backup codes (shown once). */
export interface EnableTwoFactorResponse extends AuthenticatedResponse {
  recovery_codes: string[];
}

/** A freshly generated set of backup codes (shown once). */
export interface RecoveryCodesResponse {
  recovery_codes: string[];
}

/** How many unused backup codes the account still has. */
export interface RecoveryCodeStatusResponse {
  remaining: number;
}

/** The recovery code was accepted; the password may now be replaced. */
export interface PasswordResetChallengeResponse {
  resetToken: string;
}

export type LoginResponse =
  | AuthenticatedResponse
  | TwoFactorChallengeResponse
  | TwoFactorSetupChallengeResponse;

/** Registration always hands back the enrolment material for the first login. */
export interface RegisterResponse {
  challengeToken: string;
  two_factor: TwoFactorSetup;
  user: AuthUserDTO;
}
