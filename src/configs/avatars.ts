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

/** Fall back to the default when stored data predates the avatar column. */
export function normaliseAvatarId(value: unknown): AvatarId {
  return isAvatarId(value) ? value : DEFAULT_AVATAR_ID;
}
