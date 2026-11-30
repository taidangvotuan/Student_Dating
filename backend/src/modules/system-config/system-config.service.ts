import type { Prisma } from '@prisma/client';
import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import {
  systemConfigRepository,
  type SystemConfigRepository,
} from './system-config.repository.js';
import {
  SystemConfigValueSchemas,
  type SystemConfigKey,
  type SystemConfigValues,
} from './system-config.schemas.js';

/** Cấu hình đọc rất thường xuyên (lọc nội dung mỗi tin nhắn) nên được cache ngắn hạn. */
export const SYSTEM_CONFIG_CACHE_TTL_MS = 30_000;

export function createSystemConfigService(
  repository: SystemConfigRepository = systemConfigRepository,
  now: () => number = Date.now,
  cacheTtlMs: number = SYSTEM_CONFIG_CACHE_TTL_MS
) {
  const cache = new Map<SystemConfigKey, { value: unknown; expiresAt: number }>();

  async function getValue<Key extends SystemConfigKey>(
    key: Key
  ): Promise<SystemConfigValues[Key]> {
    const cached = cache.get(key);
    if (cached && cached.expiresAt > now()) {
      return cached.value as SystemConfigValues[Key];
    }

    const raw = await repository.findValue(key);
    if (raw === undefined) {
      logger.error('[System Config Service] Configuration key missing', {
        action: 'system_config.missing',
        key,
      });
      throw new AppError(500, 'System configuration is unavailable.', 'CONFIG_MISSING');
    }

    const parsed = SystemConfigValueSchemas[key].safeParse(raw);
    if (!parsed.success) {
      logger.error('[System Config Service] Configuration value invalid', {
        action: 'system_config.invalid',
        key,
      });
      throw new AppError(500, 'System configuration is unavailable.', 'CONFIG_INVALID');
    }
    cache.set(key, { value: parsed.data, expiresAt: now() + cacheTtlMs });
    return parsed.data as SystemConfigValues[Key];
  }

  async function listConfig() {
    const rows = await repository.listAll();
    return rows.map((row) => ({
      key: row.khoa,
      value: row.giaTri,
      description: row.moTa,
      updatedById: row.nguoiCapNhatId,
      updatedAt: row.updatedAt,
    }));
  }

  // M11 / SEQ-29: kiểm giá trị theo schema của từng khóa trước khi ghi.
  async function updateConfig(
    actorId: string,
    key: SystemConfigKey,
    value: unknown,
    reason: string | undefined
  ) {
    const parsed = SystemConfigValueSchemas[key].safeParse(value);
    if (!parsed.success) {
      throw new AppError(
        422,
        `Invalid value for ${key}: ${parsed.error.issues.map((issue) => issue.message).join('; ')}`,
        'CONFIG_VALUE_INVALID'
      );
    }

    const updated = await repository.updateValue(
      key,
      parsed.data as Prisma.InputJsonValue,
      actorId,
      reason ?? null
    );
    if (!updated) {
      throw new AppError(404, 'Configuration key not found.', 'CONFIG_MISSING');
    }
    cache.delete(key);

    logger.info('[System Config Service] Update configuration success', {
      action: 'system_config.updated',
      actorId,
      key,
    });
    return {
      key: updated.khoa,
      value: updated.giaTri,
      description: updated.moTa,
      updatedById: updated.nguoiCapNhatId,
      updatedAt: updated.updatedAt,
    };
  }

  return {
    getValue,
    getMinimumAge: () => getValue('tuoi_toi_thieu'),
    listConfig,
    updateConfig,
  };
}

export type SystemConfigService = ReturnType<typeof createSystemConfigService>;

export const systemConfigService = createSystemConfigService();

export const getSystemConfigValue = systemConfigService.getValue;
export const getMinimumAge = systemConfigService.getMinimumAge;
export const listConfig = systemConfigService.listConfig;
export const updateConfig = systemConfigService.updateConfig;
