import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { z } from "zod";
import { ArrowLeft } from "lucide-react";
import { Button, EmptyState, Modal } from "../components/ui";
import { dateLabel, timeLabel } from "../services/chat";
import {
  acknowledgement,
  conversationsResponse,
  conversationSchema,
  payload,
  errorText,
  messageResponse,
  messagesResponse,
  type Conversation,
  type Message,
} from "./api";
import { LoadFeedback } from "./Feedback";
import { usePilot } from "./PilotProvider";
import { ReportDialog, type ReportTarget } from "./ReportDialog";
import { useResource } from "./useResource";

function monogram(name: string) {
  const parts = name.trim().split(/\s+/);
  return (parts.at(-1)?.charAt(0) ?? "?").toLocaleUpperCase("vi");
}

const pilotChatStyles = `
  .pilot-editorial-chat.chat-layout {
    border: 1px solid #dfd8cd;
    border-radius: 14px;
    background: #fffdf9;
    box-shadow: 0 12px 34px rgba(28, 34, 26, 0.05);
  }
  .pilot-editorial-chat .conversation-list {
    background: #f5f1ea;
    border-right: 1px solid #e2dcd1;
  }
  .pilot-editorial-chat .conversation-list-top {
    padding: 18px 16px 14px;
    border-bottom: 1px solid #e4ded3;
    background: #f5f1ea;
  }
  .pilot-editorial-chat .conversation-item {
    padding: 14px 16px;
    gap: 12px;
    align-items: center;
    border-left: 3px solid transparent;
    background: transparent;
    transition: background-color 160ms ease, border-left-color 160ms ease;
  }
  .pilot-editorial-chat .conversation-item:hover {
    background: #ece5da;
  }
  .pilot-editorial-chat .conversation-item.selected {
    background: #fffdf9;
    border-left-color: var(--brand-green);
  }
  .pilot-editorial-chat .chat-placeholder {
    background: #fffdf9;
  }
  @keyframes pilot-thread-fade {
    from {
      transform: translate3d(0, 4px, 0);
    }
    to {
      transform: translate3d(0, 0, 0);
    }
  }
  @keyframes pilot-msg-spring {
    from {
      transform: translate3d(0, 6px, 0) scale(0.985);
    }
    to {
      transform: translate3d(0, 0, 0) scale(1);
    }
  }
  .pilot-thread-enter {
    animation: pilot-thread-fade 210ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  .pilot-msg-fresh {
    animation: pilot-msg-spring 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
    transform-origin: bottom right;
  }
  .pilot-composer-bar {
    border-top: 1px solid #e5dfd4;
    padding: 12px 16px;
    background: #faf6ef;
  }
  .pilot-composer-tray {
    display: flex;
    align-items: flex-end;
    gap: 8px;
    width: 100%;
    padding: 5px 6px 5px 14px;
    border-radius: 12px;
    background: #fffdf9;
    border: 1px solid #d9d2c5;
    transition: border-color 160ms ease, box-shadow 160ms ease;
  }
  .pilot-composer-tray:focus-within {
    border-color: var(--brand-green);
    box-shadow: 0 0 0 3px rgba(23, 107, 91, 0.12);
  }
  .pilot-composer-tray textarea {
    flex: 1;
    border: 0 !important;
    background: transparent !important;
    box-shadow: none !important;
    padding: 8px 0;
    min-height: 38px;
    max-height: 112px;
    resize: none;
    font-size: 14.5px;
    line-height: 1.45;
    color: var(--ink);
  }
  .pilot-composer-tray textarea:focus,
  .pilot-composer-tray textarea:focus-visible {
    outline: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .pilot-editorial-chat,
    .pilot-editorial-chat * {
      animation: none !important;
      transition: none !important;
    }
  }
`;

