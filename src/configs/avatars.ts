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

export function toAvatarId(value: unknown): AvatarId | null {
  return isAvatarId(value) ? value : null;
}
