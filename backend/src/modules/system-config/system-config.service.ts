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

export function createSystemConfigService(
  repository: SystemConfigRepository = systemConfigRepository
) {
  async function getValue<Key extends SystemConfigKey>(
    key: Key
  ): Promise<SystemConfigValues[Key]> {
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
    return parsed.data as SystemConfigValues[Key];
  }

  return {
    getValue,
    getMinimumAge: () => getValue('tuoi_toi_thieu'),
  };
}

export type SystemConfigService = ReturnType<typeof createSystemConfigService>;

const systemConfigService = createSystemConfigService();

export const getSystemConfigValue = systemConfigService.getValue;
export const getMinimumAge = systemConfigService.getMinimumAge;
