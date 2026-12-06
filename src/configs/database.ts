export const DB = {
  POOL_MIN: parseInt(process.env['DB_POOL_MIN'] || '2', 10),
  POOL_MAX: parseInt(process.env['DB_POOL_MAX'] || '10', 10),
} as const;
