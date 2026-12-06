import { isValidUuid } from './helpers.js';

export function validatePagination(limit?: string, offset?: string): {
  limit: number;
  offset: number;
  error?: string;
} {
  const parsedLimit = limit ? parseInt(limit, 10) : undefined;
  const parsedOffset = offset ? parseInt(offset, 10) : undefined;

  if (parsedLimit !== undefined && (parsedLimit < 1 || parsedLimit > 100)) {
    return { limit: 50, offset: 0, error: 'Limit must be between 1 and 100' };
  }

  if (parsedOffset !== undefined && parsedOffset < 0) {
    return { limit: 50, offset: 0, error: 'Offset must be non-negative' };
  }

  return {
    limit: parsedLimit ?? 50,
    offset: parsedOffset ?? 0,
  };
}

export function validateMessageContent(content: string): { valid: boolean; error?: string } {
  if (!content || content.trim().length === 0) {
    return { valid: false, error: 'Message content is required' };
  }
  if (content.length > 10000) {
    return { valid: false, error: 'Message content too long' };
  }
  return { valid: true };
}

export function validateUuid(id: string, fieldName: string): { valid: boolean; error?: string } {
  if (!isValidUuid(id)) {
    return { valid: false, error: `Invalid ${fieldName}` };
  }
  return { valid: true };
}
