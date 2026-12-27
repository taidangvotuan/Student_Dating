import { useNavigate } from "react-router-dom";
import { NotificationMenu } from "../components/notifications/NotificationMenu";
import { useI18n } from "../i18n";
import { acknowledgement, type Conversation } from "./api";
import { canReplyToLike, likerName, useLikeReply } from "./like-reply";
import type { useNotifications } from "./Notifications";
import { notificationDestination } from "./notification-actions";
import { usePilot } from "./PilotProvider";

export function PilotNotificationMenu({
  resource,
  conversations,
}: {
  resource: ReturnType<typeof useNotifications>;
  conversations: Conversation[];
}) {
  const { locale, t } = useI18n();
  const { request, refresh } = usePilot();
  const navigate = useNavigate();
  const replyToLike = useLikeReply();
  return (
    <NotificationMenu
      items={(resource.data?.items ?? []).map((item) => ({
        ...item,
        unread: item.status === "CHUA_DOC",
        reply: canReplyToLike(item)
          ? { name: likerName(item, locale) }
          : undefined,
      }))}
      unreadCount={resource.data?.unreadCount ?? 0}
      loading={resource.loading && !resource.data}
      error={resource.error}
      onRetry={resource.retry}
      onReply={async (id, action) => {
        const item = resource.data?.items.find((value) => value.id === id);
        if (!item) throw new Error(t("error.404"));
        return replyToLike(item, action);
      }}
      onSelect={async (id) => {
        const item = resource.data?.items.find((value) => value.id === id);
        if (!item) return;
        if (item.status === "CHUA_DOC") {
          await request(
            `/notifications/${encodeURIComponent(id)}/read${locale === "en" ? "?locale=en" : ""}`,
            acknowledgement,
            { method: "PUT" },
          );
          refresh();
        }
        const destination = await notificationDestination(
          request,
          item,
          conversations,
        );
        if (destination) navigate(destination);
      }}
      onMarkAllRead={async () => {
        await request("/notifications/read-all", acknowledgement, {
          method: "PUT",
        });
        refresh();
      }}
    />
  );
}
