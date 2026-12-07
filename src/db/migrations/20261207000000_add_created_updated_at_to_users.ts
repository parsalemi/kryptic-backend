import type { Knex } from "knex";


export async function up(knex: Knex): Promise<void> {
  const hasTable = await knex.schema.hasTable('users');
  if (!hasTable) {
    return;
  }

  const hasCreatedAt = await knex.schema.hasColumn('users', 'created_at');
  if (!hasCreatedAt) {
    await knex.schema.table('users', (table) => {
      table.timestamp('created_at').defaultTo(knex.fn.now());
    });
  }

  const hasUpdatedAt = await knex.schema.hasColumn('users', 'updated_at');
  if (!hasUpdatedAt) {
    await knex.schema.table('users', (table) => {
      table.timestamp('updated_at').defaultTo(knex.fn.now());
    });
  }
}


export async function down(knex: Knex): Promise<void> {
  await knex.schema.table('users', (table) => {
    table.dropColumn('created_at');
    table.dropColumn('updated_at');
  });
}
