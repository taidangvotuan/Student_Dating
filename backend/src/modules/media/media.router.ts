import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import {
  FinalizeMediaSchema,
  MediaAssetParamsSchema,
} from './media.schemas.js';
import { finalizeMedia, readMedia } from './media.service.js';
import * as MediaController from './media.controller.js';

const router = Router();

router.use(authenticate);
router.post('/upload-url', MediaController.createUploadUrl);

router.post('/finalize', async (req, res, next) => {
  try {
    const { assetId } = FinalizeMediaSchema.parse(req.body);
    res.json({
      status: 'success',
      data: await finalizeMedia(req.user!.id, assetId),
    });
  } catch (error) {
    next(error);
  }
});
router.get('/:assetId', async (req, res, next) => {
  try {
    const { assetId } = MediaAssetParamsSchema.parse(req.params);
    res.json({
      status: 'success',
      data: await readMedia(req.user!.id, assetId),
    });
  } catch (error) {
    next(error);
  }
});
export default router;
