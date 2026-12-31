import { messageService } from '../services/message.service.js';

const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
const ORPHAN_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

let timer: NodeJS.Timeout | null = null;
let lastOrphanCleanup = 0;

async function runCleanup(isInitial = false): Promise<void> {
  await messageService.purgeExpiredMessages();

  const now = Date.now();
  if (isInitial || now - lastOrphanCleanup >= ORPHAN_CLEANUP_INTERVAL_MS) {
    lastOrphanCleanup = now;
    const deleted = await messageService.cleanupOrphanedMedia();
    if (deleted > 0) {
      console.log(`[job] cleaned up ${deleted} orphaned media file(s)`);
    }
  }
}

export async function startMessageCleanupJob(): Promise<void> {
  if (timer) {
    return;
  }

  timer = setInterval(async () => {
    try {
      await runCleanup();
    } catch (error) {
      console.error('[job] message cleanup error:', error);
    }
  }, CLEANUP_INTERVAL_MS);

  try {
    await runCleanup(true);
  } catch (error) {
    console.error('[job] initial message cleanup error:', error);
  }
}
