export const ENCRYPTION = {
  AES: {
    ALGORITHM: 'aes-256-gcm',
    KEY_LENGTH: 32,
    IV_LENGTH: 16,
    AUTH_TAG_LENGTH: 16,
  } as const,
  RSA: {
    KEY_SIZE: 4096,
    PADDING: 'pkcs1_oaep',
    HASH: 'sha256',
  } as const,
} as const;

export type AesAlgorithm = typeof ENCRYPTION.AES.ALGORITHM;
export type RsaKeySize = typeof ENCRYPTION.RSA.KEY_SIZE;
