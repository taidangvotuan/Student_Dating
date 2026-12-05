import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bell, CheckCheck, LoaderCircle, X } from "lucide-react";
import { dateLabel, timeLabel } from "../../services/chat";
import "./notification-menu.css";

export interface NotificationPreview {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  unread: boolean;
  avatar?: string;
}

export function NotificationMenu({
  items,
  unreadCount,
  onSelect,
  onMarkAllRead,
  loading = false,
  error = "",
  onRetry,
}: {
  items: NotificationPreview[];
  unreadCount: number;
  onSelect: (id: string) => void | Promise<void>;
  onMarkAllRead: () => void | Promise<void>;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const generation = useRef(0);
  const titleId = useId();
  const dialogId = useId();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const latest = [...items]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);

  const close = useCallback((restoreFocus = true) => {
    if (!dialogRef.current?.open) return;
    generation.current += 1;
    dialogRef.current.close();
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  const position = useCallback(() => {
    const trigger = triggerRef.current?.getBoundingClientRect();
    const dialog = dialogRef.current;
    if (!trigger || !dialog) return;
    dialog.style.setProperty("--notification-top", `${trigger.bottom + 10}px`);
    dialog.style.setProperty(
      "--notification-right",
      `${Math.max(16, window.innerWidth - trigger.right)}px`,
    );
  }, []);

  useEffect(() => {
    close(false);
  }, [location.pathname, location.search, close]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("resize", position);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("resize", position);
    };
  }, [open, position]);

  async function act(id?: string) {
    if (busy) return;
    const currentGeneration = generation.current;
    setBusy(id ?? "mark-all");
    setActionError("");
    try {
      if (id !== undefined) await onSelect(id);
      else await onMarkAllRead();
      if (id !== undefined && generation.current === currentGeneration)
        close(false);
    } catch (err) {
      if (generation.current === currentGeneration)
        setActionError(
          err instanceof Error
            ? err.message
            : "Chưa thể cập nhật thông báo. Vui lòng thử lại.",
        );
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className="notification-button notification-preview-trigger"
        aria-label={`Thông báo nhanh, ${unreadCount} chưa đọc`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={dialogId}
        onClick={() => {
          if (dialogRef.current?.open) close();
          else {
            generation.current += 1;
            setActionError("");
            position();
            dialogRef.current?.showModal();
            setOpen(true);
          }
        }}
      >
        <Bell size={19} strokeWidth={1.85} aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="notification-preview-badge" aria-hidden="true">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>
      <dialog
        ref={dialogRef}
        id={dialogId}
        className="notification-preview-dialog"
        aria-labelledby={titleId}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          )
            close();
        }}
      >
        <header className="notification-preview-header">
          <h2 id={titleId}>Thông báo</h2>
          <button
            type="button"
            className="notification-preview-close"
            aria-label="Đóng thông báo nhanh"
            onClick={() => close()}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="notification-preview-toolbar">
          <span>
            {unreadCount
              ? `${unreadCount} chưa đọc`
              : "Bạn đã đọc hết thông báo"}
          </span>
          <button
            type="button"
            disabled={!unreadCount || loading || !!busy}
            onClick={() => void act()}
          >
            <CheckCheck size={15} aria-hidden="true" /> Đọc tất cả
          </button>
        </div>
        <div
          className="notification-preview-body"
          aria-busy={loading || !!busy}
        >
          {(actionError || error) && (
            <div className="notification-preview-error" role="alert">
              <p>{actionError || error}</p>
              {error && onRetry && (
                <button
                  type="button"
                  disabled={loading || !!busy}
                  onClick={onRetry}
                >
                  Thử lại
                </button>
              )}
            </div>
          )}
          {loading && !items.length ? (
            <p className="notification-preview-status" role="status">
              <LoaderCircle size={18} aria-hidden="true" /> Đang tải…
            </p>
          ) : latest.length ? (
            <ul className="notification-preview-list">
              {latest.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`notification-preview-item ${item.unread ? "is-unread" : ""}`}
                    disabled={!!busy}
                    onClick={() => void act(item.id)}
                  >
                    {item.avatar && (
                      <span className="notification-preview-avatar">
                        <img src={item.avatar} alt="" />
                      </span>
                    )}
                    <span className="notification-preview-copy">
                      <strong>{item.title}</strong>
                      <span>{item.body}</span>
                      <small>
                        <time dateTime={item.createdAt}>
                          {dateLabel(item.createdAt)} ·{" "}
                          {timeLabel(item.createdAt)}
                        </time>
                        {" · "}
                        {item.unread ? "Chưa đọc" : "Đã đọc"}
                      </small>
                    </span>
                    {item.unread && (
                      <span
                        className="notification-preview-unread"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          ) : !error ? (
            <div className="notification-preview-empty">
              <strong>Chưa có thông báo</strong>
              <p>Kết nối và tin nhắn mới sẽ hiện tại đây.</p>
            </div>
          ) : null}
        </div>
        <Link
          className="notification-preview-footer"
          to="/notifications"
          onClick={() => close(false)}
        >
          Xem tất cả thông báo
        </Link>
      </dialog>
    </>
  );
}
