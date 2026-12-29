import { logger } from '../shared/logger/logger.js';

type Stop = () => Promise<void>;

/** Skip overlapping ticks and let the caller wait for the last one on shutdown. */
export function startRecurringTask(
  task: () => Promise<unknown>,
  intervalMs: number,
  onError: (error: unknown) => void,
  immediate = true
): Stop {
  let active: Promise<unknown> | undefined;
  const run = () => {
    if (active) return;
    active = Promise.resolve().then(task).catch(onError).finally(() => { active = undefined; });
  };
  const timer = setInterval(run, intervalMs);
  timer.unref();
  if (immediate) run();
  return async () => {
    clearInterval(timer);
    await active;
  };
}

/** Stop taking work first, then drain its notification writes before disconnecting Prisma. */
export function createDrain(
  workers: Stop[],
  closeServer: Stop,
  finishNotifications: Stop,
  disconnectDatabase: Stop
): Stop {
  async function drain() {
    const results = await Promise.allSettled([...workers, closeServer].map(async (stop) => stop()));
    try {
      await finishNotifications();
    } finally {
      await disconnectDatabase();
    }
    const failures = results.filter(result => result.status === 'rejected');
    if (failures.length) throw new AggregateError(failures.map(f => f.reason), 'Shutdown failed.');
  }
  let pending: Promise<void> | undefined;
  return () => pending ??= drain();
}

export function handleTermination(drain: Stop, timeoutMs = 25_000) {
  let stopping = false;
  function unregister() {
    process.off('SIGTERM', shutdown);
    process.off('SIGINT', shutdown);
  }
  function shutdown(signal: NodeJS.Signals) {
    if (stopping) return;
    stopping = true;
    logger.info('Finishing active requests before exit.', { signal });
    const timeout = setTimeout(() => {
      logger.error('Graceful shutdown timed out.');
      process.exit(1);
    }, timeoutMs);
    timeout.unref();
    void drain().catch(() => {
      logger.error('Application shutdown failed.');
      process.exitCode = 1;
    }).finally(() => {
      clearTimeout(timeout);
      unregister();
    });
  }
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  return unregister;
}