function Thread({ conversation }: { conversation: Conversation }) {
  const { request, revision, refresh, session, clearMatch } = usePilot();
  const navigate = useNavigate();
  const id = encodeURIComponent(conversation.id);
  const load = useCallback(
    (signal: AbortSignal) =>
      request(`/chat/${id}/messages?limit=40`, messagesResponse, { signal }),
    [id, request],
  );
  const history = useResource(load, revision);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [blocking, setBlocking] = useState(false);
  const [unmatching, setUnmatching] = useState(false);
  const [mutationSnapshot, setMutationSnapshot] = useState<Conversation | null>(
    null,
  );
  const [older, setOlder] = useState<{
    items: Message[];
    cursor: string | null;
  }>();
  const [outgoing, setOutgoing] = useState<Message[]>([]);
  const [readAttempt, setReadAttempt] = useState(0);
  const data = history.data;
  const lastUnreadMessage = data?.messages.find(
    (message) => message.senderId !== session?.user.id,
  )?.id;
  const unread = conversation.unreadCount;
  const awaitingRefresh = mutationSnapshot === conversation;
  const active = conversation.status === "HOAT_DONG" && !awaitingRefresh;
  const actionBusy = busy || awaitingRefresh;
  const participant = conversation.participant;

  useEffect(() => {
    if (!unread || !lastUnreadMessage) return;
    const controller = new AbortController();
    void request(`/chat/${id}/read`, acknowledgement, {
      method: "PUT",
      signal: controller.signal,
    }).then(
      () => {
        if (!controller.signal.aborted) {
          setReadError("");
          refresh();
        }
      },
      (err: unknown) => {
        if (!controller.signal.aborted) setReadError(errorText(err));
      },
    );
    return () => controller.abort();
  }, [id, lastUnreadMessage, readAttempt, refresh, request, unread]);

  const cursor = older ? older.cursor : data?.nextCursor;
  const messages = Array.from(
    new Map(
      [...outgoing, ...(older?.items ?? []), ...(data?.messages ?? [])].map(
        (item) => [item.id, item],
      ),
    ).values(),
  ).sort(
    (left, right) =>
      left.sentAt.localeCompare(right.sentAt) ||
      left.id.localeCompare(right.id),
  );

  async function loadOlder() {
    if (!cursor) return;
    setError("");
    setBusy(true);
    try {
      const page = await request(
        `/chat/${id}/messages?limit=40&cursor=${encodeURIComponent(cursor)}`,
        messagesResponse,
      );
      setOlder({
        items: [...(older?.items ?? []), ...page.messages],
        cursor: page.nextCursor,
      });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.trim() || !active) return;
    setBusy(true);
    setError("");
    try {
      const message = await request(`/chat/${id}/messages`, messageResponse, {
        method: "POST",
        body: { body: draft },
      });
      setOutgoing((items) => [...items, message]);
      setDraft("");
      refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function interact(action: "block" | "unblock" | "unmatch" | "like") {
    if (actionBusy) return;
    setBusy(true);
    setError("");
    try {
      await request(
        `/interactions/${encodeURIComponent(participant.id)}/${action === "unblock" ? "block" : action}`,
        acknowledgement,
        { method: action === "unblock" ? "DELETE" : "POST" },
      );
      setMutationSnapshot(conversation);
      setBlocking(false);
      setUnmatching(false);
      if (action === "block" || action === "unmatch") clearMatch();
      setNotice(
        {
          block: "Đã chặn người dùng.",
          unblock: "Đã bỏ chặn. Hai bạn cần thích lại nhau để nhắn tin tiếp.",
          unmatch: "Đã hủy kết nối. Lịch sử trò chuyện vẫn được lưu lại.",
          like: "Đã gửi lời mời kết nối lại. Hội thoại mở khi cả hai cùng đồng ý.",
        }[action],
      );
      refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function reportContext(type: "MESSAGE" | "CONVERSATION", contextId: string) {
    setReport({
      studentId: participant.id,
      name: participant.fullName,
      context: { type, id: contextId },
    });
  }

  const outgoingIds = new Set(outgoing.map((item) => item.id));

  return (
    <section
      className="chat-thread pilot-thread-enter"
      aria-label={`Trò chuyện với ${participant.fullName}`}
      style={{ background: "#fffdf9" }}
    >
      <header
        className="thread-header pilot-thread-header"
        style={{
          flexWrap: "wrap",
          gap: "10px 14px",
          padding: "14px 20px",
          background: "#fffdf9",
          borderBottom: "1px solid #e5dfd4",
        }}
      >
        <Link
          className="chat-back"
          to="/chat"
          aria-label="Quay lại danh sách trò chuyện"
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </Link>
        <span
          aria-hidden="true"
          style={{
            width: "38px",
            height: "38px",
            borderRadius: "50%",
            background: "#f2ece2",
            border: "1px solid #dfd8cc",
            color: "var(--ink)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: "var(--font-display)",
            fontSize: "17px",
            fontWeight: 600,
            flexShrink: 0,
          }}
        >
          {monogram(participant.fullName)}
        </span>
        <h2
          style={{
            margin: 0,
            fontFamily: "var(--font-display)",
            fontSize: "21px",
            fontWeight: 600,
            letterSpacing: "-0.01em",
            lineHeight: 1.15,
            flex: "1 1 120px",
            minWidth: 0,
            color: "var(--ink)",
          }}
        >
          {participant.fullName}
        </h2>
        <div
          className="pilot-inline-actions"
          style={{ gap: "4px", marginLeft: "auto" }}
        >
          <Button
            variant="ghost"
            disabled={actionBusy}
            onClick={() => {
              setBusy(true);
              setError("");
              void request(`/chat/${id}`, acknowledgement, { method: "DELETE" })
                .then(
                  () => {
                    refresh();
                    navigate("/chat");
                  },
                  (err) => setError(errorText(err)),
                )
                .finally(() => setBusy(false));
            }}
          >
            Ẩn hội thoại
          </Button>
          <Button
            variant="ghost"
            onClick={() => reportContext("CONVERSATION", conversation.id)}
          >
            Báo cáo hội thoại
          </Button>
          {active && (
            <Button
              variant="ghost"
              disabled={actionBusy}
              onClick={() => {
                setError("");
                setUnmatching(true);
              }}
            >
              Hủy kết nối
            </Button>
          )}
          {!active && conversation.canReconnect && (
            <Button
              variant="secondary"
              disabled={actionBusy || conversation.hasLiked}
              onClick={() => {
                void interact("like");
              }}
            >
              {conversation.hasLiked ? "Đang chờ kết nối lại" : "Kết nối lại"}
            </Button>
          )}
          {conversation.isBlockedByMe ? (
            <Button
              variant="ghost"
              disabled={actionBusy}
              onClick={() => {
                void interact("unblock");
              }}
            >
              Bỏ chặn
            </Button>
          ) : (
            <Button
              variant="ghost"
              disabled={actionBusy}
              onClick={() => {
                setError("");
                setBlocking(true);
              }}
            >
              Chặn
            </Button>
          )}
        </div>
      </header>
      {notice && (
        <p
          role="status"
          style={{
            margin: 0,
            padding: "8px 18px",
            fontSize: "13px",
            color: "var(--ink-soft)",
            borderBottom: "1px solid var(--line)",
            background: "var(--surface)",
          }}
        >
          {notice}
        </p>
      )}
      <div
        style={{
          padding: history.loading || history.error || readError ? "0 18px" : 0,
        }}
      >
        <LoadFeedback {...history} loading={history.loading && !data} />
        {readError && (
          <LoadFeedback
            error={readError}
            loading={false}
            retry={() => setReadAttempt((value) => value + 1)}
          />
        )}
      </div>
      <div
        className="messages pilot-messages"
        role="log"
        aria-label="Tin nhắn"
        aria-live="polite"
        style={{ background: "#fffdf9", padding: "22px 24px" }}
      >
        {cursor && (
          <div style={{ textAlign: "center", marginBottom: "16px" }}>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                void loadOlder();
              }}
            >
              Xem tin nhắn cũ hơn
            </Button>
          </div>
        )}
        {data && !messages.length && (
          <div
            style={{
              margin: "36px auto",
              maxWidth: "280px",
              textAlign: "center",
            }}
          >
            <p
              style={{
                margin: "0 0 6px",
                fontFamily: "var(--font-display)",
                fontSize: "20px",
                fontStyle: "italic",
                color: "var(--ink)",
              }}
            >
              Bắt đầu từ một lời chào.
            </p>
            <p
              style={{
                margin: 0,
                fontSize: "13px",
                color: "var(--ink-soft)",
                lineHeight: 1.5,
              }}
            >
              Chưa có tin nhắn nào. Hãy gửi lời chào đầu tiên.
            </p>
          </div>
        )}
        {messages.map((item, index) => {
          const mine = item.senderId === session?.user.id;
          const previous = messages[index - 1];
          const isFresh = outgoingIds.has(item.id);
          const isRead =
            mine &&
            Boolean(
              conversation.otherLastReadAt &&
              item.sentAt <= conversation.otherLastReadAt,
            );
          return (
            <div key={item.id}>
              {(!previous ||
                dateLabel(previous.sentAt) !== dateLabel(item.sentAt)) && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    fontSize: "11.5px",
                    color: "var(--ink-soft)",
                    margin: "14px 0 18px",
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{ flex: 1, height: "1px", background: "#ebe5da" }}
                  />
                  <span>{dateLabel(item.sentAt)}</span>
                  <span
                    aria-hidden="true"
                    style={{ flex: 1, height: "1px", background: "#ebe5da" }}
                  />
                </div>
              )}
              <div
                className={`message-row ${mine ? "mine" : ""} ${isFresh ? "pilot-msg-fresh" : ""}`}
                style={{ marginBottom: "14px" }}
              >
                <div className="message-content">
                  <div
                    className="message-bubble"
                    style={{
                      fontSize: "14.5px",
                      lineHeight: 1.52,
                      padding: "10px 15px",
                      fontStyle: item.body === null ? "italic" : "normal",
                      background: mine ? "var(--green)" : "#f2ece2",
                      color: mine ? "#fffdf9" : "var(--ink)",
                      border: mine
                        ? "1px solid transparent"
                        : "1px solid #e5ded2",
                      borderRadius: mine
                        ? "14px 14px 4px 14px"
                        : "14px 14px 14px 4px",
                      boxShadow: mine
                        ? "0 2px 6px rgba(32, 39, 28, 0.1)"
                        : "none",
                    }}
                  >
                    {item.body ?? "Tin nhắn đã xóa"}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: mine ? "flex-end" : "flex-start",
                      gap: "8px",
                      marginTop: "4px",
                      fontSize: "11px",
                      color: "var(--ink-soft)",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    <time
                      dateTime={item.sentAt}
                      style={{ margin: 0, fontSize: "11px" }}
                    >
                      {timeLabel(item.sentAt)}
                    </time>
                    {isRead && (
                      <small style={{ fontSize: "11px" }}>Đã đọc</small>
                    )}
                    {!mine && item.body !== null && (
                      <Button
                        variant="ghost"
                        onClick={() => reportContext("MESSAGE", item.id)}
                        style={{
                          padding: "2px 6px",
                          minHeight: "24px",
                          fontSize: "11px",
                          color: "var(--ink-soft)",
                        }}
                      >
                        Báo cáo tin nhắn
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {error && !blocking && !unmatching && (
        <p
          className="error"
          role="alert"
          style={{ margin: 0, padding: "8px 18px" }}
        >
          {error}
        </p>
      )}
      {active ? (
        <form className="message-composer pilot-composer-bar" onSubmit={send}>
          <div className="pilot-composer-tray">
            <label className="sr-only" htmlFor="pilot-message">
              Tin nhắn mới
            </label>
            <textarea
              id="pilot-message"
              rows={1}
              maxLength={5000}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Viết tin nhắn…"
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  if (draft.trim() && !busy)
                    event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <Button
              type="submit"
              disabled={busy || !draft.trim()}
              style={{ borderRadius: "9px" }}
            >
              {busy ? "Đang gửi…" : "Gửi"}
            </Button>
          </div>
        </form>
      ) : (
        <p
          style={{
            margin: 0,
            padding: "12px 20px",
            fontSize: "13px",
            color: "var(--ink-soft)",
            borderTop: "1px solid #e5dfd4",
            background: "#faf6ef",
          }}
        >
          Hội thoại đã đóng. Lịch sử vẫn được giữ lại; hai bạn cần thích lại
          nhau để nhắn tin tiếp.
        </p>
      )}
      {report && (
        <ReportDialog
          target={report}
          onClose={() => setReport(null)}
          onSent={() => {
            setReport(null);
            setNotice("Đã gửi báo cáo.");
          }}
        />
      )}
      {blocking && (
        <Modal
          title={`Chặn ${participant.fullName}?`}
          onClose={() => {
            if (!busy) setBlocking(false);
          }}
        >
          <p>
            Người này sẽ không thể nhắn tin hoặc thấy hồ sơ của bạn trong Khám
            phá.
          </p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setBlocking(false)}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                void interact("block");
              }}
            >
              Chặn
            </Button>
          </div>
        </Modal>
      )}
      {unmatching && (
        <Modal
          title="Hủy kết nối?"
          onClose={() => {
            if (!busy) setUnmatching(false);
          }}
        >
          <p>
            Hai bạn sẽ ngừng nhắn tin cho nhau. Lịch sử trò chuyện vẫn được lưu
            lại.
          </p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setUnmatching(false)}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              disabled={actionBusy}
              onClick={() => {
                void interact("unmatch");
              }}
            >
              Xác nhận hủy kết nối
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}

const detailSchema = payload(
  conversationSchema.omit({ participant: true }).extend({
    participants: z.array(z.object({ id: z.string(), fullName: z.string() })),
  }),
);
function SelectedThread({ id }: { id: string }) {
  const { request, revision, session } = usePilot();
  const load = useCallback(
    async (signal: AbortSignal) => {
      const detail = await request(
        `/chat/${encodeURIComponent(id)}`,
        detailSchema,
        { signal },
      );
      const participant = detail.participants.find(
        (item) => item.id !== session?.user.id,
      );
      if (!participant) throw new Error("Missing participant");
      return { ...detail, participant };
    },
    [request, id, session?.user.id],
  );
  const resource = useResource(load, revision);
  return (
    <>
      <LoadFeedback
        {...resource}
        loading={resource.loading && !resource.data}
      />
      {resource.data && <Thread key={id} conversation={resource.data} />}
    </>
  );
}

export function Chat({ conversations }: { conversations: Conversation[] }) {
  const { conversationId } = useParams();
  const { request, revision, refresh } = usePilot();
  const [hidden, setHidden] = useState(false);
  const [cursor, setCursor] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    (signal: AbortSignal) =>
      request(
        `/chat${hidden ? "/hidden" : ""}?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        conversationsResponse,
        { signal },
      ),
    [request, hidden, cursor],
  );
  const resource = useResource(load, revision);
  const items =
    resource.data?.conversations ?? (!hidden && !cursor ? conversations : []);

  async function restore(id: string) {
    setBusy(true);
    setError("");
    try {
      await request(
        `/chat/${encodeURIComponent(id)}/restore`,
        acknowledgement,
        { method: "POST" },
      );
      refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <style>{pilotChatStyles}</style>
      <div className="page-heading chat-heading">
        <h1>Trò chuyện</h1>
        <Button
          variant="ghost"
          onClick={() => {
            setHidden(!hidden);
            setCursor("");
          }}
        >
          {hidden ? "Hội thoại đang hiển thị" : "Hội thoại đã ẩn"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <LoadFeedback
        {...resource}
        loading={resource.loading && !resource.data}
      />
      <div
        className={`chat-layout pilot-editorial-chat ${conversationId ? "has-selection" : ""}`}
      >
        <section className="conversation-list" aria-label="Danh sách hội thoại">
          <div className="conversation-list-top">
            <h2
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: "20px",
                fontWeight: 600,
                letterSpacing: "-0.01em",
                color: "var(--ink)",
              }}
            >
              {hidden ? "Đã ẩn" : "Tin nhắn"}
            </h2>
          </div>
          {!items.length && !resource.loading && (
            <EmptyState
              title={
                hidden
                  ? "Không có hội thoại đã ẩn"
                  : "Bạn chưa có cuộc trò chuyện"
              }
              description={
                hidden
                  ? "Các cuộc trò chuyện bạn ẩn sẽ lưu tại đây."
                  : "Khi hai bạn cùng thích nhau, cuộc trò chuyện sẽ mở tại đây."
              }
            />
          )}
          {items.map((item) => {
            const isSelected = item.id === conversationId;
            const hasUnread = item.unreadCount > 0;
            return (
              <div key={item.id} style={{ borderBottom: "1px solid #e7e1d6" }}>
                <Link
                  className={`conversation-item ${isSelected ? "selected" : ""}`}
                  aria-current={isSelected ? "page" : undefined}
                  to={`/chat/${item.id}`}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: "40px",
                      height: "40px",
                      borderRadius: "50%",
                      background: isSelected ? "#f2ece2" : "#fffdf9",
                      border: "1px solid #ddd6ca",
                      color: "var(--ink)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontFamily: "var(--font-display)",
                      fontSize: "17px",
                      fontWeight: 600,
                      flexShrink: 0,
                    }}
                  >
                    {monogram(item.participant.fullName)}
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="conversation-title">
                      <strong
                        style={{
                          fontSize: "14px",
                          fontWeight: hasUnread ? 600 : 500,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {item.participant.fullName}
                      </strong>
                      {item.latestMessage && (
                        <time
                          dateTime={item.latestMessage.sentAt}
                          style={{
                            fontSize: "12px",
                            flexShrink: 0,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {timeLabel(item.latestMessage.sentAt)}
                        </time>
                      )}
                    </div>
                    <div
                      className="conversation-preview"
                      style={{
                        justifyContent: "space-between",
                        marginTop: "3px",
                      }}
                    >
                      <p
                        style={{
                          margin: 0,
                          fontSize: "13px",
                          color: hasUnread ? "var(--ink)" : "var(--ink-soft)",
                          fontWeight: hasUnread ? 500 : 400,
                        }}
                      >
                        {item.status === "HOAT_DONG"
                          ? (item.latestMessage?.body ??
                            "Gửi lời chào đầu tiên")
                          : "Đã đóng kết nối"}
                      </p>
                      {hasUnread && (
                        <span className="badge">{item.unreadCount}</span>
                      )}
                    </div>
                  </div>
                </Link>
                {hidden && (
                  <div style={{ padding: "0 16px 12px 66px" }}>
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void restore(item.id)}
                    >
                      Hiện lại hội thoại
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
          {(cursor || resource.data?.nextCursor) && (
            <div
              className="pilot-inline-actions"
              style={{ padding: "12px 16px" }}
            >
              {cursor && (
                <Button variant="ghost" onClick={() => setCursor("")}>
                  Về đầu danh sách
                </Button>
              )}
              {resource.data?.nextCursor && (
                <Button
                  variant="secondary"
                  onClick={() => setCursor(resource.data?.nextCursor ?? "")}
                >
                  Trang hội thoại tiếp theo
                </Button>
              )}
            </div>
          )}
        </section>
        {conversationId ? (
          <SelectedThread key={conversationId} id={conversationId} />
        ) : (
          <div className="chat-placeholder">
            <EmptyState
              title="Chọn một cuộc trò chuyện"
              description="Chọn một người ở danh sách bên trái để bắt đầu nhắn tin."
            />
          </div>
        )}
      </div>
    </>
  );
}

export function useConversations() {
  const { request, revision } = usePilot();
  const load = useCallback(
    (signal: AbortSignal) =>
      request("/chat?limit=50", conversationsResponse, { signal }),
    [request],
  );
  return useResource(load, revision);
}
