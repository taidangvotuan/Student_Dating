import type { NextFunction, Request, Response } from 'express';
import { MatchTargetParamsSchema } from './matching.schemas.js';
import * as MatchingService from './matching.service.js';

export function createMatchingController(
  service: Pick<typeof MatchingService, 'cancelMatch'> = MatchingService
) {
  return {
    async cancelMatch(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const { targetId } = MatchTargetParamsSchema.parse(req.params);
        await service.cancelMatch(req.user!.id, targetId);
        res.status(200).json({
          status: 'success',
          data: { action: 'HUY_KET_NOI' },
        });
      } catch (error) {
        next(error);
      }
    },
  };
}

const matchingController = createMatchingController();
export const { cancelMatch } = matchingController;
