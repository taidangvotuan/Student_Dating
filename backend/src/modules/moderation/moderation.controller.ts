import type { NextFunction, Request, Response } from 'express';
import {
  BioParamsSchema,
  ContentDecisionSchema,
  ContentQueueQuerySchema,
  PhotoParamsSchema,
} from './moderation.schemas.js';
import * as ModerationService from './moderation.service.js';

export function createModerationController(
  service: Pick<
    typeof ModerationService,
    'listPhotoQueue' | 'listBioQueue' | 'decidePhoto' | 'decideBio'
  > = ModerationService
) {
  return {
    async listPhotoQueue(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const query = ContentQueueQuerySchema.parse(req.query);
        res.status(200).json({ status: 'success', data: await service.listPhotoQueue(query) });
      } catch (error) {
        next(error);
      }
    },

    async listBioQueue(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const query = ContentQueueQuerySchema.parse(req.query);
        res.status(200).json({ status: 'success', data: await service.listBioQueue(query) });
      } catch (error) {
        next(error);
      }
    },

    async decidePhoto(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const { photoId } = PhotoParamsSchema.parse(req.params);
        const body = ContentDecisionSchema.parse(req.body);
        res.status(200).json({
          status: 'success',
          data: await service.decidePhoto(req.user!.id, photoId, body),
        });
      } catch (error) {
        next(error);
      }
    },

    async decideBio(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const { itemId } = BioParamsSchema.parse(req.params);
        const body = ContentDecisionSchema.parse(req.body);
        res.status(200).json({
          status: 'success',
          data: await service.decideBio(req.user!.id, itemId, body),
        });
      } catch (error) {
        next(error);
      }
    },
  };
}

export const { listPhotoQueue, listBioQueue, decidePhoto, decideBio } = createModerationController();
