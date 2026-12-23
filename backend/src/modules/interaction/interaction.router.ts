import { Router } from "express";
import { authenticate } from "../../shared/middleware/authenticate.js";
import { requireStudent } from "../../shared/middleware/rbac.js";
import { z } from "zod";
import { listBlockedUsers } from "./interaction-blocklist.js";
import {
  listLikedProfiles,
  listReceivedLikes,
  listSkippedProfiles,
} from "./interaction-likes.js";
import { LikedProfilesQuerySchema } from "./interaction.schemas.js";
import * as InteractionController from "./interaction.controller.js";

const router = Router();

router.use(authenticate, requireStudent);
router.get("/likes/received", async (req, res, next) => {
  try {
    const query = LikedProfilesQuerySchema.parse(req.query);
    res.json({
      status: "success",
      data: await listReceivedLikes(req.user!.id, query.limit, query.cursor),
    });
  } catch (error) {
    next(error);
  }
});
router.get("/likes", async (req, res, next) => {
  try {
    const query = LikedProfilesQuerySchema.parse(req.query);
    res.json({
      status: "success",
      data: await listLikedProfiles(req.user!.id, query.limit, query.cursor),
    });
  } catch (error) {
    next(error);
  }
});
router.get("/skips", async (req, res, next) => {
  try {
    const query = LikedProfilesQuerySchema.parse(req.query);
    res.json({
      status: "success",
      data: await listSkippedProfiles(req.user!.id, query.limit, query.cursor),
    });
  } catch (error) {
    next(error);
  }
});
router.get("/blocks", async (req, res, next) => {
  try {
    const query = z
      .object({
        limit: z.coerce.number().int().min(1).max(50).default(20),
        cursor: z.string().uuid().optional(),
      })
      .parse(req.query);
    res.json({
      status: "success",
      data: await listBlockedUsers(req.user!.id, query.limit, query.cursor),
    });
  } catch (error) {
    next(error);
  }
});
router.post("/:targetId/like", InteractionController.like);
router.post("/:targetId/skip", InteractionController.skip);
router.delete("/:targetId/skip", InteractionController.undoSkip);
router.post("/:targetId/block", InteractionController.block);
router.post("/:targetId/unmatch", InteractionController.unmatch);
router.delete("/:targetId/block", InteractionController.unblock);

export default router;
