import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireStudent } from '../../shared/middleware/rbac.js';
import * as DiscoveryController from './discovery.controller.js';

const router = Router();

router.use(authenticate, requireStudent);
router.get('/criteria', DiscoveryController.getSearchCriteria);
router.put('/criteria', DiscoveryController.updateSearchCriteria);

router.get('/', DiscoveryController.getDiscoveryFeed);

export default router;
