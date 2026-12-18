import type { Knex } from 'knex';

/**
 * Account roles for the admin panel.
 *
 * Existing accounts become regular `user`s; the bootstrap admin is promoted
 * from `ADMIN_USERNAME` / `ADMIN_PASSWORD` when the backend starts.
 */
export async function up(knex: Knex): Promise<void> {
  const hasUsers = await knex.schema.hasTable('users');
  if (!hasUsers) {
    return;
  }

  const hasRole = await knex.schema.hasColumn('users', 'role');
  if (!hasRole) {
    await knex.schema.alterTable('users', (table) => {
      table.string('role', 16).notNullable().defaultTo('user');
      table.index('role', 'idx_users_role');
    });
  }

  await knex.raw('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check');
  await knex.raw(
    "ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('user', 'admin'))",
  );
}

export async function down(knex: Knex): Promise<void> {
  const hasRole = await knex.schema.hasColumn('users', 'role');
  if (!hasRole) {
    return;
  }

  await knex.raw('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check');
  await knex.schema.alterTable('users', (table) => {
    table.dropIndex('role', 'idx_users_role');
    table.dropColumn('role');
  });
}
