import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  const hasUsers = await knex.schema.hasTable('users');
  if (!hasUsers) {
    return;
  }

  const hasAvatarId = await knex.schema.hasColumn('users', 'avatar_id');
  if (!hasAvatarId) {
    await knex.schema.alterTable('users', (table) => {
      table.string('avatar_id', 32).notNullable().defaultTo('cipher');
    });
  }

  const hasAvatarUrl = await knex.schema.hasColumn('users', 'avatar_url');
  if (hasAvatarUrl) {
    await knex.schema.alterTable('users', (table) => {
      table.dropColumn('avatar_url');
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  const hasAvatarId = await knex.schema.hasColumn('users', 'avatar_id');
  if (hasAvatarId) {
    await knex.schema.alterTable('users', (table) => {
      table.dropColumn('avatar_id');
    });
  }

  const hasAvatarUrl = await knex.schema.hasColumn('users', 'avatar_url');
  if (!hasAvatarUrl) {
    await knex.schema.alterTable('users', (table) => {
      table.string('avatar_url', 255).nullable();
    });
  }
}
