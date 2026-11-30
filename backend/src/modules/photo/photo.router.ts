import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import * as PhotoController from './photo.controller.js';

// M5 / SEQ-16: ảnh hồ sơ của chính người gọi. Mount tại /api/profile/photos.
const router = Router();

router.use(authenticate);
router.get('/', PhotoController.listPhotos);
router.post('/', PhotoController.addPhoto);
router.delete('/:photoId', PhotoController.deletePhoto);
router.put('/:photoId/avatar', PhotoController.setAvatar);

export default router;
