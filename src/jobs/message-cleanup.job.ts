import { messageService } from '../services/message.service.js';

const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;

let timer: NodeJS.Timeout | null = null;

export async function startMessageCleanupJob(): Promise<void> {
  if (timer) {
    return;
  }

  timer = setInterval(async () => {
    try {
      await messageService.purgeExpiredMessages();
    } catch (error) {
      console.error('[job] message cleanup error:', error);
    }
  }, CLEANUP_INTERVAL_MS);

  try {
    await messageService.purgeExpiredMessages();
  } catch (error) {
    console.error('[job] initial message cleanup error:', error);
  }
}

export function stopMessageCleanupJob(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
