import speakeasy from 'speakeasy';
import QRCode from 'qrcode';
import type { TwoFactorSetup } from '../models/auth.model.js';

/**
 * Time-based one-time passwords (RFC 6238) for Google Authenticator and other
 * compatible apps. No external service or key is involved: the server and the
 * authenticator app share the generated secret.
 */
export class TwoFactorService {
  /**
   * Create a new secret and the material the client needs to enrol an app:
   * the Base32 secret for manual entry and a QR data URL for scanning.
   */
  async generateSetup(username: string): Promise<TwoFactorSetup> {
    const generated = speakeasy.generateSecret({
      name: `Kryptic:${username}`,
      issuer: 'Kryptic',
      length: 20,
    });

    if (!generated.base32) {
      throw new Error('Failed to generate a two-factor secret');
    }
    return this.describeSetup(username, generated.base32);
  }

  /**
   * Rebuild the enrolment material for a secret that is already stored (for
   * example when a user abandons registration and signs in again later).
   */
  async describeSetup(username: string, secret: string): Promise<TwoFactorSetup> {
    const otpauthUrl = speakeasy.otpauthURL({
      secret,
      label: `Kryptic:${username}`,
      issuer: 'Kryptic',
      encoding: 'base32',
    });

    const qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
      margin: 1,
      width: 256,
      errorCorrectionLevel: 'M',
    });

    return { secret, otpauthUrl, qrDataUrl };
  }

  /**
   * Verify a 6-digit code. A one-step window tolerates small clock drift.
   */
  verifyToken(token: string, secret: string): boolean {
    if (!/^\d{6}$/.test(token)) {
      return false;
    }
    return speakeasy.totp.verify({
      secret,
      encoding: 'base32',
      token,
      window: 1,
    });
  }
}

export const twoFactorService = new TwoFactorService();
