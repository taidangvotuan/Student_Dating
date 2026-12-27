import { useCallback } from "react";
import { translate, useI18n, type Locale } from "../i18n";
import { acknowledgement, errorText, likeResponse } from "./api";
import type { NotificationItem } from "./notification-actions";
import { usePilot } from "./PilotProvider";

export function getHeldLikeHint(locale: Locale = "vi"): string {
  return translate(locale, "discovery.heldLikeHint");
}

export function getHeldLikeLink(locale: Locale = "vi") {
  return { to: "/profile", label: translate(locale, "discovery.heldLikeLink") };
}

/** Told to a student whose own profile is not published yet, right after they like someone. */
export const HELD_LIKE_HINT = getHeldLikeHint("vi");

/** Where a student whose like is held can finish the profile that holds it. */
export const HELD_LIKE_LINK = getHeldLikeLink("vi");

export type LikeReplyAction = "like" | "skip";

export interface LikeReplyResult {
  text: string;
  link?: { to: string; label: string };
}

/** The sender's name on a "liked you" notification. */
export function likerName(
  item: NotificationItem,
  locale: Locale = "vi",
): string {
  return item.actorProfile?.fullName || translate(locale, "likes.thatPerson");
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
  const { locale, t } = useI18n();
  const { request, refresh } = usePilot();
  return useCallback(
    async (
      item: NotificationItem,
      action: LikeReplyAction,
    ): Promise<LikeReplyResult> => {
      const actorId = item.references.actorId;
      if (!actorId) throw new Error(t("likes.missingActor"));
      const name = likerName(item, locale);
      const path = `/interactions/${encodeURIComponent(actorId)}/${action}`;
      let held = false;
      try {
        if (action === "like")
          held =
            (await request(path, likeResponse, { method: "POST" }))
              .heldUntilPublished ?? false;
        else await request(path, acknowledgement, { method: "POST" });
      } catch (err) {
        throw new Error(errorText(err, locale), { cause: err });
      }
      refresh();
      if (action === "skip")
        return {
          text: t("likes.skipSuccess", { name }),
          link: {
            to: "/likes?tab=skipped",
            label: t("likes.skipLink"),
          },
        };
      if (held)
        return {
          text: t("likes.likeBackHeld", {
            name,
            hint: getHeldLikeHint(locale),
          }),
          link: getHeldLikeLink(locale),
        };
      return {
        text: t("likes.likeBackSuccess", { name }),
      };
    },
    [request, refresh, locale, t],
  );
}
