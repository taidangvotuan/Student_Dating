import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, EmptyState } from "../components/ui";
import { dateLabel } from "../services/chat";
import {
  acknowledgement,
  errorText,
  notificationsResponse,
  type Conversation,
} from "./api";
import { LoadFeedback } from "./Feedback";
import { usePilot } from "./PilotProvider";
import { useResource } from "./useResource";
import { notificationDestination } from "./notification-actions";

export function useNotifications() {
  const { request, revision } = usePilot();
  const load = useCallback(
    (signal: AbortSignal) =>
      request("/notifications?limit=50", notificationsResponse, { signal }),
    [request],
  );
  return useResource(load, revision);
}

export function Notifications({
  resource,
  conversations,
}: {
  resource: ReturnType<typeof useNotifications>;
  conversations: Conversation[];
}) {
  const { request, refresh } = usePilot();
  const navigate = useNavigate();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [cursor, setCursor] = useState("");
  const load = useCallback(
    (signal: AbortSignal) =>
      request(
        `/notifications?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        notificationsResponse,
        { signal },
      ),
    [request, cursor],
  );
  const page = useResource(load);
  const displayed = cursor ? page : resource;

  async function select(
    item: NonNullable<typeof resource.data>["items"][number],
  ) {
    setBusy(item.id);
    setError("");
    try {
      if (item.status === "CHUA_DOC") {
        await request(
          `/notifications/${encodeURIComponent(item.id)}/read`,
          acknowledgement,
          { method: "PUT" },
        );
        refresh();
        page.retry();
      }
      const destination = await notificationDestination(
        request,
        item,
        conversations,
      );
      if (destination) navigate(destination);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy("");
    }
  }
  const unreadCount = resource.data?.unreadCount ?? 0;

  return (
    <div className="pilot-notifications-page">
      <header className="pilot-notifications-header">
        <h1>Thông báo</h1>
        <span className="pilot-notifications-count">
          {unreadCount} chưa đọc
        </span>
      </header>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <LoadFeedback
        {...displayed}
        loading={displayed.loading && !displayed.data}
      />
      {displayed.data && (
        <section
          className="pilot-notifications-feed"
          aria-label="Danh sách thông báo"
        >
          {displayed.data.items.length ? (
            <div className="pilot-notifications-list">
              {displayed.data.items.map((item) => {
                const unread = item.status === "CHUA_DOC";
                return (
                  <button
                    className={`pilot-notification${unread ? " is-unread" : ""}`}
                    type="button"
                    key={item.id}
                    disabled={!!busy}
                    onClick={() => {
                      void select(item);
                    }}
                  >
                    <span className="pilot-notification-head">
                      <span className="pilot-notification-title">
                        {unread && (
                          <span
                            className="pilot-notification-dot"
                            aria-hidden="true"
                          />
                        )}
                        <strong>{item.title}</strong>
                      </span>
                      <small className="pilot-notification-meta">
                        {dateLabel(item.createdAt)} ·{" "}
                        {unread ? "Chưa đọc" : "Đã đọc"}
                      </small>
                    </span>
                    <span className="pilot-notification-body">{item.body}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title="Chưa có thông báo"
              description="Các cập nhật ghép đôi và tin nhắn mới sẽ hiển thị tại đây."
            />
          )}
          {(cursor || displayed.data.nextCursor) && (
            <div className="pilot-notifications-pagination">
              {cursor && (
                <Button variant="ghost" onClick={() => setCursor("")}>
                  Về đầu danh sách
                </Button>
              )}
              {displayed.data.nextCursor && (
                <Button
                  variant="secondary"
                  onClick={() => setCursor(displayed.data?.nextCursor ?? "")}
                >
                  Trang thông báo tiếp theo
                </Button>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
