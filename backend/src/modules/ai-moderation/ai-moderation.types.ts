import { z } from 'zod';

export const AiModerationConfigSchema = z
  .object({
    enabled: z.boolean().default(true),
    autoApproveEnabled: z.boolean().default(false),
    autoRejectEnabled: z.boolean().default(true),
    lowRiskThreshold: z.number().min(0).max(1).default(0.2),
    highRiskThreshold: z.number().min(0).max(1).default(0.85),
    requireHumanFace: z.boolean().default(false),
  })
  .refine(
    (value) => value.lowRiskThreshold < value.highRiskThreshold,
    'lowRiskThreshold must be strictly less than highRiskThreshold.'
  );

export type AiModerationConfig = z.infer<typeof AiModerationConfigSchema>;

export const DEFAULT_AI_MODERATION_CONFIG: AiModerationConfig = {
  enabled: true,
  autoApproveEnabled: false,
  autoRejectEnabled: true,
  lowRiskThreshold: 0.2,
  highRiskThreshold: 0.85,
  requireHumanFace: false,
};

export type AiDecision = 'SAFE' | 'REVIEW' | 'REJECT';
export type AiRevisionStatus = 'PENDING' | 'SAFE' | 'REVIEW' | 'REJECT' | 'FAILED' | 'SKIPPED';

export interface ModerationInput {
  displayName?: string | null;
  bio?: string | null;
  imageBuffer?: Buffer;
  imageMimeType?: string;
  requireHumanFace?: boolean;
}

export interface ModerationVerdict {
  decision: AiDecision;
  riskScore: number;
  categories: string[];
  summary: string;
  provider: string;
  model: string;
  rawResponse?: Record<string, unknown>;
}

export interface AiModerationProvider {
  readonly name: string;
  readonly model: string;
  /**
   * Advisory providers only annotate revisions for moderators; their verdicts
   * never auto-approve or auto-reject a profile.
   */
  readonly advisoryOnly?: boolean;
  analyzeProfile(input: ModerationInput): Promise<ModerationVerdict>;
}

export const AiVerdictPayloadSchema = z.object({
  riskScore: z.number().min(0).max(1),
  categories: z.array(z.string().trim().min(1).max(64)).max(10).default([]),
  summary: z.string().trim().min(1).max(1000),
});

export function normalizeAiConfig(raw: unknown): AiModerationConfig {
  const parsed = AiModerationConfigSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : DEFAULT_AI_MODERATION_CONFIG;
}

export function classifyRiskScore(
  riskScore: number,
  config: Pick<AiModerationConfig, 'lowRiskThreshold' | 'highRiskThreshold'>
): AiDecision {
  const clamped = Math.max(0, Math.min(1, riskScore));
  if (clamped >= config.highRiskThreshold) return 'REJECT';
  if (clamped < config.lowRiskThreshold) return 'SAFE';
  return 'REVIEW';
}
