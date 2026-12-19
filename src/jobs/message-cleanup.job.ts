import { messageService } from '../services/message.service.js';

const CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // every 5 minutes

let timer: NodeJS.Timeout | null = null;

/**
 * Start the periodic job that permanently deletes messages read more than
 * 30 minutes ago and unread messages older than 7 days.
 * Call this once when the server starts.
 */
export async function startMessageCleanupJob(): Promise<void> {
  if (timer) {
    return; // already running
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

  // Run once immediately on start (errors are logged, not thrown)
  try {
    await messageService.purgeExpiredMessages();
  } catch (error) {
    console.error('[job] initial message cleanup error:', error);
  }
}

/**
 * Stop the cleanup job (useful for tests / graceful shutdown).
 */
export function stopMessageCleanupJob(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
    console.log('[job] message cleanup job stopped');
  }
}
