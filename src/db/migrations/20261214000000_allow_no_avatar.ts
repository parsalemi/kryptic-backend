import type { Knex } from 'knex';

/**
 * Allow accounts to have no avatar.
 *
 * `null` now means "use the username initial", while existing rows keep their
 * stored id. The column default stays `cipher` so new accounts still start with
 * an artwork avatar.
 */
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
