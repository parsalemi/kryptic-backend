import type { Knex } from 'knex';

/**
 * Accounts are now username-only. Drop the email column and the unused
 * `two_factor_auth` table (TOTP lives on the users row), so no personal email
 * address is stored anywhere.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('users', (table) => {
    table.dropColumn('email');
  });

  await knex.schema.dropTableIfExists('two_factor_auth');
}

export async function down(knex: Knex): Promise<void> {
  // Email contents cannot be restored; keep the column nullable for compatibility.
  await knex.schema.alterTable('users', (table) => {
    table.string('email', 50).nullable();
  });
}
