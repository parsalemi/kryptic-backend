import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import knex from 'knex';

type Knex = knex.Knex.Config;

function loadEnv(): void {
  const nodeEnv = process.env['NODE_ENV'] || 'development';
  const files = nodeEnv === 'development'
    ? ['.env.dev', '.env.development']
    : [`.env.${nodeEnv}`];

  for (const file of files) {
    const filePath = path.resolve(process.cwd(), file);
    if (!fs.existsSync(filePath)) {
      continue;
    }
    dotenv.config({ path: filePath, override: false });
    return;
  }
}

loadEnv();

function connection() {
  return {
    host: process.env['DB_HOST']!,
    port: parseInt(process.env['DB_PORT'] || '5432', 10),
    database: process.env['DB_NAME'] || process.env['POSTGRES_DB']!,
    user: process.env['DB_USER'] || process.env['POSTGRES_USER']!,
    password: process.env['DB_PASSWORD'] || process.env['POSTGRES_PASSWORD']!,
  };
}

function pool() {
  return {
    min: parseInt(process.env['DB_POOL_MIN'] || '2', 10),
    max: parseInt(process.env['DB_POOL_MAX'] || '10', 10),
  };
}

const development: Knex = {
  client: 'postgresql',
  connection: connection(),
  pool: pool(),
  migrations: {
    directory: './src/db/migrations',
    tableName: 'knex_migrations',
  },
  seeds: {
    directory: './src/db/seeds'
  }
}

const production: Knex = {
  client: 'postgresql',
  connection: connection(),
  pool: pool(),
  migrations: {
    directory: './dist/src/db/migrations',
    tableName: 'knex_migrations',
  },
  seeds: {
    directory: './dist/src/db/seeds'
  }
}

export default {development, production};
