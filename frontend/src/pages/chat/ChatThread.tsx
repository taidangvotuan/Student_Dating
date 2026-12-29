import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, BadgeCheck, Send } from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import { candidateById } from "../../mocks/data";
import {
  recallMessage,
  sendMessage,
  setConversationHidden,
} from "../../services/chat";
import { dateLabel, timeLabel } from "../../services/dates";
import { interact, unblock, unmatch } from "../../services/discovery";
import type { Conversation } from "../../services/models";
import { Button, Modal } from "../../components/ui";
import { translateFaculty, useI18n } from "../../i18n";

export default function ChatThread({
  conversation,
}: {
  conversation: Conversation;
}) {
  const { state, update } = useDemo();
  const navigate = useNavigate();
  const person = candidateById(conversation.participantId);
  const { locale, t } = useI18n();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<"unmatch" | "block" | null>(
    null,
  );
  const [notice, setNotice] = useState("");
  const [recallId, setRecallId] = useState<string | null>(null);
  const [initialMessageIds] = useState(
    () => new Set(conversation.messages.map((item) => item.id)),
  );
  const blocked = state.interactions[conversation.participantId] === "CHAN";
  const pending = state.interactions[conversation.participantId] === "THICH";
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "instant", block: "nearest" });
  }, [conversation.messages.length]);

  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const next = sendMessage(state, conversation.id, draft);
      update(() => next);
      setDraft("");
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : t("chat.demoSendFallbackError"),
      );
    }
  }

  if (!person) return null;

  return (
    <section
      className="chat-thread editorial-thread-enter"
      aria-label={t("chat.demoThreadAria", { name: person.fullName })}
      style={{ background: "#fffdf9" }}
    >
      <header
        className="thread-header"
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
          aria-label={t("chat.demoBackAria")}
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </Link>
        <img
          src={person.avatar}
          alt=""
          style={{
            width: "42px",
            height: "42px",
            borderRadius: "50%",
            objectFit: "cover",
            border: "1px solid rgba(21, 22, 21, 0.1)",
          }}
        />
        <div style={{ minWidth: 0, flex: "1 1 130px" }}>
          <h2
            style={{
              margin: 0,
              fontFamily: "var(--font-display)",
              fontSize: "21px",
              fontWeight: 600,
              letterSpacing: "-0.01em",
              lineHeight: 1.15,
              color: "var(--ink)",
            }}
          >
            <span
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {person.fullName}
            </span>
            {person.verified && (
              <BadgeCheck
                size={15}
                aria-hidden="true"
                style={{ flexShrink: 0, color: "var(--brand-green)" }}
              />
            )}
          </h2>
          <p
            style={{
              margin: "2px 0 0",
              fontSize: "12.5px",
              color: "var(--ink-soft)",
            }}
          >
            {translateFaculty(person.faculty, locale)}
            {person.cohort ? ` · K${person.cohort}` : ""}
          </p>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            marginLeft: "auto",
            flexWrap: "wrap",
          }}
        >
          <Button
            variant="ghost"
            onClick={() => {
              update((current) =>
                setConversationHidden(
                  current,
                  conversation.id,
                  !conversation.hidden,
                ),
              );
              if (!conversation.hidden) navigate("/chat");
            }}
          >
            {conversation.hidden
              ? t("chat.restoreConversation")
              : t("chat.hideConversation")}
          </Button>
          {conversation.active && (
            <Button variant="ghost" onClick={() => setConfirmation("unmatch")}>
              {t("chat.unmatchAction")}
            </Button>
          )}
          {!conversation.active && !blocked && (
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => {
                update(
                  (current) =>
                    interact(current, conversation.participantId, "THICH")
                      .state,
                );
                setNotice(t("chat.demoReconnectNotice"));
              }}
            >
              {pending
                ? t("chat.reconnectPending")
                : t("chat.demoReconnectAction")}
            </Button>
          )}
          {blocked ? (
            <Button
              variant="ghost"
              onClick={() => {
                update((current) =>
                  unblock(current, conversation.participantId),
                );
                setNotice(t("chat.demoUnblockNotice"));
              }}
            >
              {t("chat.demoUnblockAction")}
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => setConfirmation("block")}>
              {t("chat.demoBlockAction")}
            </Button>
          )}
        </div>
      </header>
      {notice && (
        <p
          role="status"
          style={{
            margin: 0,
            padding: "9px 20px",
            fontSize: "13px",
            color: "var(--ink-soft)",
            borderBottom: "1px solid #e5dfd4",
            background: "#f8f4ec",
          }}
        >
          {notice}
        </p>
      )}
      {!conversation.active && (
        <p
          style={{
            margin: 0,
            padding: "9px 20px",
            fontSize: "13px",
            color: "var(--ink-soft)",
            borderBottom: "1px solid #e5dfd4",
            background: "#f8f4ec",
          }}
        >
          {t("chat.demoClosedBanner")}
        </p>
      )}
      <div
        className="messages"
        role="log"
        tabIndex={0}
        aria-label={t("chat.messagesAria")}
        aria-live="polite"
        style={{ background: "#fffdf9", padding: "22px 24px" }}
      >
        {!conversation.messages.length && (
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
              {t("chat.startGreeting")}
            </p>
            <p
              style={{
                margin: 0,
                fontSize: "13px",
                color: "var(--ink-soft)",
                lineHeight: 1.5,
              }}
            >
              {t("chat.demoFirstHello", {
                name: person.fullName.split(" ").at(-1) ?? person.fullName,
              })}
            </p>
          </div>
        )}
        {conversation.messages.map((message, index) => {
          const mine = message.senderId === state.profile.id;
          const previous = conversation.messages[index - 1];
          const isFresh = !initialMessageIds.has(message.id);
          return (
            <div key={message.id}>
              {(!previous ||
                dateLabel(previous.sentAt) !== dateLabel(message.sentAt)) && (
                <div
                  className="message-day"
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
                  <span>{dateLabel(message.sentAt)}</span>
                  <span
                    aria-hidden="true"
                    style={{ flex: 1, height: "1px", background: "#ebe5da" }}
                  />
                </div>
              )}
              <div
                className={`message-row ${mine ? "mine" : ""} ${isFresh ? "editorial-msg-fresh" : ""}`}
                style={{ marginBottom: "14px" }}
              >
                {!mine && (
                  <img
                    className="message-avatar"
                    src={person.avatar}
                    alt=""
                    style={{
                      width: "28px",
                      height: "28px",
                      objectFit: "cover",
                    }}
                  />
                )}
                <div className="message-content">
                  <div
                    className="message-bubble"
                    style={{
                      fontSize: "14.5px",
                      lineHeight: 1.52,
                      padding: "10px 15px",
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
                    {message.body ?? t("chat.recalledBubble")}
                  </div>
                  <time
                    dateTime={message.sentAt}
                    style={{
                      fontSize: "11px",
                      fontVariantNumeric: "tabular-nums",
                      color: "var(--ink-soft)",
                    }}
                  >
                    {timeLabel(message.sentAt)}
                  </time>
                  {mine &&
                    message.body !== null &&
                    conversation.active &&
                    !blocked && (
                      <Button
                        variant="ghost"
                        onClick={() => setRecallId(message.id)}
                      >
                        {t("chat.recallMessage")}
                      </Button>
                    )}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form
        className="message-composer editorial-composer-bar"
        onSubmit={submit}
      >
        <div className="editorial-composer-tray">
          <label className="sr-only" htmlFor="message-input">
            {t("chat.messageLabel")}
          </label>
          <textarea
            id="message-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={1}
            disabled={!conversation.active}
            placeholder={
              conversation.active
                ? t("chat.messagePlaceholder")
                : t("chat.inactive")
            }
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
            aria-label={t("chat.sendMessage")}
            disabled={!draft.trim() || !conversation.active}
            style={{ borderRadius: "9px", padding: "8px 12px" }}
          >
            <Send size={16} aria-hidden="true" />
          </Button>
        </div>
      </form>
      {error && (
        <p role="alert" className="error composer-error">
          {error}
        </p>
      )}
      {recallId && (
        <Modal
          title={t("chat.recallModalTitle")}
          onClose={() => setRecallId(null)}
        >
          <p>{t("chat.messageDeleted")}</p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setRecallId(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                update((current) =>
                  recallMessage(current, conversation.id, recallId),
                );
                setRecallId(null);
              }}
            >
              {t("chat.recallAction")}
            </Button>
          </div>
        </Modal>
      )}
      {confirmation && (
        <Modal
          title={
            confirmation === "unmatch"
              ? t("chat.unmatchModalTitle")
              : t("chat.blockTitle", { name: person.fullName })
          }
          onClose={() => setConfirmation(null)}
        >
          <p>
            {confirmation === "unmatch"
              ? t("chat.unmatchDesc")
              : t("chat.blockDesc")}
          </p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setConfirmation(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                update((current) =>
                  confirmation === "unmatch"
                    ? unmatch(current, conversation.id)
                    : interact(current, conversation.participantId, "CHAN")
                        .state,
                );
                setNotice(
                  confirmation === "unmatch"
                    ? t("chat.unmatched")
                    : t("chat.blocked", { name: person.fullName }),
                );
                setConfirmation(null);
              }}
            >
              {confirmation === "unmatch"
                ? t("chat.unmatchConfirmExact")
                : t("chat.blockConfirm")}
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
