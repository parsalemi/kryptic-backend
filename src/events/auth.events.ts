import { EventEmitter } from 'node:events';

/**
 * Process-local auth events. Kept separate from the socket layer so services
 * can announce a credential change without importing Socket.io.
 */
class AuthEvents extends EventEmitter {
  emitCredentialsChanged(userId: string): void {
    this.emit('credentials-changed', userId);
  }

  onCredentialsChanged(listener: (userId: string) => void): void {
    this.on('credentials-changed', listener);
  }
}

export const authEvents = new AuthEvents();
authEvents.setMaxListeners(0);
