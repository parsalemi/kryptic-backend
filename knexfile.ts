import dotenv from 'dotenv';
import knex from 'knex';

type Knex = knex.Knex.Config;

dotenv.config({path: `.env.${process.env['NODE_ENV'] || 'development'}`});


const development: Knex = {
  client: 'postgresql',
  connection: {
    host: process.env['DB_HOST']!,
    port: parseInt(process.env['DB_PORT'] || '5432', 10),
    database: process.env['DB_NAME']!,
    user: process.env['DB_USER']!,
    password: process.env['DB_PASSWORD']!
  },
  pool: {
    min: parseInt(process.env['DB_POOL_MIN'] || '2', 10),
    max: parseInt(process.env['DB_POOL_MAX'] || '10', 10),
  },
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
  connection: {
    host: process.env['DB_HOST']!,
    port: parseInt(process.env['DB_PORT'] || '5432', 10),
    database: process.env['DB_NAME']!,
    user: process.env['DB_USER']!,
    password: process.env['DB_PASSWORD']!,
  },
  pool: {
    min: parseInt(process.env['DB_POOL_MIN'] || '2', 10),
    max: parseInt(process.env['DB_POOL_MAX'] || '10', 10),
  },
  // tsc compiles with rootDir "./", so src/** becomes dist/src/**.
  migrations: {
    directory: './dist/src/db/migrations',
    tableName: 'knex_migrations',
  },
  seeds: {
    directory: './dist/src/db/seeds'
  }
}

export default {development, production};
