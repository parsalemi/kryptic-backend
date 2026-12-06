export const ENCRYPTION = {
  AES: {
    ALGORITHM: 'aes-256-gcm',
    KEY_LENGTH: 32,   // bytes (256 bits)
    IV_LENGTH: 16,    // bytes (128 bits)
    AUTH_TAG_LENGTH: 16, // bytes
  } as const,
  RSA: {
    KEY_SIZE: 4096,
    PADDING: 'pkcs1_oaep',
    HASH: 'sha256',
  } as const,
} as const;

export type AesAlgorithm = typeof ENCRYPTION.AES.ALGORITHM;
export type RsaKeySize = typeof ENCRYPTION.RSA.KEY_SIZE;
