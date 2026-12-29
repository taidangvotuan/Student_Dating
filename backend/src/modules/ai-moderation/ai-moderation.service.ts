import type { PrismaClient } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { logger } from '../../shared/logger/logger.js';
import { mediaStorage, type MediaStorage } from '../../supabase/storage.js';
import {
  classifyRiskScore,
  DEFAULT_AI_MODERATION_CONFIG,
  normalizeAiConfig,
  type AiModerationConfig,
  type AiModerationProvider,
  type ModerationVerdict,
} from './ai-moderation.types.js';
import { MockModerationProvider } from './providers/mock.provider.js';
import { SelfHostedModerationProvider } from './providers/self-hosted.provider.js';
import {
  DEFAULT_GEMINI_MODEL,
  GeminiModerationProvider,
} from './providers/gemini.provider.js';
import { AiProviderUnavailableError } from './ai-moderation.errors.js';

const SEVERE_MEDIA_CATEGORIES = new Set(['NSFW', 'VIOLENCE', 'ILLEGAL_CONTENT']);
const MAX_AI_ATTEMPTS = 3;
/** Provider-side failures (overload, rate limit, timeout) tolerated per revision: about 4 hours of retries. */
export const MAX_TRANSIENT_AI_FAILURES = 20;
const TRANSIENT_BACKOFF_BASE_SECONDS = 30;
const TRANSIENT_BACKOFF_MAX_SECONDS = 15 * 60;

/**
 * Wait before the next try after the n-th provider-side failure (n from 1):
 * 30 s doubling up to 15 min, never sooner than the provider's Retry-After.
 */
export function transientBackoffSeconds(
  failureNumber: number,
  retryAfterSeconds: number | null = null
): number {
  const exponential =
    TRANSIENT_BACKOFF_BASE_SECONDS * 2 ** Math.max(0, failureNumber - 1);
  return Math.min(
    TRANSIENT_BACKOFF_MAX_SECONDS,
    Math.max(exponential, retryAfterSeconds ?? 0)
  );
}

export function createDefaultAiProvider(): AiModerationProvider {
  const mode = process.env.AI_MODERATION_PROVIDER?.trim().toLowerCase();
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
  const geminiModel = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const baseUrl = process.env.SELF_HOSTED_AI_URL?.trim();
  const model = process.env.SELF_HOSTED_AI_MODEL?.trim() || 'qwen2.5vl:7b';
  const apiKey = process.env.SELF_HOSTED_AI_API_KEY?.trim();

  if (mode === 'mock') {
    return new MockModerationProvider();
  }

  if (mode === 'gemini' || (!mode && geminiApiKey)) {
    if (!geminiApiKey) {
      throw new Error(
        'GEMINI_API_KEY is required when AI_MODERATION_PROVIDER=gemini.'
      );
    }
    return new GeminiModerationProvider({
      apiKey: geminiApiKey,
      model: geminiModel,
    });
  }

  if (mode === 'self-hosted' || (!mode && baseUrl)) {
    if (!baseUrl) {
      throw new Error(
        'SELF_HOSTED_AI_URL is required when AI_MODERATION_PROVIDER=self-hosted.'
      );
    }
    return new SelfHostedModerationProvider({
      baseUrl,
      model,
      apiKey,
    });
  }

  logger.warn(
    '[AI Moderation] GEMINI_API_KEY and SELF_HOSTED_AI_URL are not set; using the advisory MockModerationProvider, so every revision waits for a moderator.',
    { action: 'ai_moderation.provider.mock_fallback' }
  );
  return new MockModerationProvider();
}

interface RevisionRow {
  id: string;
  student_id: string;
  display_name: string;
  bio: string;
  avatar_asset_id: string | null;
  status: string;
  assigned_to: string | null;
  version: number;
  ai_attempts: number;
}

interface MediaRow {
  id: string;
  object_path: string;
  content_type: string;
}

