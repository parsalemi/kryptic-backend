import { Server, Socket } from 'socket.io';
import { JWTService } from '../configs/jwt.js';

export class TypingSocket {
  private readonly io: Server;

  constructor(io: Server) {
    this.io = io;
  }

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
      socket.join(`user:${userId}`);

      // Client emits typing indicator for a conversation
      socket.on(
        'typing_start',
        (data: { conversationId: string; receiverId: string }) => {
          const senderId = (socket as any).userId as string;
          // Notify the recipient only
          this.io.to(`user:${data.receiverId}`).emit('typing_start', {
            conversationId: data.conversationId,
            senderId,
          });
        },
      );

      socket.on(
        'typing_stop',
        (data: { conversationId: string; receiverId: string }) => {
          const senderId = (socket as any).userId as string;
          this.io.to(`user:${data.receiverId}`).emit('typing_stop', {
            conversationId: data.conversationId,
            senderId,
          });
        },
      );

      socket.on('disconnect', () => {
        console.log(`[typing socket] user disconnected: ${userId}`);
      });
    });
  }
}
