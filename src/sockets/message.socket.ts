import { Server, Socket } from 'socket.io';
import { JWTService } from '../configs/jwt.js';
import { messageService } from '../services/message.service.js';

export class MessageSocket {
  private readonly io: Server;

  constructor(io: Server) {
    this.io = io;
  }

  /**
   * Authenticate a socket connection using the JWT access token passed
   * in the Socket.io `auth` object.
   */
  authenticate(socket: Socket, next: (err?: Error) => void): void {
    try {
      const token = (socket.handshake.auth as { token?: string })?.token;
      if (!token) {
        next(new Error('Authentication token required'));
        return;
      }

      const payload = JWTService.verifyAccessToken(token);
      (socket as any).userId = payload.userId;
      (socket as any).user = {
        userId: payload.userId,
        email: payload.email,
        username: payload.username,
      };

      next();
    } catch (error) {
      next(new Error('Invalid or expired access token'));
    }
  }

  connect(): void {
    this.io.use(this.authenticate.bind(this));

    this.io.on('connection', (socket: Socket) => {
      const userId = (socket as any).userId as string;
      console.log(`[socket] user connected: ${userId} (socket: ${socket.id})`);

      // Join a personal room so we can emit to this user specifically
      socket.join(`user:${userId}`);

      // Join a conversation room for each direct message (sorted ids to keep it symmetric)
      socket.on('join_conversation', (otherUserId: string) => {
        const room = [userId, otherUserId].sort().join(':');
        socket.join(`conv:${room}`);
        console.log(`[socket] ${userId} joined conversation ${room}`);
      });

      // Client sends a hybrid-encrypted message through the socket
      socket.on(
        'send_message',
        async (
          payload: {
            receiverId: string;
            content: string;
            sessionKey: string;
            iv: string;
            authTag: string;
          },
          callback?: (result: { ok: boolean; messageId?: string; error?: string }) => void,
        ) => {
          const senderId = (socket as any).userId as string;
          try {
            const message = await messageService.sendMessage(senderId, {
              receiver_id: payload.receiverId,
              content: payload.content,
              session_key: payload.sessionKey,
              iv: payload.iv,
              auth_tag: payload.authTag,
            });

            const room = [senderId, payload.receiverId].sort().join(':');

            // Notify both participants (sender gets confirmation, recipient gets the message)
            this.io.to(`conv:${room}`).emit('message_received', {
              message,
              conversationId: room,
            });

            // Also push to recipient's personal room for cross-tab notification
            this.io.to(`user:${payload.receiverId}`).emit('new_message', {
              message,
              conversationId: room,
            });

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

      // Mark a message as read via socket
      socket.on(
        'mark_read',
        async (
          payload: { messageId: string },
          callback?: (result: { ok: boolean; error?: string }) => void,
        ) => {
          const readerId = (socket as any).userId as string;
          try {
            await messageService.markMessageAsRead({ messageId: payload.messageId, readerId });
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

      socket.on('disconnect', () => {
        console.log(`[socket] user disconnected: ${userId} (socket: ${socket.id})`);
      });
    });
  }
}
