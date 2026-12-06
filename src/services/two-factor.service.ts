import speakeasy from 'speakeasy';

export class TwoFactorService {
  /**
   * Generate a TOTP secret for a user enabling 2FA.
   */
  generateSecret(): { secret: string; otpauthUrl: string } {
    const secret = speakeasy.generateSecret({
      name: 'Kryptic',
      issuer: 'Kryptic',
    });

    return {
      secret: secret.base32!,
      otpauthUrl: secret.otpauth_url!,
    };
  }

  /**
   * Verify a TOTP token against a user's secret.
   */
  verifyToken(token: string, secret: string): boolean {
    return speakeasy.totp.verify({
      secret,
      encoding: 'base32',
      token,
    });
  }

  /**
   * Generate backup codes for 2FA recovery.
   */
  generateBackupCodes(count = 8): string[] {
    const codes: string[] = [];
    for (let i = 0; i < count; i++) {
      codes.push(
        Array.from({ length: 8 }, () =>
          'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[
            Math.floor(Math.random() * 36)
          ],
        ).join(''),
      );
    }
    return codes;
  }
}

export const twoFactorService = new TwoFactorService();
