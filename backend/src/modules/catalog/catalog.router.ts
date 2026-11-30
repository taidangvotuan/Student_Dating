import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/rbac.js';
import * as CatalogController from './catalog.controller.js';

// M11 / SEQ-29 / C6: danh mục sở thích chỉ ADMIN quản lý. Mount tại /api/admin.
const router = Router();

router.use(authenticate, requireRole(UserRole.ADMIN));
router.get('/interest-groups', CatalogController.listGroups);
router.post('/interest-groups', CatalogController.createGroup);
router.patch('/interest-groups/:id', CatalogController.updateGroup);
router.delete('/interest-groups/:id', CatalogController.deleteGroup);
router.get('/interests', CatalogController.listInterests);
router.post('/interests', CatalogController.createInterest);
router.patch('/interests/:id', CatalogController.updateInterest);
router.delete('/interests/:id', CatalogController.deleteInterest);

export default router;
