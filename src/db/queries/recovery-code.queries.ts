import { RecoveryCode } from '../../models/recovery-code.model.js';
import knex from '../knex.js';

function getUnusedByHash(codeHash: string): Promise<RecoveryCode | undefined> {
  return knex('recovery_codes')
    .where('code_hash', codeHash)
    .whereNull('used_at')
    .first();
}

function countUnused(userId: string): Promise<number> {
  return knex('recovery_codes')
    .where('user_id', userId)
    .whereNull('used_at')
    .count<{ count: string }[]>({ count: '*' })
    .then((rows) => Number(rows[0]?.count ?? 0));
}

/**
 * Replace a user's codes atomically: old codes stop working the moment a new
 * set is generated, and a half-written set is never left behind.
 */
function replaceAll(
  userId: string,
  rows: Array<Pick<RecoveryCode, 'id' | 'code_hash'>>,
): Promise<void> {
  return knex.transaction(async (trx) => {
    await trx('recovery_codes').where('user_id', userId).del();
    if (rows.length > 0) {
      await trx('recovery_codes').insert(
        rows.map((row) => ({
          id: row.id,
          user_id: userId,
          code_hash: row.code_hash,
          created_at: trx.fn.now(),
        })),
      );
    }
  });
}

/**
 * Consume a code and reset the password in one transaction:
 *   - the code is marked used exactly once,
 *   - the password hash is replaced,
 *   - the token version is bumped,
 *   - every existing session is revoked.
 */
function consumeAndResetPassword(
  userId: string,
  codeId: string,
  passwordHash: string,
): Promise<void> {
  return knex.transaction(async (trx) => {
    const consumed = await trx('recovery_codes')
      .where({ id: codeId, user_id: userId })
      .whereNull('used_at')
      .update({ used_at: trx.fn.now() });

    if (!consumed) {
      throw new Error('Recovery code already used');
    }

    await trx('users')
      .where('id', userId)
      .update({
        password: passwordHash,
        token_version: trx.raw('token_version + 1'),
        updated_at: trx.fn.now(),
      });

    await trx('sessions')
      .where('user_id', userId)
      .where('is_revoked', false)
      .update({ is_revoked: true, updated_at: trx.fn.now() });
  });
}

export default {
  getUnusedByHash,
  countUnused,
  replaceAll,
  consumeAndResetPassword,
};
