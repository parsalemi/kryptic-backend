import crypto from 'crypto';

export class EncryptionService {
  private readonly AES_ALG = 'aes-256-gcm';
  private readonly RSA_PADDING = crypto.constants.RSA_PKCS1_OAEP_PADDING;
  private readonly RSA_HASH = 'sha256';

  generateAESKey(): Buffer {
    return crypto.randomBytes(32);
  }

  generateIV(): Buffer {
    return crypto.randomBytes(16);
  }

  encryptAES(plainText: string, key: Buffer, iv: Buffer): { cipherText: Buffer, authTag: Buffer } {
    const cipher = crypto.createCipheriv(this.AES_ALG, key, iv);
    const cipherText = Buffer.concat([
      cipher.update(plainText, 'utf-8'),
      cipher.final()
    ]);
    const authTag = cipher.getAuthTag();
    return { cipherText, authTag };
  }

  decryptAES(cipherText: Buffer, key: Buffer, iv: Buffer, authTag: Buffer): string {
    const decipher = crypto.createDecipheriv(this.AES_ALG, key, iv);
    decipher.setAuthTag(authTag);
    const plainText = Buffer.concat([
      decipher.update(cipherText),
      decipher.final()
    ]);
    return plainText.toString('utf-8');
  }

  encryptRSA(plainText: Buffer, publicKey: string): Buffer {
    return crypto.publicEncrypt(
      {
        key: publicKey,
        padding: this.RSA_PADDING,
        oaepHash: this.RSA_HASH
      },
      plainText
    );
  }

  decryptRSA(cipherText: Buffer, privateKey: string): Buffer {
    return crypto.privateDecrypt(
      {
        key: privateKey,
        padding: this.RSA_PADDING,
        oaepHash: this.RSA_HASH
      },
      cipherText
    )
  }

  generateKeyPair(): { publicKey: string, privateKey: string } {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa' as any, {
      modolusLength: 4096,
      publicKeyEncoding: {
        type: 'spki',
        format: 'pem'
      },
      privateKeyEncoding: {
        type: 'pkcs8',
        format: 'pem'
      }
    });

    return { publicKey, privateKey };
  }

  encryptMessage(message: string, sessionKey: Buffer, iv: Buffer): {
    encryptedMessage: string;
    iv: string;
    authTag: string;
  } {
    const { cipherText, authTag } = this.encryptAES(message, sessionKey, iv);
    return {
      encryptedMessage: cipherText.toString('base64'),
      iv: iv.toString('base64'),
      authTag: authTag.toString('base64')
    };
  }

  decryptMessage(encryptedMessage: string, iv: string, authTag: string, sessionKey: Buffer): string {
    const cipherText = Buffer.from(encryptedMessage, 'base64');
    const ivBuffer = Buffer.from(iv, 'base64');
    const authTahBuffer = Buffer.from(authTag, 'base64');

    return this.decryptAES(cipherText, sessionKey, ivBuffer, authTahBuffer);
  }

  encryptSessionKey(sessionKey: Buffer, recipientPublicKey: string): string {
    const encrypted = this.encryptRSA(sessionKey, recipientPublicKey);
    return encrypted.toString('base64');
  }

  decryptSessionKey(encryptedSessionKey: string, recipientPrivateKey: string): Buffer {
    const encryptedBuffer = Buffer.from(encryptedSessionKey, 'base64');
    return this.decryptRSA(encryptedBuffer, recipientPrivateKey);
  }

  generateMediaKey(): Buffer {
    return crypto.randomBytes(32);
  }

  encryptMedia(fileBuffer: Buffer, key: Buffer): { encrypted: Buffer, iv: Buffer, authTag: Buffer } {
    const iv = this.generateIV();
    const cipher = crypto.createCipheriv(this.AES_ALG, key, iv);
    const encrypted = Buffer.concat([
      cipher.update(fileBuffer),
      cipher.final()
    ]);
    const authTag = cipher.getAuthTag();
    return { encrypted, iv, authTag };
  }

  decryptMedia(encryptedBuffer: Buffer, key: Buffer, iv: Buffer, authTag: Buffer): Buffer {
    const decipher = crypto.createDecipheriv(this.AES_ALG, key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([
      decipher.update(encryptedBuffer),
      decipher.final()
    ]);
  }
}
