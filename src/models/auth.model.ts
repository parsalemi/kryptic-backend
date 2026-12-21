import { TokenResponse } from '../configs/jwt.js';
import { AuthUserDTO } from './user.model.js';

export interface TwoFactorSetup {
  secret: string;
  otpauthUrl: string;
  qrDataUrl: string;
}

export interface TwoFactorChallengeResponse {
  requires_2fa: true;
  challengeToken: string;
}

export interface TwoFactorSetupChallengeResponse {
  requires_2fa_setup: true;
  challengeToken: string;
  two_factor: TwoFactorSetup;
  user: AuthUserDTO;
}

export interface AuthenticatedResponse {
  user: AuthUserDTO;
  tokens: TokenResponse;
}

export interface EnableTwoFactorResponse extends AuthenticatedResponse {
  recovery_codes: string[];
}

export interface RecoveryCodesResponse {
  recovery_codes: string[];
}

export interface RecoveryCodeStatusResponse {
  remaining: number;
}

export interface PasswordResetChallengeResponse {
  resetToken: string;
}

export type LoginResponse =
  | AuthenticatedResponse
  | TwoFactorChallengeResponse
  | TwoFactorSetupChallengeResponse;

export interface RegisterResponse {
  challengeToken: string;
  two_factor: TwoFactorSetup;
  user: AuthUserDTO;
}
