import type { Server } from 'socket.io';

let serverRef: Server | null = null;

export function bindSocketServer(io: Server): void {
  serverRef = io;
}

export function emitToUser(userId: string, event: string, payload: object): void {
  serverRef?.to(`user:${userId}`).emit(event, payload);
}
