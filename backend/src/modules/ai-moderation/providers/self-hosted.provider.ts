import {
  AiVerdictPayloadSchema,
  classifyRiskScore,
  DEFAULT_AI_MODERATION_CONFIG,
  type AiModerationProvider,
  type ModerationInput,
  type ModerationVerdict,
} from '../ai-moderation.types.js';
import {
  buildModerationSystemPrompt,
  extractJsonObject,
  formatBioForPrompt,
} from '../ai-moderation.prompt.js';
import { providerHttpError, timeoutError } from '../ai-moderation.errors.js';

export interface SelfHostedProviderOptions {
  baseUrl: string;
  model: string;
  apiKey?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

export class SelfHostedModerationProvider implements AiModerationProvider {
  public readonly name = 'self-hosted';
  public readonly model: string;
  private readonly endpoint: string;
  private readonly apiKey?: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(options: SelfHostedProviderOptions) {
    const normalizedBase = options.baseUrl.replace(/\/+$/, '');
    this.endpoint = normalizedBase.endsWith('/v1/chat/completions')
      ? normalizedBase
      : normalizedBase.endsWith('/v1')
        ? `${normalizedBase}/chat/completions`
        : `${normalizedBase}/v1/chat/completions`;
    this.model = options.model;
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? 20_000;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async analyzeProfile(input: ModerationInput): Promise<ModerationVerdict> {
    const userContent: Array<
      | { type: 'text'; text: string }
      | { type: 'image_url'; image_url: { url: string } }
    > = [];

    const bioText = formatBioForPrompt(input.bio);
    userContent.push({ type: 'text', text: bioText });

    if (input.imageBuffer && input.imageMimeType) {
      const base64 = input.imageBuffer.toString('base64');
      userContent.push({
        type: 'image_url',
        image_url: {
          url: `data:${input.imageMimeType};base64,${base64}`,
        },
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (this.apiKey) {
        headers.Authorization = `Bearer ${this.apiKey}`;
      }

      const response = await this.fetchFn(this.endpoint, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model: this.model,
          temperature: 0.1,
          max_tokens: 400,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: buildModerationSystemPrompt(Boolean(input.requireHumanFace)),
            },
            {
              role: 'user',
              content: userContent,
            },
          ],
        }),
      });

      if (!response.ok) {
        throw await providerHttpError('Self-hosted AI', response);
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawText = data.choices?.[0]?.message?.content;
      if (!rawText || typeof rawText !== 'string') {
        throw new Error('Self-hosted AI returned an empty message content.');
      }

      const parsedJson = extractJsonObject(rawText);
      const verdict = AiVerdictPayloadSchema.parse(parsedJson);
      const decision = classifyRiskScore(
        verdict.riskScore,
        DEFAULT_AI_MODERATION_CONFIG
      );

      return {
        decision,
        riskScore: Number(verdict.riskScore.toFixed(3)),
        categories: verdict.categories,
        summary: verdict.summary,
        provider: this.name,
        model: this.model,
        rawResponse: { content: rawText.slice(0, 1000) },
      };
    } catch (error) {
      throw timeoutError('Self-hosted AI', this.timeoutMs, controller.signal, error);
    } finally {
      clearTimeout(timer);
    }
  }
}
