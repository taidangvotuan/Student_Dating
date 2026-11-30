import type { NextFunction, Request, Response } from 'express';
import {
  ChangeAccountStatusSchema,
  ListAuditLogsQuerySchema,
  ListUsersQuerySchema,
  UserIdParamsSchema,
} from './admin.schemas.js';
import * as AdminService from './admin.service.js';

export function createAdminController(
  service: Pick<
    typeof AdminService,
    'listUsers' | 'getUser' | 'updateUserStatus' | 'listAuditLogs'
  > = AdminService
) {
  return {
    async listUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const query = ListUsersQuerySchema.parse(req.query);
        res.status(200).json({ status: 'success', data: await service.listUsers(query) });
      } catch (error) {
        next(error);
      }
    },

    async getUser(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const { userId } = UserIdParamsSchema.parse(req.params);
        res.status(200).json({ status: 'success', data: await service.getUser(userId) });
      } catch (error) {
        next(error);
      }
    },

    async updateUserStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const { userId } = UserIdParamsSchema.parse(req.params);
        const body = ChangeAccountStatusSchema.parse(req.body);
        res.status(200).json({
          status: 'success',
          data: await service.updateUserStatus(req.user!.id, userId, body),
        });
      } catch (error) {
        next(error);
      }
    },

    async listAuditLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const query = ListAuditLogsQuerySchema.parse(req.query);
        res.status(200).json({ status: 'success', data: await service.listAuditLogs(query) });
      } catch (error) {
        next(error);
      }
    },
  };
}

export const { listUsers, getUser, updateUserStatus, listAuditLogs } = createAdminController();
