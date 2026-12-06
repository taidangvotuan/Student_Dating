import { Router, type RequestHandler } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireVerifiedStudent } from '../../shared/middleware/require-verified-student.js';
import * as DiscoveryController from './discovery.controller.js';

type DiscoveryHandlers = Pick<
  typeof DiscoveryController,
  'getSearchCriteria' | 'updateSearchCriteria' | 'getDiscoveryFeed'
>;

export function createDiscoveryRouter(dependencies: {
  authenticate?: RequestHandler;
  requireVerifiedStudent?: RequestHandler;
  handlers?: DiscoveryHandlers;
} = {}) {
  const router = Router();
  const authenticateMiddleware = dependencies.authenticate ?? authenticate;
  const verifiedStudentMiddleware =
    dependencies.requireVerifiedStudent ?? requireVerifiedStudent;
  const handlers = dependencies.handlers ?? DiscoveryController;

  router.use(authenticateMiddleware);
  router.get('/criteria', handlers.getSearchCriteria);
  router.put('/criteria', handlers.updateSearchCriteria);
  router.get('/', verifiedStudentMiddleware, handlers.getDiscoveryFeed);

  return router;
}

export default createDiscoveryRouter();
