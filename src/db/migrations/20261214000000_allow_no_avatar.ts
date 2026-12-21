import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  const hasUsers = await knex.schema.hasTable('users');
  if (!hasUsers) {
    return;
  }

  const hasAvatarId = await knex.schema.hasColumn('users', 'avatar_id');
  if (!hasAvatarId) {
    return;
  }

  await knex.raw('ALTER TABLE users ALTER COLUMN avatar_id DROP NOT NULL');
}

export async function down(knex: Knex): Promise<void> {
  const hasUsers = await knex.schema.hasTable('users');
  if (!hasUsers) {
    return;
  }

  const hasAvatarId = await knex.schema.hasColumn('users', 'avatar_id');
  if (!hasAvatarId) {
    return;
  }

  await knex('users').whereNull('avatar_id').update({ avatar_id: 'cipher' });
  await knex.raw('ALTER TABLE users ALTER COLUMN avatar_id SET NOT NULL');
}
