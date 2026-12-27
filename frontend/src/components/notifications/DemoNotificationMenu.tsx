import { useNavigate } from "react-router-dom";
import { useDemo } from "../../app/DemoProvider";
import { useI18n } from "../../i18n";
import { candidateById } from "../../mocks/data";
import { openNotification } from "../../services/chat";
import { NotificationMenu } from "./NotificationMenu";

export function DemoNotificationMenu() {
  const { t } = useI18n();
  const { state, update } = useDemo();
  const navigate = useNavigate();
  return (
    <NotificationMenu
      items={state.notifications.map((item) => {
        const person = candidateById(item.actorId);
        return {
          id: item.id,
          title: t("notifications.newConnectionTitle"),
          body: t("notifications.alsoLikedYou", {
            name: person?.fullName || t("notifications.aFriend"),
          }),
          avatar: person?.avatar,
          createdAt: item.createdAt,
          unread: !item.readAt,
        };
      })}
      unreadCount={state.notifications.filter((item) => !item.readAt).length}
      onSelect={(id) => {
        const item = state.notifications.find((value) => value.id === id);
        update((current) => openNotification(current, id).state);
        if (item) navigate(`/chat/${item.conversationId}`);
      }}
      onMarkAllRead={() => {
        const readAt = new Date().toISOString();
        update((current) => ({
          ...current,
          notifications: current.notifications.map((item) => ({
            ...item,
            readAt: item.readAt || readAt,
          })),
        }));
      }}
    />
  );
}
