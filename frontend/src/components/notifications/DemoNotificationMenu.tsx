import { useNavigate } from "react-router-dom";
import { useDemo } from "../../app/DemoProvider";
import { candidateById } from "../../mocks/data";
import { openNotification } from "../../services/chat";
import { NotificationMenu } from "./NotificationMenu";

export function DemoNotificationMenu() {
  const { state, update } = useDemo();
  const navigate = useNavigate();
  return (
    <NotificationMenu
      items={state.notifications.map((item) => ({
        id: item.id,
        title: "Bạn có một kết nối mới!",
        body: `${candidateById(item.actorId)?.fullName || "Một người bạn"} cũng thích bạn.`,
        avatar: candidateById(item.actorId)?.avatar,
        createdAt: item.createdAt,
        unread: !item.readAt,
      }))}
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
