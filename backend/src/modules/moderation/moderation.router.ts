import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/rbac.js';
import * as ModerationController from './moderation.controller.js';

// M5 / SEQ-27 / C6: kiểm duyệt nội dung chỉ dành cho MODERATOR. Mount tại /api/moderation.
const router = Router();

router.use(authenticate, requireRole(UserRole.MODERATOR));
router.get('/content/photos', ModerationController.listPhotoQueue);
router.get('/content/bios', ModerationController.listBioQueue);
router.patch('/content/photos/:photoId', ModerationController.decidePhoto);
router.patch('/content/bios/:itemId', ModerationController.decideBio);

export default router;