export function createAiModerationService(
  db: PrismaClient = prisma,
  provider: AiModerationProvider = createDefaultAiProvider(),
  storage: MediaStorage = mediaStorage
) {
  async function loadConfig(): Promise<AiModerationConfig> {
    const [row] = await db.$queryRaw<
      { ai_moderation_config: unknown }[]
    >`SELECT ai_moderation_config FROM student_private.application_settings WHERE singleton`;
    return row
      ? normalizeAiConfig(row.ai_moderation_config)
      : DEFAULT_AI_MODERATION_CONFIG;
  }

  async function evaluateRevision(revisionId: string): Promise<{
    revisionId: string;
    aiStatus: string;
    revisionStatus: string;
  }> {
    const config = await loadConfig();

    const [revision] = await db.$queryRaw<RevisionRow[]>`
      SELECT id, student_id, display_name, bio, avatar_asset_id, status, assigned_to, version, ai_attempts
      FROM student_private.profile_revisions
      WHERE id = ${revisionId}::uuid
    `;
    if (!revision) {
      throw new Error(`Profile revision ${revisionId} not found.`);
    }

    if (revision.status !== 'PENDING') {
      return {
        revisionId,
        aiStatus: 'SKIPPED',
        revisionStatus: revision.status,
      };
    }

    if (!config.enabled) {
      await db.$executeRaw`
        UPDATE student_private.profile_revisions
        SET ai_status = 'SKIPPED'
        WHERE id = ${revisionId}::uuid AND status = 'PENDING'
      `;
      return {
        revisionId,
        aiStatus: 'SKIPPED',
        revisionStatus: revision.status,
      };
    }

    let imageBuffer: Buffer | undefined;
    let imageMimeType: string | undefined;

    if (revision.avatar_asset_id) {
      const [asset] = await db.$queryRaw<MediaRow[]>`
        SELECT id, object_path, content_type
        FROM student_private.media_assets
        WHERE id = ${revision.avatar_asset_id}::uuid AND finalized_at IS NOT NULL
      `;
      if (asset) {
        const bytes = await storage.download(asset.object_path);
        imageBuffer = Buffer.from(bytes);
        imageMimeType = asset.content_type;
      }
    }

    let verdict: ModerationVerdict;
    try {
      verdict = await provider.analyzeProfile({
        displayName: revision.display_name,
        bio: revision.bio,
        imageBuffer,
        imageMimeType,
        requireHumanFace: config.requireHumanFace,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      // Provider overload, rate limits and timeouts say nothing about the
      // revision, so they are retried without using up MAX_AI_ATTEMPTS. A
      // separate cap keeps a long outage from retrying forever: past it, these
      // failures count like any other.
      const unavailable =
        error instanceof AiProviderUnavailableError ? error : null;
      let transientFailures = 0;
      if (unavailable) {
        const [row] = await db.$queryRaw<{ count: number }[]>`
          SELECT count(*)::int AS count
          FROM student_private.ai_moderation_results
          WHERE target_type = 'PROFILE_REVISION'
            AND target_id = ${revisionId}::uuid
            AND status = 'FAILED'
            AND raw_response ->> 'transient' = 'true'
        `;
        transientFailures = row?.count ?? 0;
      }
      const transient =
        unavailable !== null && transientFailures < MAX_TRANSIENT_AI_FAILURES;

      const nextAttempt = transient ? revision.ai_attempts : revision.ai_attempts + 1;
      const exhausted = !transient && nextAttempt >= MAX_AI_ATTEMPTS;
      const backoffSeconds = transient
        ? transientBackoffSeconds(transientFailures + 1, unavailable?.retryAfterSeconds)
        : 30 * 2 ** (nextAttempt - 1);
      const rawResponse = transient
        ? { transient: true, httpStatus: unavailable?.httpStatus ?? null }
        : null;

      await db.$transaction(async (tx) => {
        await tx.$executeRaw`
          INSERT INTO student_private.ai_moderation_results
            (target_type, target_id, provider, model, status, error_message, raw_response, attempts, next_retry_at, completed_at)
          VALUES
            ('PROFILE_REVISION', ${revisionId}::uuid, ${provider.name}, ${provider.model}, 'FAILED', ${message.slice(0, 1000)}, ${rawResponse ? JSON.stringify(rawResponse) : null}::jsonb, ${nextAttempt},
             CASE WHEN ${exhausted} THEN NULL ELSE now() + (${backoffSeconds} * interval '1 second') END, now())
        `;
        await tx.$executeRaw`
          UPDATE student_private.profile_revisions
          SET ai_attempts = ${nextAttempt},
              ai_status = ${exhausted ? 'FAILED' : 'PENDING'},
              ai_next_retry_at = CASE WHEN ${exhausted} THEN NULL ELSE now() + (${backoffSeconds} * interval '1 second') END
          WHERE id = ${revisionId}::uuid AND status = 'PENDING'
        `;
      });

      logger.warn('[AI Moderation] Revision evaluation failed', {
        action: 'ai_moderation.revision.failed',
        revisionId,
        attempt: nextAttempt,
        transient,
        transientFailures: transient ? transientFailures + 1 : transientFailures,
        retryInSeconds: exhausted ? null : backoffSeconds,
        exhausted,
        error: message,
      });

      return {
        revisionId,
        aiStatus: exhausted ? 'FAILED' : 'PENDING',
        revisionStatus: revision.status,
      };
    }

    const decision = classifyRiskScore(verdict.riskScore, config);

    return db.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM public.students WHERE id = ${revision.student_id}::uuid FOR UPDATE
      `;
      const [locked] = await tx.$queryRaw<RevisionRow[]>`
        SELECT id, student_id, display_name, bio, avatar_asset_id, status, assigned_to, version, ai_attempts
        FROM student_private.profile_revisions
        WHERE id = ${revisionId}::uuid FOR UPDATE
      `;
      if (!locked) {
        return { revisionId, aiStatus: decision, revisionStatus: 'UNKNOWN' };
      }

      await tx.$executeRaw`
        INSERT INTO student_private.ai_moderation_results
          (target_type, target_id, provider, model, status, decision, risk_score, categories, summary, raw_response, attempts, completed_at)
        VALUES
          ('PROFILE_REVISION', ${revisionId}::uuid, ${verdict.provider}, ${verdict.model}, 'COMPLETED', ${decision}, ${verdict.riskScore}, ${JSON.stringify(verdict.categories)}::jsonb, ${verdict.summary}, ${JSON.stringify(verdict.rawResponse ?? {})}::jsonb, ${locked.ai_attempts + 1}, now())
      `;

      let finalRevisionStatus = locked.status;

      // Never override a revision that a human moderator already claimed or reviewed.
      // Advisory providers (the keyword mock) only annotate the revision.
      const canAutoDecide =
        !provider.advisoryOnly && locked.status === 'PENDING' && locked.assigned_to === null;

      if (canAutoDecide && decision === 'REJECT' && config.autoRejectEnabled) {
        finalRevisionStatus = 'REJECTED';
        await tx.$executeRaw`
          UPDATE student_private.profile_revisions
          SET ai_status = ${decision},
              ai_risk_score = ${verdict.riskScore},
              ai_summary = ${verdict.summary},
              ai_categories = ${JSON.stringify(verdict.categories)}::jsonb,
              ai_attempts = ai_attempts + 1,
              ai_next_retry_at = NULL,
              status = 'REJECTED',
              reviewed_by_ai = true,
              reviewed_at = now(),
              reason = ${verdict.summary}
          WHERE id = ${revisionId}::uuid
        `;

        const hasSevereMediaViolation = verdict.categories.some((c) =>
          SEVERE_MEDIA_CATEGORIES.has(c.toUpperCase())
        );
        if (locked.avatar_asset_id && hasSevereMediaViolation) {
          await tx.$executeRaw`
            UPDATE student_private.media_assets
            SET moderation_hidden = true
            WHERE id = ${locked.avatar_asset_id}::uuid
          `;
        }

        await tx.$executeRaw`
          INSERT INTO student_private.audit_events(actor_id, subject_id, action, details)
          VALUES(NULL, ${locked.student_id}::uuid, 'PROFILE_AI_REJECTED', ${JSON.stringify({
            id: revisionId,
            version: locked.version,
            riskScore: verdict.riskScore,
            categories: verdict.categories,
            summary: verdict.summary,
          })}::jsonb)
        `;
      } else if (canAutoDecide && decision === 'SAFE' && config.autoApproveEnabled) {
        finalRevisionStatus = 'APPROVED';
        await tx.$executeRaw`
          UPDATE student_private.profile_revisions
          SET ai_status = ${decision},
              ai_risk_score = ${verdict.riskScore},
              ai_summary = ${verdict.summary},
              ai_categories = ${JSON.stringify(verdict.categories)}::jsonb,
              ai_attempts = ai_attempts + 1,
              ai_next_retry_at = NULL,
              status = 'APPROVED',
              reviewed_by_ai = true,
              reviewed_at = now(),
              reason = 'Tự động duyệt bởi hệ thống AI.'
          WHERE id = ${revisionId}::uuid
        `;
        await tx.$executeRaw`
          UPDATE student_private.profile_settings
          SET approved_revision_id = ${revisionId}::uuid
          WHERE student_id = ${locked.student_id}::uuid
        `;
        await tx.$executeRaw`
          UPDATE public.profiles
          SET bio = ${locked.bio}, updated_at = now()
          WHERE student_id = ${locked.student_id}::uuid
        `;
        await tx.$executeRaw`
          INSERT INTO student_private.audit_events(actor_id, subject_id, action, details)
          VALUES(NULL, ${locked.student_id}::uuid, 'PROFILE_AI_APPROVED', ${JSON.stringify({
            id: revisionId,
            version: locked.version,
            riskScore: verdict.riskScore,
          })}::jsonb)
        `;
      } else {
        await tx.$executeRaw`
          UPDATE student_private.profile_revisions
          SET ai_status = ${decision},
              ai_risk_score = ${verdict.riskScore},
              ai_summary = ${verdict.summary},
              ai_categories = ${JSON.stringify(verdict.categories)}::jsonb,
              ai_attempts = ai_attempts + 1,
              ai_next_retry_at = NULL
          WHERE id = ${revisionId}::uuid
        `;
      }

      logger.info('[AI Moderation] Revision evaluated', {
        action: 'ai_moderation.revision.evaluated',
        revisionId,
        decision,
        riskScore: verdict.riskScore,
        finalRevisionStatus,
      });

      return {
        revisionId,
        aiStatus: decision,
        revisionStatus: finalRevisionStatus,
      };
    });
  }

  return { evaluateRevision };
}

let defaultService: ReturnType<typeof createAiModerationService> | undefined;

/**
 * Creates the default service on first use, so a misconfigured provider fails
 * inside application startup instead of while modules are being imported.
 */
export function getAiModerationService(): ReturnType<typeof createAiModerationService> {
  defaultService ??= createAiModerationService();
  return defaultService;
}
