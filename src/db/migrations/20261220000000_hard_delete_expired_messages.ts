import type { Knex } from 'knex';

// Retention trigger: soft-deleted rows, read messages after 30 minutes, unread after 7 days.
// Pending resend requests protect the source message from deletion.
export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasTable('messages'))) {
    return;
  }

  await knex.raw('DELETE FROM messages WHERE is_deleted = true');

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_messages_cleanup_unread
    ON messages (created_at)
    WHERE is_read = false
  `);

  await knex.raw(`
    CREATE OR REPLACE FUNCTION delete_read_messages()
    RETURNS TRIGGER AS $$
    BEGIN
      DELETE FROM messages
      WHERE NOT EXISTS (
          SELECT 1 FROM resend_requests rr
          WHERE rr.message_id = messages.id AND rr.status = 'pending'
        )
        AND (
          is_deleted = true
          OR (is_read = true AND read_at < (NOW() - INTERVAL '30 minutes'))
          OR (is_read = false AND created_at < (NOW() - INTERVAL '7 days'))
        );
      RETURN NULL;
    END;
    $$ LANGUAGE plpgsql;
  `);
}

export async function down(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasTable('messages'))) {
    return;
  }

  await knex.raw(`
    CREATE OR REPLACE FUNCTION delete_read_messages()
    RETURNS TRIGGER AS $$
    BEGIN
      DELETE FROM messages
      WHERE is_read = true
        AND read_at < (NOW() - INTERVAL '30 minutes')
        AND is_deleted = false
        AND NOT EXISTS (
          SELECT 1 FROM resend_requests rr
          WHERE rr.message_id = messages.id AND rr.status = 'pending'
        );
      RETURN NULL;
    END;
    $$ LANGUAGE plpgsql;
  `);

  await knex.raw('DROP INDEX IF EXISTS idx_messages_cleanup_unread');
}
