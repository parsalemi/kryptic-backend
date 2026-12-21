import { EventEmitter } from 'node:events';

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
