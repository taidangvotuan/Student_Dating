import "dotenv/config";
import { httpServer } from "./app/app.js";
import { createDrain, handleTermination, startRecurringTask } from "./app/shutdown.js";
import { getRedisUrl } from "./redis/redis.client.js";
import {
  getSupabaseConfig,
  verifySupabaseConnection,
} from "./supabase/supabase.js";
import logger from "./shared/logger/logger.js";
import {
  createRealtimeRuntime,
  RealtimeRuntime,
} from "./shared/realtime/realtime.server.js";
import { disconnectPrisma, prisma } from "./database/prisma.js";
import { configureRealtimePublisher } from "./shared/realtime/realtime.publisher.js";
import { startModerationWorker } from "./modules/admin/admin.worker.js";
import { startAiModerationWorker } from "./modules/ai-moderation/ai-moderation.worker.js";
import { cleanupUnusedMedia } from "./modules/media/media.service.js";
import { startMatchingWorker } from "./modules/matching/matching.worker.js";
import { initializeNotificationModule, stopNotificationModule } from "./modules/notification/notification.listener.js";

const isTestEnvironment =
  process.env.NODE_ENV === "test" || Boolean(process.env.NODE_TEST_CONTEXT);

// Server startup
const port = Number(process.env.PORT) || 3000;

export async function startApplication(exitOnError = true): Promise<void> {
  let supabaseUrl = "unknown";
  let realtimeRuntime: RealtimeRuntime | undefined;
  const workers: Array<() => Promise<void>> = [];
  const drain = createDrain(
    workers,
    async () => { await realtimeRuntime?.close(); },
    stopNotificationModule,
    disconnectPrisma,
  );
  try {
    const redisUrl = getRedisUrl();
    const { url } = getSupabaseConfig();
    supabaseUrl = url;
    logger.info("Connecting to Supabase...", { url });

    const result = await verifySupabaseConnection();
    logger.info("Connected to Supabase successfully.", {
      url: result.url,
      message: result.message,
    });

    logger.info("Connecting to PostgreSQL database via Prisma...");
    await prisma.$connect();
    logger.info("Connected to database via Prisma successfully.");

    logger.info("Connecting to Redis for realtime delivery...");
    realtimeRuntime = await createRealtimeRuntime(httpServer, redisUrl);
    configureRealtimePublisher(realtimeRuntime.publisher);
    logger.info("Connected to Redis for realtime delivery.");

    workers.push(startMatchingWorker());
    workers.push(startModerationWorker());
    workers.push(startAiModerationWorker());
    workers.push(startRecurringTask(
      cleanupUnusedMedia,
      60 * 60 * 1000,
      () => logger.error("Unused media cleanup failed.", { action: "media.cleanup.failed" }),
      false,
    ));
    initializeNotificationModule();

    await new Promise<void>((resolve, reject) => {
      const onListening = () => {
        httpServer.off("error", onError);
        logger.info(
          `Student Dating API server is running on http://localhost:${port}`,
        );
        resolve();
      };
      const onError = (error: Error) => {
        httpServer.off("listening", onListening);
        reject(error);
      };
      httpServer.once("listening", onListening);
      httpServer.once("error", onError);
      httpServer.listen(port);
    });
    handleTermination(drain);
  } catch (err: unknown) {
    await drain().catch(() => logger.error("Application cleanup failed during startup."));
    const message = err instanceof Error ? err.message : String(err);
    logger.error(`Application startup failure: ${message}`, {
      url: supabaseUrl,
      error: message,
      stack: err instanceof Error ? err.stack : undefined,
    });

    if (exitOnError) {
      logger.error("Application terminating due to startup failure.");
      process.exit(1);
    }
    throw err;
  }
}

if (!isTestEnvironment) {
  startApplication(true);
}
