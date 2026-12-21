import { Server, Socket } from 'socket.io';
import { JWTService } from '../configs/jwt.js';
import { messageService } from '../services/message.service.js';
import { userService } from '../services/user.service.js';
import userDB from '../db/queries/user.queries.js';
import { authEvents } from '../events/auth.events.js';
import { bindSocketServer } from './emitter.js';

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
    console.log(`[socket] user connected: ${userId} (socket: ${socket.id})`);

    let userSockets = socketsByUser.get(userId);
    if (!userSockets) {
      userSockets = new Set();
      socketsByUser.set(userId, userSockets);
    }
    userSockets.add(socket);

    socket.join(`user:${userId}`);

    void setPresence(io, userId, 'online');

    socket.on(
      'join_conversation',
      (otherUserId: string) => {
        const room = [userId, otherUserId].sort().join(':');
        socket.join(`conv:${room}`);
        console.log(`[socket] ${userId} joined conversation ${room}`);
      },
    );

    socket.on(
      'send_message',
      async (
        payload: {
          receiverId: string;
          content: string;
          sessionKey: string;
          senderKey?: string;
          iv: string;
          authTag: string;
          resentFromMessageId?: string;
          mediaId?: string;
          mediaType?: 'image' | 'video' | 'audio' | 'file';
        },
        callback?: (result: { ok: boolean; messageId?: string; error?: string }) => void,
      ) => {
        const senderId = socket.userId as string;
        try {
          const { message, resolvedResendRequests } = await messageService.sendMessage(
            senderId,
            {
              receiver_id: payload.receiverId,
              content: payload.content,
              session_key: payload.sessionKey,
              ...(payload.senderKey !== undefined && { sender_key: payload.senderKey }),
              ...(payload.resentFromMessageId !== undefined && {
                resent_from_message_id: payload.resentFromMessageId,
              }),
              iv: payload.iv,
              auth_tag: payload.authTag,
              ...(payload.mediaId !== undefined && { media_id: payload.mediaId }),
              ...(payload.mediaType !== undefined && { media_type: payload.mediaType }),
            },
          );

          const room = [senderId, payload.receiverId].sort().join(':');

          io.to(`conv:${room}`).emit('message_received', {
            message,
            conversationId: room,
          });

          io.to(`user:${payload.receiverId}`).emit('new_message', {
            message,
            conversationId: room,
          });

          for (const request of resolvedResendRequests) {
            const event = { request };
            io.to(`user:${request.requester_id}`).emit('resend_request_resolved', event);
            io.to(`user:${request.sender_id}`).emit('resend_request_resolved', event);
          }

          callback?.({ ok: true, messageId: message.id });
        } catch (error) {
          console.error('[socket] send_message error:', error);
          callback?.({
            ok: false,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      },
    );

    socket.on(
      'mark_read',
      async (
        payload: { messageId: string },
        callback?: (result: { ok: boolean; error?: string }) => void,
      ) => {
        const readerId = socket.userId as string;
        try {
          const message = await messageService.markMessageAsRead({
            messageId: payload.messageId,
            readerId,
          });

          io.to(`user:${message.sender_id}`).emit('message_read', {
            messageId: message.id,
            readerId,
            readAt: message.read_at
              ? new Date(message.read_at).toISOString()
              : new Date().toISOString(),
          });

          callback?.({ ok: true });
        } catch (error) {
          console.error('[socket] mark_read error:', error);
          callback?.({
            ok: false,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      },
    );

    socket.on(
      'typing_start',
      (data: { conversationId: string; receiverId: string }) => {
        const senderId = socket.userId as string;
        io.to(`user:${data.receiverId}`).emit('typing_start', {
          conversationId: data.conversationId,
          senderId,
        });
      },
    );

    socket.on(
      'typing_stop',
      (data: { conversationId: string; receiverId: string }) => {
        const senderId = socket.userId as string;
        io.to(`user:${data.receiverId}`).emit('typing_stop', {
          conversationId: data.conversationId,
          senderId,
        });
      },
    );

    socket.on('disconnect', async () => {
      console.log(`[socket] user disconnected: ${userId} (socket: ${socket.id})`);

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
