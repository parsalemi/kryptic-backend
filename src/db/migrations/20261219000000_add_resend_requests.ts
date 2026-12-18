import type { Knex } from 'knex';

/**
 * Persistent "please resend" requests for messages that cannot be decrypted
 * after a browser lost (or replaced) its private key.
 *
 * - A recipient creates one request per unreadable incoming message.
 * - The sender sees pending requests (also after being offline) and can resend
 *   their own decrypted copy encrypted for the recipient's current public key,
 *   or dismiss the request.
 * - While a request is pending, the source message is protected from the
 *   30-minute read-message cleanup so there is something to resend.
 * - A resend creates a new message and records `resent_from_message_id` so the
 *   recipient can tag it as resent instead of rewriting the old bubble.
 */
export async function up(knex: Knex): Promise<void> {
  const hasMessages = await knex.schema.hasTable('messages');
  if (!hasMessages) {
    return;
  }

  const hasResendRequests = await knex.schema.hasTable('resend_requests');
  if (!hasResendRequests) {
    await knex.schema.createTable('resend_requests', (table) => {
      table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
      table
        .uuid('message_id')
        .notNullable()
        .references('id')
        .inTable('messages')
        .onDelete('CASCADE');
      table
        .uuid('requester_id')
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table
        .uuid('sender_id')
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.string('status', 16).notNullable().defaultTo('pending');
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table.timestamp('resolved_at').nullable();

      table.unique(['message_id', 'requester_id'], {
        indexName: 'uq_resend_requests_message_requester',
      });
      table.index(['sender_id', 'status'], 'idx_resend_requests_sender_status');
      table.index('requester_id', 'idx_resend_requests_requester');
    });

    await knex.raw('ALTER TABLE resend_requests DROP CONSTRAINT IF EXISTS resend_requests_status_check');
    await knex.raw(
      "ALTER TABLE resend_requests ADD CONSTRAINT resend_requests_status_check CHECK (status IN ('pending', 'sent', 'dismissed'))",
    );
  }

  const hasResentFrom = await knex.schema.hasColumn('messages', 'resent_from_message_id');
  if (!hasResentFrom) {
    await knex.schema.alterTable('messages', (table) => {
      table
        .uuid('resent_from_message_id')
        .nullable()
        .references('id')
        .inTable('messages')
        .onDelete('SET NULL');
    });
  }

  // The original trigger hard-deleted every read message older than 30 minutes
  // whenever any message was marked read. Keep messages that still have a
  // pending resend request.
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
}

export async function down(knex: Knex): Promise<void> {
  const hasMessages = await knex.schema.hasTable('messages');
  if (!hasMessages) {
    return;
  }

  if (await knex.schema.hasColumn('messages', 'resent_from_message_id')) {
    await knex.schema.alterTable('messages', (table) => {
      table.dropColumn('resent_from_message_id');
    });
  }

  await knex.schema.dropTableIfExists('resend_requests');

  await knex.raw(`
    CREATE OR REPLACE FUNCTION delete_read_messages()
    RETURNS TRIGGER AS $$
    BEGIN
      DELETE FROM messages
      WHERE is_read = true AND read_at < (NOW() - INTERVAL '30 minutes') AND is_deleted = false;
      RETURN NULL;
    END;
    $$ LANGUAGE plpgsql;
  `);
}
