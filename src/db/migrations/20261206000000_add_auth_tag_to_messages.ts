import type { Knex } from "knex";


export async function up(knex: Knex): Promise<void> {
  await knex.schema.table('messages', (table) => {
    table.string('auth_tag', 64).notNullable().defaultTo('');
    table.index('auth_tag', 'idx_messages_auth_tag');
  });
}


export async function down(knex: Knex): Promise<void> {
  await knex.schema.table('messages', (table) => {
    table.dropIndex('idx_messages_auth_tag');
    table.dropColumn('auth_tag');
  });
}
