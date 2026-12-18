import type { Knex } from 'knex';

/**
 * Add the `super_admin` role.
 *
 * The super admin is the single account configured through `ADMIN_USERNAME`;
 * it is the only role allowed to add or remove admins. Existing admins keep
 * the `admin` role and can still use the panel, but cannot manage roles.
 */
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

  // The old constraint does not accept `super_admin`, so demote first.
  await knex('users').where('role', 'super_admin').update({ role: 'admin' });
  await knex.raw('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check');
  await knex.raw(
    "ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('user', 'admin'))",
  );
}
