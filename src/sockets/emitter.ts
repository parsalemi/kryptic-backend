import type { Server } from 'socket.io';

let serverRef: Server | null = null;

/** Remember the Socket.io server so REST handlers can push live events. */
export function bindSocketServer(io: Server): void {
  serverRef = io;
}

/** Emit to every open socket belonging to one user. */
export function emitToUser(userId: string, event: string, payload: object): void {
  serverRef?.to(`user:${userId}`).emit(event, payload);
}
