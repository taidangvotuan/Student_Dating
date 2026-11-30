import type { NextFunction, Request, Response } from 'express';
import { MatchParamsSchema } from './matching.schemas.js';
import * as MatchingService from './matching.service.js';

export function createMatchingController(
  service: Pick<typeof MatchingService, 'unmatch'> = MatchingService
) {
  return {
    async unmatch(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const { matchId } = MatchParamsSchema.parse(req.params);
        const result = await service.unmatch(req.user!.id, matchId);
        res.status(200).json({ status: 'success', data: { ...result, status: 'DA_HUY' } });
      } catch (error) {
        next(error);
      }
    },
  };
}

export const { unmatch } = createMatchingController();
