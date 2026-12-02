import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Heart,
  Lock,
  MoreHorizontal,
  Send,
  ShieldCheck,
} from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import { candidateById } from "../../mocks/data";
import {
  dateLabel,
  deleteConversation,
  sendMessage,
  submitViolationReport,
  timeLabel,
  unmatchConversation,
} from "../../services/chat";
import { interact } from "../../services/discovery";
import type { Conversation } from "../../services/models";
import { Button, MessageBubble, Modal } from "../../components/ui";
import SafetyReportModal from "./SafetyReportModal";

type SafetyDialog = "unmatch" | "delete" | "block" | "report" | null;

export default function ChatThread({
  conversation,
}: {
  conversation: Conversation;
}) {
  const { state, update, notify } = useDemo();
  const navigate = useNavigate();
  const person = candidateById(conversation.participantId);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<SafetyDialog>(null);
  const [blockWithReport, setBlockWithReport] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const menuWrapRef = useRef<HTMLDivElement>(null);

  const isBlocked =
    conversation.disabledReason === "blocked" ||
    state.interactions[conversation.participantId] === "CHAN";

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "instant", block: "nearest" });
  }, [conversation.messages.length]);

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        menuWrapRef.current &&
        !menuWrapRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [menuOpen]);

  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const next = sendMessage(state, conversation.id, draft);
      update(() => next);
      setDraft("");
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Chưa gửi được tin nhắn.",
      );
    }
  }

  if (!person) return null;

  return (
    <section
      className="chat-thread"
      aria-label={`Hội thoại với ${person.fullName}`}
    >
      <header className="thread-header">
        <Link
          className="chat-back"
          to="/chat"
          aria-label="Quay lại danh sách trò chuyện"
        >
          <ArrowLeft size={21} aria-hidden="true" />
        </Link>
        <img src={person.avatar} alt="" />
        <div className="thread-header-info">
          <h2>
            {person.fullName}{" "}
            {person.verified && (
              <BadgeCheck size={16} aria-label="Sinh viên đã xác thực" />
            )}
          </h2>
          <p>{person.faculty} · Sinh viên</p>
        </div>
        <div className="thread-menu-wrap" ref={menuWrapRef}>
          <button
            type="button"
            className="thread-menu-trigger"
            aria-label="Tùy chọn cuộc trò chuyện"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <MoreHorizontal size={20} aria-hidden="true" />
          </button>
          {menuOpen && (
            <div
              className="thread-menu"
              role="menu"
              aria-label="Tùy chọn cuộc trò chuyện"
            >
              <button
                type="button"
                role="menuitem"
                className="thread-menu-item"
                disabled={!conversation.active}
                onClick={() => {
                  setMenuOpen(false);
                  setDialog("unmatch");
                }}
              >
                Hủy ghép đôi
              </button>
              <button
                type="button"
                role="menuitem"
                className="thread-menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  setDialog("delete");
                }}
              >
                Xóa cuộc trò chuyện
              </button>
              <button
                type="button"
                role="menuitem"
                className="thread-menu-item"
                disabled={isBlocked}
                onClick={() => {
                  setMenuOpen(false);
                  setBlockWithReport(false);
                  setDialog("block");
                }}
              >
                Chặn người dùng
              </button>
              <button
                type="button"
                role="menuitem"
                className="thread-menu-item thread-menu-item-strong"
                onClick={() => {
                  setMenuOpen(false);
                  setDialog("report");
                }}
              >
                Báo cáo vi phạm
              </button>
            </div>
          )}
        </div>
      </header>
      <div
        className="messages"
        role="log"
        aria-label="Tin nhắn"
        aria-live="polite"
      >
        <div className="conversation-intro">
          <span>
            <Heart size={20} aria-hidden="true" />
          </span>
          <strong>Một lời chào, một khởi đầu.</strong>
          <p>
            Bạn và {person.fullName.split(" ").at(-1)} đã thích nhau. Cùng làm
            quen nhé!
          </p>
        </div>
        {conversation.messages.map((message, index) => {
          const mine = message.senderId === state.profile.id;
          const previous = conversation.messages[index - 1];
          return (
            <div key={message.id}>
              {(!previous ||
                dateLabel(previous.sentAt) !== dateLabel(message.sentAt)) && (
                <div className="message-day">{dateLabel(message.sentAt)}</div>
              )}
              <div className={`message-row ${mine ? "mine" : ""}`}>
                {!mine && (
                  <img className="message-avatar" src={person.avatar} alt="" />
                )}
                <div className="message-content">
                  <MessageBubble
                    sender={mine ? "me" : "other"}
                    body={message.body}
                    timestamp={timeLabel(message.sentAt)}
                    dateTime={message.sentAt}
                    delivery={mine ? "sent" : undefined}
                  />
                </div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <div className="chat-safety">
        <ShieldCheck size={13} aria-hidden="true" /> Tôn trọng và tử tế, ngay từ
        lời chào đầu tiên.
      </div>
      {conversation.active ? (
        <form className="message-composer" onSubmit={submit}>
          <label className="sr-only" htmlFor="message-input">
            Tin nhắn của bạn
          </label>
          <textarea
            id="message-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={1}
            maxLength={2000}
            placeholder="Viết một lời chào…"
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                if (draft.trim()) event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <Button
            type="submit"
            aria-label="Gửi tin nhắn"
            disabled={!draft.trim()}
          >
            <Send size={19} aria-hidden="true" />
          </Button>
        </form>
      ) : (
        <div className="disabled-chat-bar" role="status">
          <span className="disabled-chat-icon" aria-hidden="true">
            <Lock size={20} />
          </span>
          <p className="disabled-chat-text">
            {isBlocked
              ? "Bạn không thể nhắn tin vì người dùng này đã bị chặn"
              : "Cuộc trò chuyện đã kết thúc do kết nối đã bị hủy hoặc đối phương không còn khả dụng"}
          </p>
          <Button type="button" disabled aria-label="Gửi tin nhắn">
            Gửi
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="error composer-error">
          {error}
        </p>
      )}

      {dialog === "unmatch" && (
        <Modal
          size="sm"
          title={`Hủy ghép đôi với ${person.fullName}?`}
          icon={<AlertTriangle size={20} />}
          className="safety-confirm-modal"
          onClose={() => setDialog(null)}
        >
          <p>
            Lịch sử trò chuyện sẽ biến mất vĩnh viễn và không thể khôi phục. Bạn
            không thể hoàn tác thao tác này.
          </p>
          <div className="modal-actions">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDialog(null)}
            >
              Giữ kết nối
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                update((s) => unmatchConversation(s, conversation.id));
                setDialog(null);
                notify(`Đã hủy ghép đôi với ${person.fullName}.`);
              }}
            >
              Hủy ghép đôi
            </Button>
          </div>
        </Modal>
      )}

      {dialog === "delete" && (
        <Modal
          size="sm"
          title="Xóa cuộc trò chuyện này?"
          icon={<AlertTriangle size={20} />}
          className="safety-confirm-modal"
          onClose={() => setDialog(null)}
        >
          <p>
            Cuộc trò chuyện sẽ bị xóa khỏi danh sách tin nhắn của bạn. Thao tác
            này không thể hoàn tác.
          </p>
          <div className="modal-actions">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDialog(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                update((s) => deleteConversation(s, conversation.id));
                setDialog(null);
                notify("Đã xóa cuộc trò chuyện.");
                navigate("/chat");
              }}
            >
              Xóa cuộc trò chuyện
            </Button>
          </div>
        </Modal>
      )}

      {dialog === "block" && (
        <Modal
          size="sm"
          title="Chặn người dùng này?"
          icon={<AlertTriangle size={20} />}
          className="safety-confirm-modal"
          onClose={() => setDialog(null)}
        >
          <p>
            Người này sẽ không còn xuất hiện trong khám phá và không được thông
            báo về việc bị chặn.
          </p>
          <div className="safety-confirm-checkbox">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={blockWithReport}
                onChange={(e) => setBlockWithReport(e.target.checked)}
              />
              <span>Đồng thời báo cáo vi phạm</span>
            </label>
          </div>
          <div className="modal-actions">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDialog(null)}
            >
              Không chặn
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                update((s) => interact(s, person.id, "CHAN").state);
                if (blockWithReport) {
                  setDialog("report");
                } else {
                  setDialog(null);
                  notify(`Đã chặn ${person.fullName}.`);
                }
              }}
            >
              Chặn người dùng
            </Button>
          </div>
        </Modal>
      )}

      {dialog === "report" && (
        <SafetyReportModal
          targetName={person.fullName}
          onClose={() => setDialog(null)}
          onSubmit={({ context, reason, details, evidenceName, alsoBlocked }) => {
            update((s) =>
              submitViolationReport(s, {
                targetId: person.id,
                conversationId: conversation.id,
                context,
                reason,
                details,
                evidenceName,
                alsoBlocked,
              }),
            );
            setDialog(null);
            notify(
              "Đã gửi báo cáo vi phạm. Cảm ơn bạn đã góp phần giữ cộng đồng an toàn.",
            );
          }}
        />
      )}
    </section>
  );
}
