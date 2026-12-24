import { useCallback } from "react";
import { acknowledgement, errorText, likeResponse } from "./api";
import type { NotificationItem } from "./notification-actions";
import { usePilot } from "./PilotProvider";

/** Told to a student whose own profile is not published yet, right after they like someone. */
export const HELD_LIKE_HINT =
  "Bạn ấy sẽ nhận được thông báo khi hồ sơ của bạn được duyệt và hiển thị công khai.";

/** Where a student whose like is held can finish the profile that holds it. */
export const HELD_LIKE_LINK = { to: "/profile", label: "Hoàn thiện hồ sơ" };

export type LikeReplyAction = "like" | "skip";

export interface LikeReplyResult {
  text: string;
  link?: { to: string; label: string };
}

/** The sender's name on a "liked you" notification. */
export function likerName(item: NotificationItem): string {
  return item.actorProfile?.fullName || "bạn ấy";
}

/** A "liked you" notification that can still be answered from where it is shown. */
export function canReplyToLike(item: NotificationItem): boolean {
  return (
    item.type === "DUOC_THICH" && !!item.canRespond && !!item.references.actorId
  );
}

/**
 * Answers a "liked you" notification by liking its sender back or skipping them. The server
 * marks the notification read, so the refreshed inbox no longer offers the answer.
 */
export function useLikeReply() {
  const { request, refresh } = usePilot();
  return useCallback(
    async (
      item: NotificationItem,
      action: LikeReplyAction,
    ): Promise<LikeReplyResult> => {
      const actorId = item.references.actorId;
      if (!actorId) throw new Error("Không tìm thấy người đã thích bạn.");
      const name = likerName(item);
      const path = `/interactions/${encodeURIComponent(actorId)}/${action}`;
      let held = false;
      try {
        if (action === "like")
          held =
            (await request(path, likeResponse, { method: "POST" }))
              .heldUntilPublished ?? false;
        else await request(path, acknowledgement, { method: "POST" });
      } catch (err) {
        throw new Error(errorText(err), { cause: err });
      }
      refresh();
      if (action === "skip")
        return {
          text: `Đã bỏ qua ${name}.`,
          link: {
            to: "/likes?tab=skipped",
            label: "Đổi ý trong mục Đã bỏ qua",
          },
        };
      if (held)
        return {
          text: `Đã thích lại ${name}. ${HELD_LIKE_HINT}`,
          link: HELD_LIKE_LINK,
        };
      return {
        text: `Bạn đã thích lại ${name}. Hai bạn sẽ được ghép đôi trong giây lát.`,
      };
    },
    [request, refresh],
  );
}
