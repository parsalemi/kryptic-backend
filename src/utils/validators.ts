import { isMediaType } from '../configs/media.js';
import type { MediaType } from '../models/media.model.js';
import { ApiError } from './api-error.js';
import { isValidUuid } from './helpers.js';

export const MAX_MESSAGE_CONTENT_LENGTH = 10000;
export const MAX_ENCRYPTION_FIELD_LENGTH = 16384;
export const DEFAULT_MESSAGE_LIMIT = 50;
export const MIN_MESSAGE_LIMIT = 1;
export const MAX_MESSAGE_LIMIT = 100;

export interface MessageSendPayload {
  receiver_id?: unknown;
  content?: unknown;
  session_key?: unknown;
  sender_key?: unknown;
  iv?: unknown;
  auth_tag?: unknown;
  resent_from_message_id?: unknown;
  media_id?: unknown;
  media_type?: unknown;
}

export interface ValidatedMessageSendPayload {
  receiver_id: string;
  content: string;
  session_key: string;
  sender_key?: string;
  iv: string;
  auth_tag: string;
  resent_from_message_id?: string;
  media_id?: string;
  media_type?: MediaType;
}

function invalidField(field: string): ApiError {
  return new ApiError(400, `INVALID_${field.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`, `Invalid ${field}`);
}

function requiredString(
  value: unknown,
  message: string,
  maxLength = MAX_ENCRYPTION_FIELD_LENGTH,
): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ApiError(400, 'FIELD_REQUIRED', message);
  }
  if (value.length > maxLength) {
    throw new ApiError(400, 'INVALID_REQUEST', 'Invalid request data');
  }
  return value;
}

export function validateMessageContent(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ApiError(400, 'MESSAGE_CONTENT_REQUIRED', 'Message content is required');
  }
  if (value.length > MAX_MESSAGE_CONTENT_LENGTH) {
    throw new ApiError(400, 'MESSAGE_CONTENT_TOO_LONG', 'Message content too long');
  }
  return value;
}

export function validateUuidField(
  value: unknown,
  code: string,
  message: string,
): string {
  if (!isValidUuid(value)) {
    throw new ApiError(400, code, message);
  }
  return value;
}

export function validateSendMessagePayload(input: MessageSendPayload): ValidatedMessageSendPayload {
  const receiverIdRaw = input.receiver_id;
  if (typeof receiverIdRaw !== 'string' || receiverIdRaw.trim().length === 0) {
    throw new ApiError(400, 'RECEIVER_ID_REQUIRED', 'receiverId is required');
  }
  const receiverId = validateUuidField(
    receiverIdRaw,
    'USER_ID_INVALID',
    'Invalid user ID',
  );
  const content = validateMessageContent(input.content);
  const sessionKey = requiredString(input.session_key, 'sessionKey is required');
  const iv = requiredString(input.iv, 'iv is required');
  const authTag = requiredString(input.auth_tag, 'authTag is required');

  let senderKey: string | undefined;
  if (input.sender_key !== undefined) {
    if (typeof input.sender_key !== 'string') {
      throw new ApiError(400, 'INVALID_REQUEST', 'senderKey must be a string');
    }
    if (input.sender_key.length > MAX_ENCRYPTION_FIELD_LENGTH) {
      throw invalidField('senderKey');
    }
    senderKey = input.sender_key;
  }

  let resentFromMessageId: string | undefined;
  if (input.resent_from_message_id !== undefined) {
    if (!isValidUuid(input.resent_from_message_id)) {
      throw new ApiError(
        400,
        'RESENT_FROM_ID_INVALID',
        'resentFromMessageId must be a valid UUID',
      );
    }
    resentFromMessageId = input.resent_from_message_id;
  }

  let mediaId: string | undefined;
  let mediaType: MediaType | undefined;
  const hasMediaId = input.media_id !== undefined;
  const hasMediaType = input.media_type !== undefined;
  if (hasMediaId || hasMediaType) {
    if (!hasMediaId) {
      throw invalidField('mediaId');
    }
    mediaId = validateUuidField(input.media_id, 'MEDIA_ID_INVALID', 'Invalid media id');
    if (!isMediaType(input.media_type)) {
      throw new ApiError(
        400,
        'MEDIA_TYPE_INVALID',
        'mediaType must be image, video, audio or file',
      );
    }
    mediaType = input.media_type;
  }

  return {
    receiver_id: receiverId,
    content,
    session_key: sessionKey,
    ...(senderKey !== undefined && { sender_key: senderKey }),
    iv,
    auth_tag: authTag,
    ...(resentFromMessageId !== undefined && {
      resent_from_message_id: resentFromMessageId,
    }),
    ...(mediaId !== undefined && { media_id: mediaId }),
    ...(mediaType !== undefined && { media_type: mediaType }),
  };
}

export interface Pagination {
  limit: number;
  offset: number;
}

export function parsePagination(
  limitRaw: unknown,
  offsetRaw: unknown,
  defaults: { limit?: number; offset?: number } = {},
): Pagination {
  const defaultLimit = defaults.limit ?? DEFAULT_MESSAGE_LIMIT;
  const defaultOffset = defaults.offset ?? 0;

  const parsedLimit = Number.parseInt(String(limitRaw ?? defaultLimit), 10);
  const parsedOffset = Number.parseInt(String(offsetRaw ?? defaultOffset), 10);

  const limit = Number.isFinite(parsedLimit)
    ? Math.min(Math.max(parsedLimit, MIN_MESSAGE_LIMIT), MAX_MESSAGE_LIMIT)
    : defaultLimit;
  const offset = Number.isFinite(parsedOffset) ? Math.max(parsedOffset, 0) : defaultOffset;

  return { limit, offset };
}
