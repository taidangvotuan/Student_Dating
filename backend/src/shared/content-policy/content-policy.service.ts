import { AppError } from '../errors/AppError.js';
import { logger } from '../logger/logger.js';
import {
  getSystemConfigValue,
  type SystemConfigService,
} from '../../modules/system-config/system-config.service.js';

/**
 * M4 / SEQ-16 bước 8, SEQ-22 bước 9: chặn tin nhắn, giới thiệu, mục tiêu kết nối có từ khóa
 * hoặc tên miền bị cấm (cau_hinh_he_thong.tu_khoa_cam, ten_mien_cam). Vi phạm → 422
 * CONTENT_BLOCKED. Không ghi nội dung người dùng vào log.
 */
export interface ContentField {
  readonly field: string;
  readonly text: string | null | undefined;
}

/** Bỏ dấu tiếng Việt, chuyển chữ thường để "Lừa Đảo" khớp từ khóa "lua dao". */
export function normalizeForMatching(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function containsBannedKeyword(text: string, keywords: readonly string[]): boolean {
  const normalized = normalizeForMatching(text);
  return keywords.some((keyword) => {
    const needle = normalizeForMatching(keyword).trim();
    if (!needle) return false;
    // Khớp theo ranh giới từ: "spam" chặn "spam!" nhưng không chặn nhầm "spammer".
    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(needle)}($|[^\\p{L}\\p{N}])`, 'u');
    return pattern.test(normalized);
  });
}

const HOST_PATTERN = /(?:https?:\/\/)?((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})(?=[:/?#\s]|$|[^a-z0-9.-])/gi;

export function extractHosts(text: string): string[] {
  const hosts: string[] = [];
  for (const match of text.toLowerCase().matchAll(HOST_PATTERN)) {
    hosts.push(match[1]);
  }
  return hosts;
}

export function containsBannedDomain(text: string, domains: readonly string[]): boolean {
  const banned = domains.map((domain) => domain.trim().toLowerCase()).filter(Boolean);
  if (banned.length === 0) return false;
  return extractHosts(text).some((host) =>
    banned.some((domain) => host === domain || host.endsWith(`.${domain}`))
  );
}

export function createContentPolicyService(
  config: Pick<SystemConfigService, 'getValue'> = { getValue: getSystemConfigValue }
) {
  async function assertAllowed(fields: readonly ContentField[]): Promise<void> {
    const present = fields.filter(
      (field): field is { field: string; text: string } =>
        typeof field.text === 'string' && field.text.trim() !== ''
    );
    if (present.length === 0) return;

    const [keywords, domains] = await Promise.all([
      config.getValue('tu_khoa_cam'),
      config.getValue('ten_mien_cam'),
    ]);

    const blocked = present
      .filter(
        (field) =>
          containsBannedKeyword(field.text, keywords) || containsBannedDomain(field.text, domains)
      )
      .map((field) => field.field);

    if (blocked.length > 0) {
      logger.warn('[Content Policy] Content blocked', {
        action: 'content_policy.blocked',
        fields: blocked,
      });
      throw new AppError(
        422,
        `Content violates community rules: ${blocked.join(', ')}.`,
        'CONTENT_BLOCKED'
      );
    }
  }

  return { assertAllowed };
}

export type ContentPolicyService = ReturnType<typeof createContentPolicyService>;

export const contentPolicy = createContentPolicyService();
