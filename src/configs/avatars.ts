/**
 * Closed set of profile avatars.
 *
 * Only the id is stored in the database; the matching artwork is bundled with
 * the frontend. Keeping the list closed means an account can never point other
 * clients at an arbitrary remote image URL.
 */
export const AVATAR_IDS = [
  'cipher',
  'ghost',
  'terminal',
  'shield',
  'mask',
  'vault',
  'network',
  'signal',
  'analyst',
  'operator',
  'engineer',
  'runner',
  'cryptographer',
  'guardian',
  'archivist',
  'scout',
] as const;

export type AvatarId = (typeof AVATAR_IDS)[number];

export const DEFAULT_AVATAR_ID: AvatarId = 'cipher';

export function isAvatarId(value: unknown): value is AvatarId {
  return typeof value === 'string' && (AVATAR_IDS as readonly string[]).includes(value);
}

/**
 * A stored avatar value.
 *
 * `null` means the account deliberately has no avatar (the client falls back to
 * the username's initial). Unknown values from legacy or manually edited rows
 * are treated the same way rather than exposing an arbitrary id.
 */
export function toAvatarId(value: unknown): AvatarId | null {
  return isAvatarId(value) ? value : null;
}
