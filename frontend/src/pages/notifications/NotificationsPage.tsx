import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCheck, X } from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import { candidateById } from "../../mocks/data";
import { openNotification } from "../../services/chat";
import { dateLabel, timeLabel } from "../../services/dates";
import { Button, EmptyState } from "../../components/ui";

export default function NotificationsPage() {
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
          <h1>Thông báo</h1>
          <p>{unread ? `${unread} chưa đọc` : "Đã xem tất cả thông báo."}</p>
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
            notify("Đã đánh dấu tất cả là đã đọc.");
          }}
        >
          <CheckCheck size={16} aria-hidden="true" /> Đọc tất cả
        </Button>
      </div>
      <section className="notifications-panel panel">
        <div className="notification-tabs" aria-label="Lọc thông báo">
          <button
            type="button"
            className={!onlyUnread ? "selected" : ""}
            aria-pressed={!onlyUnread}
            onClick={() => setOnlyUnread(false)}
          >
            Tất cả <span>({state.notifications.length})</span>
          </button>
          <button
            type="button"
            className={onlyUnread ? "selected" : ""}
            aria-pressed={onlyUnread}
            onClick={() => setOnlyUnread(true)}
          >
            Chưa đọc <span>({unread})</span>
          </button>
        </div>
        {items.length ? (
          <ul className="notification-list">
            {items.map((item, index) => {
              const person = candidateById(item.actorId);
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
                      <strong>Bạn có một kết nối mới!</strong>
                      <span>
                        {person?.fullName || "Một người bạn"} cũng thích bạn.
                      </span>
                      <small>
                        <time dateTime={item.createdAt}>
                          {dateLabel(item.createdAt)} ·{" "}
                          {timeLabel(item.createdAt)}
                        </time>{" "}
                        · {item.readAt ? "Đã đọc" : "Chưa đọc"}
                      </small>
                    </span>
                  </button>
                  <Button
                    variant="ghost"
                    aria-label={`Ẩn thông báo từ ${person?.fullName || "người bạn"}`}
                    onClick={() => {
                      update((s) => ({
                        ...s,
                        notifications: s.notifications.filter(
                          (n) => n.id !== item.id,
                        ),
                      }));
                      notify("Đã ẩn thông báo.");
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
              onlyUnread ? "Bạn đã đọc hết thông báo" : "Chưa có thông báo"
            }
            description={
              onlyUnread
                ? "Không còn thông báo nào chưa xem."
                : "Kết nối và tin nhắn mới sẽ hiện tại đây."
            }
          />
        )}
      </section>
    </>
  );
}
