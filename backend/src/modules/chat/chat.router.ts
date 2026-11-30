import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireVerifiedStudent } from '../../shared/middleware/require-verified-student.js';
import * as ChatController from './chat.controller.js';

const router = Router();

router.use(authenticate);
router.get('/', ChatController.listConversations);
router.get('/:conversationId', ChatController.getConversation);
router.get('/:conversationId/messages', ChatController.listMessages);
// C2 / Constraint-02 / SEQ-22: chỉ sinh viên đã xác thực mới gửi được tin nhắn.
router.post('/:conversationId/messages', requireVerifiedStudent, ChatController.sendMessage);
router.delete(
  '/:conversationId/messages/:messageId',
  ChatController.deleteMessage
);
router.put('/:conversationId/read', ChatController.markRead);

export default router;