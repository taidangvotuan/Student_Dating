import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCheck, X } from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import { useI18n } from "../../i18n";
import { candidateById } from "../../mocks/data";
import { openNotification } from "../../services/chat";
import { dateLabel, timeLabel } from "../../services/dates";
import { Button, EmptyState } from "../../components/ui";

export default function NotificationsPage() {
  const { t } = useI18n();
  const { state, update, notify } = useDemo();
  const navigate = useNavigate();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const unread = state.notifications.filter((item) => !item.readAt).length;
  const items = state.notifications.filter(
    (item) => !onlyUnread || !item.readAt,
  );

  function open(id: string) {
    const result = openNotification(state, id);
    update(() => result.state);
    if (result.conversationId) navigate(`/chat/${result.conversationId}`);
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>{t("notifications.title")}</h1>
          <p>
            {unread
              ? t("nav.unreadCount", { count: unread })
              : t("notifications.allReadShort")}
          </p>
        </div>
        <Button
          variant="secondary"
          disabled={!unread}
          onClick={() => {
            update((s) => ({
              ...s,
              notifications: s.notifications.map((item) => ({
                ...item,
                readAt: item.readAt || new Date().toISOString(),
              })),
            }));
            notify(t("notifications.markedAllRead"));
          }}
        >
          <CheckCheck size={16} aria-hidden="true" />{" "}
          {t("notifications.readAll")}
        </Button>
      </div>
      <section className="notifications-panel panel">
        <div
          className="notification-tabs"
          aria-label={t("notifications.filterAria")}
        >
          <button
            type="button"
            className={!onlyUnread ? "selected" : ""}
            aria-pressed={!onlyUnread}
            onClick={() => setOnlyUnread(false)}
          >
            {t("notifications.tabAll")}{" "}
            <span>({state.notifications.length})</span>
          </button>
          <button
            type="button"
            className={onlyUnread ? "selected" : ""}
            aria-pressed={onlyUnread}
            onClick={() => setOnlyUnread(true)}
          >
            {t("notifications.tabUnread")} <span>({unread})</span>
          </button>
        </div>
        {items.length ? (
          <ul className="notification-list">
            {items.map((item, index) => {
              const person = candidateById(item.actorId);
              const name = person?.fullName || t("notifications.aFriend");
              return (
                <li
                  className={`notification-item ${item.readAt ? "" : "unread"}`}
                  style={{ animationDelay: `${Math.min(index, 6) * 40}ms` }}
                  key={item.id}
                >
                  <button
                    className="notification-content"
                    onClick={() => open(item.id)}
                  >
                    <span className="notification-avatar">
                      <img src={person?.avatar} alt="" />
                    </span>
                    <span className="notification-copy">
                      <strong>{t("notifications.newConnectionTitle")}</strong>
                      <span>{t("notifications.alsoLikedYou", { name })}</span>
                      <small>
                        <time dateTime={item.createdAt}>
                          {dateLabel(item.createdAt)} ·{" "}
                          {timeLabel(item.createdAt)}
                        </time>{" "}
                        · {item.readAt ? t("common.read") : t("common.unread")}
                      </small>
                    </span>
                  </button>
                  <Button
                    variant="ghost"
                    aria-label={t("notifications.hideAria", { name })}
                    onClick={() => {
                      update((s) => ({
                        ...s,
                        notifications: s.notifications.filter(
                          (n) => n.id !== item.id,
                        ),
                      }));
                      notify(t("notifications.hiddenNotice"));
                    }}
                  >
                    <X size={16} aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            title={
              onlyUnread
                ? t("notifications.allRead")
                : t("notifications.emptyExactTitle")
            }
            description={
              onlyUnread
                ? t("notifications.noUnreadLeft")
                : t("notifications.demoEmptyDesc")
            }
          />
        )}
      </section>
    </>
  );
}
