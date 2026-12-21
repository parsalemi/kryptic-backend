import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  const hasUsers = await knex.schema.hasTable('users');
  if (!hasUsers) {
    return;
  }
  const hasRole = await knex.schema.hasColumn('users', 'role');
  if (!hasRole) {
    return;
  }

  await knex.raw('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check');
  await knex.raw(
    "ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('user', 'admin', 'super_admin'))",
  );
}

export async function down(knex: Knex): Promise<void> {
  const hasRole = await knex.schema.hasColumn('users', 'role');
  if (!hasRole) {
    return;
  }

  await knex('users').where('role', 'super_admin').update({ role: 'admin' });
  await knex.raw('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check');
  await knex.raw(
    "ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('user', 'admin'))",
  );
}
