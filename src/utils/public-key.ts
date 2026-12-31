import { createPublicKey } from 'node:crypto';
import { ApiError } from './api-error.js';

export function normalizePublicKey(input: string): string {
  const pem = input.trim().replace(/\r\n/g, '\n');
  const hasPublicKeyFrame =
    /-----BEGIN (RSA )?PUBLIC KEY-----/.test(pem) &&
    /-----END (RSA )?PUBLIC KEY-----/.test(pem);
  if (!hasPublicKeyFrame) {
    throw new ApiError(400, 'PUBLIC_KEY_NOT_PEM', 'Public key is not a valid PEM key');
  }

  let publicKey;
  try {
    publicKey = createPublicKey(pem);
  } catch {
    throw new ApiError(400, 'PUBLIC_KEY_NOT_PEM', 'Public key is not a valid PEM key');
  }

  if (publicKey.asymmetricKeyType !== 'rsa') {
    throw new ApiError(400, 'PUBLIC_KEY_NOT_RSA', 'Public key must be an RSA key');
  }

  return pem;
}
