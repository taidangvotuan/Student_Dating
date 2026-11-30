import { logger } from '../shared/logger/logger.js';
import { unlockExpiredSuspensions } from '../modules/account-policy/account-policy.service.js';

export const UNLOCK_JOB_INTERVAL_MS = 60_000;

/**
 * C3 / State-TaiKhoan: mỗi phút mở khóa các tài khoản TAM_KHOA đã quá khoa_den.
 * Không chạy chồng lượt; lỗi được ghi log và lượt sau chạy lại.
 */
export function startUnlockExpiredSuspensionsJob(
  run: () => Promise<number> = () => unlockExpiredSuspensions(),
  intervalMs: number = UNLOCK_JOB_INTERVAL_MS
): () => void {
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await run();
    } catch (error) {
      logger.error('[Jobs] Unlock expired suspensions failed', {
        action: 'jobs.unlock_expired.failed',
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      running = false;
    }
  };

  void tick();
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
