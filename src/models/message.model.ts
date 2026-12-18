import type { MediaType } from './media.model.js';

export type ResendRequestStatus = 'pending' | 'sent' | 'dismissed';

export interface Message {
  id: string;
  sender_id: string;
  receiver_id: string;
  content: string;
  session_key: string;
  sender_key?: string | null;
  iv: string;
  auth_tag: string;
  /** Source message when this row is a re-encrypted resend. */
  resent_from_message_id?: string | null;
  media_id?: string | null;
  media_type?: MediaType | null;
  media_path?: string | null;
  media_enc_key?: string | null;
  is_read: boolean;
  read_at?: Date;
  is_delivered: boolean;
  delivered_at?: Date;
  deleted_at?: Date;
  is_deleted: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface MessageCreateDTO {
  sender_id: string;
  receiver_id: string;
  content: string;
  session_key: string;
  sender_key?: string;
  iv: string;
  auth_tag: string;
  resent_from_message_id?: string;
  media_id?: string;
  media_type?: MediaType;
  media_path?: string;
}

export interface MessageMarkReadDTO {
  messageId: string;
  readerId: string;
}

export interface MessageQueryFilters {
  senderId?: string;
  receiverId?: string;
  isRead?: boolean;
  isDeleted?: boolean;
  limit?: number;
  offset?: number;
}

export interface ResendRequestRow {
  id: string;
  message_id: string;
  requester_id: string;
  requester_username?: string | null;
  sender_id: string;
  status: ResendRequestStatus;
  created_at: Date | string;
  updated_at: Date | string;
  resolved_at?: Date | string | null;
}

/** Wire shape returned by the resend-request endpoints and socket events. */
export interface ResendRequestDTO {
  id: string;
  message_id: string;
  requester_id: string;
  requester_username: string | null;
  sender_id: string;
  status: ResendRequestStatus;
  created_at: Date | string;
  updated_at: Date | string;
  resolved_at: Date | string | null;
  message?: Message;
}
