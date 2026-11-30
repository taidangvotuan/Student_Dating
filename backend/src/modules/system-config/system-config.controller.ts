import type { NextFunction, Request, Response } from 'express';
import {
  SystemConfigKeyParamsSchema,
  UpdateSystemConfigSchema,
} from './system-config.schemas.js';
import * as SystemConfigService from './system-config.service.js';

export function createSystemConfigController(
  service: Pick<typeof SystemConfigService, 'listConfig' | 'updateConfig'> = SystemConfigService
) {
  return {
    async listConfig(_req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        res.status(200).json({ status: 'success', data: await service.listConfig() });
      } catch (error) {
        next(error);
      }
    },

    async updateConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const { key } = SystemConfigKeyParamsSchema.parse(req.params);
        const { value, reason } = UpdateSystemConfigSchema.parse(req.body);
        const updated = await service.updateConfig(req.user!.id, key, value, reason);
        res.status(200).json({ status: 'success', data: updated });
      } catch (error) {
        next(error);
      }
    },
  };
}

export const { listConfig, updateConfig } = createSystemConfigController();
