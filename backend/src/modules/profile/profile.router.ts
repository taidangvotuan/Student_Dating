import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import * as ProfileController from './profile.controller.js';

const router = Router();

// All profile operations require authentication
router.use(authenticate);

router.get('/interests', ProfileController.listInterests);
router.get('/', ProfileController.getProfile);
router.patch('/', ProfileController.updateProfile);
router.put('/interests', ProfileController.setInterests);
// M13: cùng service với PUT /api/discovery/criteria.
router.put('/preferences', ProfileController.upsertPreferences);
// M14 / SEQ-18: vị trí GPS (làm tròn ~1 km).
router.put('/location', ProfileController.setLocation);
router.delete('/location', ProfileController.clearLocation);
// M15 / Constraint-06: cấu hình hiển thị từng trường.
router.put('/privacy', ProfileController.updatePrivacy);
// M15: hồ sơ người khác theo quyền riêng tư. Đặt cuối để không che các đường dẫn cố định.
router.get('/:studentId', ProfileController.getPublicProfile);

export default router;
