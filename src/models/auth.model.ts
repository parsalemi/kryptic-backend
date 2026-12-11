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
