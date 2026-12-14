import "dotenv/config";
import { app, httpServer } from "./app/app.js";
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
import { prisma } from "./database/prisma.js";
import { configureRealtimePublisher } from "./shared/realtime/realtime.publisher.js";
import { startModerationWorker } from "./modules/admin/admin.worker.js";
import { startAiModerationWorker } from "./modules/ai-moderation/ai-moderation.worker.js";
import { cleanupUnusedMedia } from "./modules/media/media.service.js";
import { startMatchingWorker } from "./modules/matching/matching.worker.js";
import { initializeNotificationModule } from "./modules/notification/notification.listener.js";

const isTestEnvironment =
  process.env.NODE_ENV === "test" || Boolean(process.env.NODE_TEST_CONTEXT);

// Server startup
const port = Number(process.env.PORT) || 3000;

export async function startApplication(exitOnError = true): Promise<void> {
  let supabaseUrl = "unknown";
  let realtimeRuntime: RealtimeRuntime | undefined;
  let stopMatchingWorker: (() => void) | undefined;
  let stopModerationWorker: (() => void) | undefined;
  let stopAiModerationWorker: (() => void) | undefined;
  let mediaCleanupTimer: ReturnType<typeof setInterval> | undefined;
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

    stopMatchingWorker = startMatchingWorker();
    httpServer.once("close", stopMatchingWorker);
    stopModerationWorker = startModerationWorker();
    httpServer.once("close", stopModerationWorker);
    stopAiModerationWorker = startAiModerationWorker();
    httpServer.once("close", stopAiModerationWorker);
    let cleaningMedia = false;
    mediaCleanupTimer = setInterval(
      () => {
        if (cleaningMedia) return;
        cleaningMedia = true;
        void cleanupUnusedMedia()
          .catch(() =>
            logger.error("Unused media cleanup failed.", {
              action: "media.cleanup.failed",
            }),
          )
          .finally(() => {
            cleaningMedia = false;
          });
      },
      60 * 60 * 1000,
    );
    mediaCleanupTimer.unref();
    httpServer.once("close", () => clearInterval(mediaCleanupTimer));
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
  } catch (err: unknown) {
    stopMatchingWorker?.();
    stopModerationWorker?.();
    stopAiModerationWorker?.();
    clearInterval(mediaCleanupTimer);
    if (realtimeRuntime) {
      try {
        await realtimeRuntime.close();
      } catch (closeError: unknown) {
        logger.error(
          "Realtime cleanup failed during application startup failure.",
          {
            error:
              closeError instanceof Error
                ? closeError.message
                : String(closeError),
          },
        );
      }
    }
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
