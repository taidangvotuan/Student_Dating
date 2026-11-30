import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import {
  catalogRepository,
  type CatalogDeleteResult,
  type CatalogRepository,
  type CatalogWriteResult,
  type GroupRecord,
  type InterestRecord,
} from './catalog.repository.js';
import type {
  CreateInterestBody,
  CreateInterestGroupBody,
  UpdateInterestBody,
  UpdateInterestGroupBody,
} from './catalog.schemas.js';

function unwrap<T>(result: CatalogWriteResult<T>, label: string): T {
  switch (result.kind) {
    case 'ok':
      return result.record;
    case 'not-found':
      throw new AppError(404, `${label} not found.`, 'CATALOG_NOT_FOUND');
    case 'duplicate-name':
      throw new AppError(409, `${label} name already exists.`, 'DUPLICATE_NAME');
    case 'group-not-found':
      throw new AppError(422, 'Interest group not found.', 'INTEREST_GROUP_NOT_FOUND');
  }
}

function toDeleteResponse(result: CatalogDeleteResult, id: string, label: string) {
  if (result.kind === 'not-found') {
    throw new AppError(404, `${label} not found.`, 'CATALOG_NOT_FOUND');
  }
  return { id, outcome: result.kind === 'deleted' ? 'DA_XOA' : 'DA_TAT' } as const;
}

function toGroupResponse(record: GroupRecord) {
  const { _count, ...group } = record;
  return { ...group, interestCount: _count.interests };
}

function toInterestResponse(record: InterestRecord) {
  const { _count, ...interest } = record;
  return {
    ...interest,
    selectedByCount: _count.profileInterests,
    usedInCriteriaCount: _count.tieuChiSoThich,
  };
}

export function createCatalogService(repository: CatalogRepository = catalogRepository) {
  function logChange(actorId: string, action: string, id: string) {
    logger.info('[Catalog Service] Catalog updated', { action, actorId, id });
  }

  return {
    async listGroups() {
      return (await repository.listGroups()).map(toGroupResponse);
    },
    async createGroup(actorId: string, body: CreateInterestGroupBody) {
      const record = unwrap(await repository.createGroup(actorId, body), 'Interest group');
      logChange(actorId, 'catalog.group.created', record.id);
      return toGroupResponse(record);
    },
    async updateGroup(actorId: string, id: string, body: UpdateInterestGroupBody, reason?: string) {
      const record = unwrap(await repository.updateGroup(actorId, id, body, reason ?? null), 'Interest group');
      logChange(actorId, 'catalog.group.updated', id);
      return toGroupResponse(record);
    },
    async deleteGroup(actorId: string, id: string, reason?: string) {
      const response = toDeleteResponse(await repository.deleteGroup(actorId, id, reason ?? null), id, 'Interest group');
      logChange(actorId, 'catalog.group.removed', id);
      return response;
    },

    async listInterests() {
      return (await repository.listInterests()).map(toInterestResponse);
    },
    async createInterest(actorId: string, body: CreateInterestBody) {
      const record = unwrap(await repository.createInterest(actorId, body), 'Interest');
      logChange(actorId, 'catalog.interest.created', record.id);
      return toInterestResponse(record);
    },
    async updateInterest(actorId: string, id: string, body: UpdateInterestBody, reason?: string) {
      const record = unwrap(await repository.updateInterest(actorId, id, body, reason ?? null), 'Interest');
      logChange(actorId, 'catalog.interest.updated', id);
      return toInterestResponse(record);
    },
    async deleteInterest(actorId: string, id: string, reason?: string) {
      const response = toDeleteResponse(await repository.deleteInterest(actorId, id, reason ?? null), id, 'Interest');
      logChange(actorId, 'catalog.interest.removed', id);
      return response;
    },
  };
}

const catalogService = createCatalogService();

export const listGroups = catalogService.listGroups;
export const createGroup = catalogService.createGroup;
export const updateGroup = catalogService.updateGroup;
export const deleteGroup = catalogService.deleteGroup;
export const listInterests = catalogService.listInterests;
export const createInterest = catalogService.createInterest;
export const updateInterest = catalogService.updateInterest;
export const deleteInterest = catalogService.deleteInterest;
