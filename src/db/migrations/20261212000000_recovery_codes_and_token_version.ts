import type { Knex } from 'knex';

/**
 * Password recovery with one-time backup codes.
 *
 * `users.token_version` lets a password reset invalidate every access/refresh
 * token issued before the reset: new tokens carry the current version and the
 * auth middleware rejects older ones. Codes are stored only as keyed hashes.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('recovery_codes', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('user_id')
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.string('code_hash', 64).notNullable().unique();
    table.timestamp('used_at').nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.index(['user_id']);
  });

  await knex.schema.alterTable('users', (table) => {
    table.integer('token_version').notNullable().defaultTo(0);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('users', (table) => {
    table.dropColumn('token_version');
  });
  await knex.schema.dropTableIfExists('recovery_codes');
}
