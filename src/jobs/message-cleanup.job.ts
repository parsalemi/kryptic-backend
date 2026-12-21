import { messageService } from '../services/message.service.js';

const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;

let timer: NodeJS.Timeout | null = null;

export async function startMessageCleanupJob(): Promise<void> {
  if (timer) {
    return;
  }

  console.log('[job] message cleanup job started (interval: 5 minutes)');

  timer = setInterval(async () => {
    try {
      const deletedCount = await messageService.purgeExpiredMessages();
      if (deletedCount > 0) {
        console.log(`[job] permanently deleted ${deletedCount} expired messages`);
      }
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
    console.log('[job] message cleanup job stopped');
  }
}
