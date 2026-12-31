import type { Server } from 'socket.io';

let serverRef: Server | null = null;

export function bindSocketServer(io: Server): void {
  serverRef = io;
}

export function emitToUser(userId: string, event: string, payload: object): void {
  serverRef?.to(`user:${userId}`).emit(event, payload);
}

export function emitToAll(event: string, payload: object): void {
  serverRef?.emit(event, payload);
}

export function emitToConversation(
  userId: string,
  otherUserId: string,
  event: string,
  payload: object,
): void {
  const room = [userId, otherUserId].sort().join(':');
  serverRef?.to(`conv:${room}`).emit(event, payload);
}
