import type { NextFunction, Request, Response } from 'express';
import {
  CatalogIdParamsSchema,
  CatalogReasonSchema,
  CreateInterestGroupSchema,
  CreateInterestSchema,
  UpdateInterestGroupSchema,
  UpdateInterestSchema,
} from './catalog.schemas.js';
import * as CatalogService from './catalog.service.js';

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

function handle(status: number, run: (req: Request) => Promise<unknown>): Handler {
  return async (req, res, next) => {
    try {
      res.status(status).json({ status: 'success', data: await run(req) });
    } catch (error) {
      next(error);
    }
  };
}

/** `reason` cho PATCH nằm trong query để body chỉ chứa trường của danh mục. */
function reasonFrom(req: Request): string | undefined {
  return CatalogReasonSchema.parse({
    ...(typeof req.query.reason === 'string' && { reason: req.query.reason }),
  }).reason;
}

export function createCatalogController(service: typeof CatalogService = CatalogService) {
  return {
    listGroups: handle(200, () => service.listGroups()),
    createGroup: handle(201, (req) =>
      service.createGroup(req.user!.id, CreateInterestGroupSchema.parse(req.body))
    ),
    updateGroup: handle(200, (req) =>
      service.updateGroup(
        req.user!.id,
        CatalogIdParamsSchema.parse(req.params).id,
        UpdateInterestGroupSchema.parse(req.body),
        reasonFrom(req)
      )
    ),
    deleteGroup: handle(200, (req) =>
      service.deleteGroup(req.user!.id, CatalogIdParamsSchema.parse(req.params).id, reasonFrom(req))
    ),
    listInterests: handle(200, () => service.listInterests()),
    createInterest: handle(201, (req) =>
      service.createInterest(req.user!.id, CreateInterestSchema.parse(req.body))
    ),
    updateInterest: handle(200, (req) =>
      service.updateInterest(
        req.user!.id,
        CatalogIdParamsSchema.parse(req.params).id,
        UpdateInterestSchema.parse(req.body),
        reasonFrom(req)
      )
    ),
    deleteInterest: handle(200, (req) =>
      service.deleteInterest(req.user!.id, CatalogIdParamsSchema.parse(req.params).id, reasonFrom(req))
    ),
  };
}

export const {
  listGroups,
  createGroup,
  updateGroup,
  deleteGroup,
  listInterests,
  createInterest,
  updateInterest,
  deleteInterest,
} = createCatalogController();
