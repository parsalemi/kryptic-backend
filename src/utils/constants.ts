export const APP = {
  NAME: 'kryptic',
  VERSION: '1.0.0',
} as const;

export const PAGINATION = {
  DEFAULT_LIMIT: 50,
  MAX_LIMIT: 100,
  DEFAULT_OFFSET: 0,
} as const;

export const MESSAGE = {
  DELETE_AFTER_READ_MINUTES: 30,
  MAX_CONTENT_LENGTH: 10000,
} as const;

export const USER = {
  USERNAME_MIN: 3,
  USERNAME_MAX: 50,
  PASSWORD_MIN: 8,
} as const;
