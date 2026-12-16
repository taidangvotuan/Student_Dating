import { Router } from "express";
import { authenticate } from "../../shared/middleware/authenticate.js";
import { requireStudent } from "../../shared/middleware/rbac.js";
import {
  ConversationParamsSchema,
  ConversationPageQuerySchema,
} from "./chat.schemas.js";
import { chatRepository, setConversationHidden } from "./chat.repository.js";
import * as ChatController from "./chat.controller.js";

const router = Router();

router.use(authenticate, requireStudent);
router.get("/", ChatController.listConversations);
router.get("/hidden", async (req, res, next) => {
  try {
    const query = ConversationPageQuerySchema.parse(req.query);
    res.json({
      status: "success",
      data: await chatRepository.listConversations(
        req.user!.id,
        query.limit,
        query.cursor,
        true,
      ),
    });
  } catch (error) {
    next(error);
  }
});
router.delete("/:conversationId", async (req, res, next) => {
  try {
    const { conversationId } = ConversationParamsSchema.parse(req.params);
    await setConversationHidden(req.user!.id, conversationId, true);
    res.json({ status: "success", data: { hidden: true } });
  } catch (error) {
    next(error);
  }
});
router.post("/:conversationId/restore", async (req, res, next) => {
  try {
    const { conversationId } = ConversationParamsSchema.parse(req.params);
    await setConversationHidden(req.user!.id, conversationId, false);
    res.json({ status: "success", data: { hidden: false } });
  } catch (error) {
    next(error);
  }
});
router.get("/:conversationId", ChatController.getConversation);
router.get("/:conversationId/messages", ChatController.listMessages);
router.post("/:conversationId/messages", ChatController.sendMessage);
router.delete(
  "/:conversationId/messages/:messageId",
  ChatController.deleteMessage,
);
router.put("/:conversationId/read", ChatController.markRead);

export default router;
