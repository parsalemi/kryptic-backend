import type { Knex } from 'knex';

/**
 * Store the session key wrapped for the sender as well as the recipient.
 *
 * Without this, a user cannot decrypt their own sent messages after a reload:
 * the only stored `session_key` is wrapped with the recipient's public key.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('messages', (table) => {
    table.text('sender_key').nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('messages', (table) => {
    table.dropColumn('sender_key');
  });
}
