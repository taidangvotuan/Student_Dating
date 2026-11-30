import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { RATE_LIMITS, rateLimit } from '../../shared/middleware/rate-limit.js';
import * as MediaController from './media.controller.js';

const router = Router();

router.use(authenticate);
// m6: giới hạn số URL tải lên để tránh rác trong kho.
router.post('/upload-url', rateLimit(RATE_LIMITS.mediaUpload), MediaController.createUploadUrl);

export default router;
