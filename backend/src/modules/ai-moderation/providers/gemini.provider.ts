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

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export interface GeminiProviderOptions {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

export class GeminiModerationProvider implements AiModerationProvider {
  public readonly name = 'gemini';
  public readonly model: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(options: GeminiProviderOptions) {
    if (!options.apiKey.trim()) {
      throw new Error('GEMINI_API_KEY is required for GeminiModerationProvider.');
    }
    this.apiKey = options.apiKey.trim();
    this.model = options.model?.trim() || DEFAULT_GEMINI_MODEL;
    this.baseUrl = (
      options.baseUrl?.trim() || 'https://generativelanguage.googleapis.com/v1beta'
    ).replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? 20_000;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async analyzeProfile(input: ModerationInput): Promise<ModerationVerdict> {
    const parts: Array<
      | { text: string }
      | { inline_data: { mime_type: string; data: string } }
    > = [];

    const bioText = formatBioForPrompt(input.bio);
    parts.push({ text: bioText });

    if (input.imageBuffer && input.imageMimeType) {
      parts.push({
        inline_data: {
          mime_type: input.imageMimeType,
          data: input.imageBuffer.toString('base64'),
        },
      });
    }

    const endpoint = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          system_instruction: {
            parts: [
              { text: buildModerationSystemPrompt(Boolean(input.requireHumanFace)) },
            ],
          },
          contents: [
            {
              role: 'user',
              parts,
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 400,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!response.ok) {
        throw await providerHttpError('Gemini AI', response);
      }

      const data = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? '')
        .join('')
        .trim();

      if (!rawText) {
        throw new Error('Gemini AI returned an empty response.');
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
      throw timeoutError('Gemini AI', this.timeoutMs, controller.signal, error);
    } finally {
      clearTimeout(timer);
    }
  }
}
