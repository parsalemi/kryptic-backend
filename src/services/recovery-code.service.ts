import { createHmac, randomInt } from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import dotenv from 'dotenv';

dotenv.config({ path: `.env.${process.env['NODE_ENV']}` });

/**
 * Human-friendly alphabet without look-alike characters (no I, O, 0 or 1).
 * 12 characters give 60 bits of entropy, which is why a fast keyed hash is
 * sufficient instead of a deliberately slow password hash.
 */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 12;
const GROUP_SIZE = 4;

export const RECOVERY_CODE_COUNT = 10;

export interface GeneratedRecoveryCode {
  id: string;
  /** Plaintext, returned to the user exactly once. */
  code: string;
  /** Keyed hash persisted in the database. */
  code_hash: string;
}

function pepper(): string {
  const configured = process.env['RECOVERY_CODE_PEPPER'];
  if (configured && configured.trim()) {
    return configured;
  }
  return `${process.env['JWT_SECRET'] || 'kryptic'}:recovery-codes`;
}

/** Uppercase and strip spaces/dashes so users can paste codes freely. */
export function normaliseRecoveryCode(input: string): string {
  return input.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

/**
 * Keyed HMAC-SHA256. The pepper keeps a database dump from being brute-forced
 * offline without the application secret.
 */
export function hashRecoveryCode(code: string): string {
  return createHmac('sha256', pepper())
    .update(normaliseRecoveryCode(code))
    .digest('hex');
}

function randomCode(): string {
  let raw = '';
  for (let index = 0; index < CODE_LENGTH; index += 1) {
    raw += ALPHABET.charAt(randomInt(0, ALPHABET.length));
  }

  const groups: string[] = [];
  for (let index = 0; index < raw.length; index += GROUP_SIZE) {
    groups.push(raw.slice(index, index + GROUP_SIZE));
  }
  return groups.join('-');
}

export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): GeneratedRecoveryCode[] {
  return Array.from({ length: count }, () => {
    const code = randomCode();
    return { id: uuidv4(), code, code_hash: hashRecoveryCode(code) };
  });
}
