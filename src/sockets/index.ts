import { Server, Socket } from 'socket.io';
import { JWTService } from '../configs/jwt.js';
import { toErrorPayload } from '../utils/api-error.js';
import { isValidUuid } from '../utils/helpers.js';
import { messageService } from '../services/message.service.js';
import { userService } from '../services/user.service.js';
import userDB from '../db/queries/user.queries.js';
import { authEvents } from '../events/auth.events.js';
import { bindSocketServer, emitToConversation, emitToUser } from './emitter.js';

type UserStatus = 'online' | 'offline' | 'busy' | 'away';

export interface AuthenticatedSocket extends Socket {
  userId?: string;
  user?: {
    userId: string;
    username: string;
  };
}

async function setPresence(io: Server, userId: string, status: UserStatus): Promise<void> {
  try {
    await userService.updateStatus(userId, status);
  } catch (error) {
    console.error(`[socket] failed to update presence for ${userId}:`, error);
  }
  io.emit('presence_update', { userId, status });
}

async function authenticate(
  socket: AuthenticatedSocket,
  next: (err?: Error) => void,
): Promise<void> {
  try {
    const token = (socket.handshake.auth as { token?: string })?.token;
    if (!token) {
      next(new Error('Authentication token required'));
      return;
    }

    const payload = JWTService.verifyAccessToken(token);
    const user = await userDB.getUserById(payload.userId);
    if (!user || user.token_version !== payload.tokenVersion) {
      next(new Error('Invalid or expired access token'));
      return;
    }

    socket.userId = payload.userId;
    socket.user = {
      userId: payload.userId,
      username: payload.username,
    };

    next();
  } catch (error) {
    next(new Error('Invalid or expired access token'));
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function parseTypingPayload(
  data: unknown,
): { conversationId: string; receiverId: string } | null {
  const record = asRecord(data);
  const conversationId = record['conversationId'];
  const receiverId = record['receiverId'];
  if (
    typeof conversationId !== 'string' ||
    conversationId.length === 0 ||
    conversationId.length > 100
  ) {
    return null;
  }
  if (!isValidUuid(receiverId)) {
    return null;
  }
  return { conversationId, receiverId };
}

export function initSockets(io: Server): void {
  bindSocketServer(io);
  io.use(authenticate);

  const socketsByUser = new Map<string, Set<AuthenticatedSocket>>();

  authEvents.onCredentialsChanged((userId) => {
    const sockets = socketsByUser.get(userId);
    if (!sockets) {
      return;
    }
    for (const socket of sockets) {
      socket.disconnect(true);
    }
    socketsByUser.delete(userId);
  });

  io.on('connection', (socket: AuthenticatedSocket) => {
    const userId = socket.userId as string;

    let userSockets = socketsByUser.get(userId);
    if (!userSockets) {
      userSockets = new Set();
      socketsByUser.set(userId, userSockets);
    }
    userSockets.add(socket);

    socket.join(`user:${userId}`);

    void setPresence(io, userId, 'online');

    socket.on('join_conversation', (otherUserId: unknown) => {
      if (!isValidUuid(otherUserId) || otherUserId === userId) {
        return;
      }
      const room = [userId, otherUserId].sort().join(':');
      void socket.join(`conv:${room}`);
    });

    socket.on(
      'send_message',
      async (
        payload: unknown,
        callback?: (
          result: { ok: boolean; messageId?: string; error?: string; code?: string },
        ) => void,
      ) => {
        const senderId = socket.userId as string;
        try {
          const data = asRecord(payload);
          const { message, resolvedResendRequests } = await messageService.sendMessage(
            senderId,
            {
              receiver_id: data['receiverId'],
              content: data['content'],
              session_key: data['sessionKey'],
              ...(data['senderKey'] !== undefined && { sender_key: data['senderKey'] }),
              ...(data['resentFromMessageId'] !== undefined && {
                resent_from_message_id: data['resentFromMessageId'],
              }),
              iv: data['iv'],
              auth_tag: data['authTag'],
              ...(data['mediaId'] !== undefined && { media_id: data['mediaId'] }),
              ...(data['mediaType'] !== undefined && { media_type: data['mediaType'] }),
            },
          );

          const room = [senderId, message.receiver_id].sort().join(':');
          const event = { message, conversationId: room };
          emitToConversation(senderId, message.receiver_id, 'message_received', event);
          emitToUser(message.receiver_id, 'new_message', event);

          for (const request of resolvedResendRequests) {
            const resolvedEvent = { request };
            emitToUser(request.requester_id, 'resend_request_resolved', resolvedEvent);
            emitToUser(request.sender_id, 'resend_request_resolved', resolvedEvent);
          }

          callback?.({ ok: true, messageId: message.id });
        } catch (error) {
          console.error('[socket] send_message error:', error);
          const errorPayload = toErrorPayload(error);
          callback?.({
            ok: false,
            code: errorPayload.code,
            error: errorPayload.message,
          });
        }
      },
    );

    socket.on(
      'mark_read',
      async (
        payload: unknown,
        callback?: (result: { ok: boolean; error?: string; code?: string }) => void,
      ) => {
        const readerId = socket.userId as string;
        try {
          const data = asRecord(payload);
          const { message, changed } = await messageService.markMessageAsRead({
            messageId: data['messageId'] as string,
            readerId,
          });

          if (changed) {
            emitToUser(message.sender_id, 'message_read', {
              messageId: message.id,
              readerId,
              readAt: message.read_at
                ? new Date(message.read_at).toISOString()
                : new Date().toISOString(),
            });
          }

          callback?.({ ok: true });
        } catch (error) {
          console.error('[socket] mark_read error:', error);
          const errorPayload = toErrorPayload(error);
          callback?.({
            ok: false,
            code: errorPayload.code,
            error: errorPayload.message,
          });
        }
      },
    );

    socket.on('typing_start', (data: unknown) => {
      const typing = parseTypingPayload(data);
      if (!typing || typing.receiverId === socket.userId) {
        return;
      }
      emitToUser(typing.receiverId, 'typing_start', {
        conversationId: typing.conversationId,
        senderId: socket.userId,
      });
    });

    socket.on('typing_stop', (data: unknown) => {
      const typing = parseTypingPayload(data);
      if (!typing || typing.receiverId === socket.userId) {
        return;
      }
      emitToUser(typing.receiverId, 'typing_stop', {
        conversationId: typing.conversationId,
        senderId: socket.userId,
      });
    });

    socket.on('disconnect', async () => {
      const userSockets = socketsByUser.get(userId);
      if (userSockets) {
        userSockets.delete(socket);
        if (userSockets.size === 0) {
          socketsByUser.delete(userId);
        }
      }

      const remaining = await io.in(`user:${userId}`).fetchSockets();
      if (remaining.length === 0) {
        void setPresence(io, userId, 'offline');
      }
    });
  });
}
