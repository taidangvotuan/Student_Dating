import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bell, CheckCheck, Heart, LoaderCircle, X } from "lucide-react";
import { dateLabel, timeLabel } from "../../services/dates";
import { useI18n } from "../../i18n";
import "./notification-menu.css";

export interface NotificationPreview {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  unread: boolean;
  avatar?: string;
  /** A "liked you" notice that can be answered here; `name` is its sender's. */
  reply?: { name: string };
}

export type NotificationReply = "like" | "skip";

export interface NotificationReplyResult {
  text: string;
  link?: { to: string; label: string };
}

export function NotificationMenu({
  items,
  unreadCount,
  onSelect,
  onMarkAllRead,
  loading = false,
  error = "",
  onRetry,
  onReply,
}: {
  items: NotificationPreview[];
  unreadCount: number;
  onSelect: (id: string) => void | Promise<void>;
  onMarkAllRead: () => void | Promise<void>;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  /** Likes back or skips the sender of a notice that has `reply`. */
  onReply?: (
    id: string,
    action: NotificationReply,
  ) => Promise<NotificationReplyResult>;
}) {
  const { t } = useI18n();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const generation = useRef(0);
  const titleId = useId();
  const dialogId = useId();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const [replyNotice, setReplyNotice] =
    useState<NotificationReplyResult | null>(null);
  const replyNoticeRef = useRef<HTMLDivElement>(null);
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

  // The answered notice loses its buttons, so focus moves to the result instead of the page.
  useEffect(() => {
    if (replyNotice) replyNoticeRef.current?.focus();
  }, [replyNotice]);

  async function reply(id: string, action: NotificationReply) {
    if (busy || !onReply) return;
    const currentGeneration = generation.current;
    setBusy(`${id}:${action}`);
    setActionError("");
    setReplyNotice(null);
    try {
      const result = await onReply(id, action);
      if (generation.current === currentGeneration) setReplyNotice(result);
    } catch (err) {
      if (generation.current === currentGeneration)
        setActionError(
          err instanceof Error
            ? err.message
            : t("notifications.replyError"),
        );
    } finally {
      setBusy("");
    }
  }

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
            : t("notifications.updateError"),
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
        aria-label={t("notifications.quickAria", { count: unreadCount })}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={dialogId}
        onClick={() => {
          if (dialogRef.current?.open) close();
          else {
            generation.current += 1;
            setActionError("");
            setReplyNotice(null);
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
          <h2 id={titleId}>{t("notifications.quickTitle")}</h2>
          <button
            type="button"
            className="notification-preview-close"
            aria-label={t("notifications.closeQuick")}
            onClick={() => close()}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="notification-preview-toolbar">
          <span>
            {unreadCount
              ? t("nav.unreadCount", { count: unreadCount })
              : t("notifications.allRead")}
          </span>
          <button
            type="button"
            disabled={!unreadCount || loading || !!busy}
            onClick={() => void act()}
          >
            <CheckCheck size={15} aria-hidden="true" />{" "}
            {t("notifications.readAll")}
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
                  {t("common.retry")}
                </button>
              )}
            </div>
          )}
          {replyNotice && (
            <div
              ref={replyNoticeRef}
              className="notification-preview-notice"
              tabIndex={-1}
            >
              <p role="status">{replyNotice.text}</p>
              {replyNotice.link && (
                <Link to={replyNotice.link.to} onClick={() => close(false)}>
                  {replyNotice.link.label}
                </Link>
              )}
            </div>
          )}
          {loading && !items.length ? (
            <p className="notification-preview-status" role="status">
              <LoaderCircle size={18} aria-hidden="true" />{" "}
              {t("common.loading")}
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
                        {item.unread ? t("common.unread") : t("common.read")}
                      </small>
                    </span>
                    {item.unread && (
                      <span
                        className="notification-preview-unread"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                  {item.reply && onReply && (
                    <div
                      className="notification-preview-reply"
                      role="group"
                      aria-label={t("notifications.replyAriaExact", {
                        name: item.reply.name,
                      })}
                    >
                      <button
                        type="button"
                        className="is-primary"
                        disabled={!!busy}
                        aria-label={`${t("common.likeBack")} ${item.reply.name}`}
                        onClick={() => void reply(item.id, "like")}
                      >
                        <Heart size={15} aria-hidden="true" />{" "}
                        {t("common.likeBack")}
                      </button>
                      <button
                        type="button"
                        disabled={!!busy}
                        aria-label={`${t("common.skip")} ${item.reply.name}`}
                        onClick={() => void reply(item.id, "skip")}
                      >
                        <X size={15} aria-hidden="true" /> {t("common.skip")}
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : !error ? (
            <div className="notification-preview-empty">
              <strong>{t("notifications.emptyExactTitle")}</strong>
              <p>{t("notifications.demoEmptyDesc")}</p>
            </div>
          ) : null}
        </div>
        <Link
          className="notification-preview-footer"
          to="/notifications"
          onClick={() => close(false)}
        >
          {t("notifications.viewAll")}
        </Link>
      </dialog>
    </>
  );
}
