import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireStudent } from '../../shared/middleware/rbac.js';
import * as ProfileController from './profile.controller.js';

const router = Router();

// Dating profiles belong to students; staff accounts have none.
router.use(authenticate, requireStudent);

router.get('/interests', ProfileController.listInterests);
router.get('/', ProfileController.getProfile);
router.patch('/', ProfileController.updateProfile);
router.put('/interests', ProfileController.setInterests);
router.put('/preferences', ProfileController.upsertPreferences);

export default router;
