import speakeasy from 'speakeasy';
import QRCode from 'qrcode';
import type { TwoFactorSetup } from '../models/auth.model.js';

export class TwoFactorService {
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
