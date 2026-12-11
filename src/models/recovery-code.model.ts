export interface RecoveryCode {
  id: string;
  user_id: string;
  /** Keyed hash of the normalised code; the plaintext is never stored. */
  code_hash: string;
  used_at: Date | null;
  created_at: Date;
}
