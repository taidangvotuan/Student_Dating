import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Search } from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import { candidateById } from "../../mocks/data";
import { markConversationRead } from "../../services/chat";
import { dateLabel, timeLabel } from "../../services/dates";
import { Button, EmptyState } from "../../components/ui";
import { useI18n } from "../../i18n";
import ChatThread from "./ChatThread";

const chatStyles = `
  .editorial-chat-shell.chat-layout {
    border: 1px solid #dfd8cd;
    border-radius: 14px;
    background: #fffdf9;
    box-shadow: 0 12px 34px rgba(28, 34, 26, 0.05);
  }
  .editorial-chat-shell .conversation-list {
    background: #f5f1ea;
    border-right: 1px solid #e2dcd1;
  }
  .editorial-chat-shell .conversation-list-top {
    padding: 18px 16px 14px;
    border-bottom: 1px solid #e4ded3;
    background: #f5f1ea;
  }
  .editorial-chat-shell .chat-search input {
    width: 100%;
    font-size: 14px;
    border-radius: 10px;
    background: #fffdf9;
    border: 1px solid #ddd6ca;
    color: var(--ink);
    transition: border-color 160ms ease, box-shadow 160ms ease;
  }
  .editorial-chat-shell .chat-search input:focus {
    outline: none;
    border-color: var(--brand-green);
    box-shadow: 0 0 0 3px rgba(23, 107, 91, 0.12);
  }
  .editorial-chat-shell .conversation-item {
    padding: 14px 16px;
    gap: 12px;
    align-items: center;
    border-left: 3px solid transparent;
    border-bottom: 1px solid #e7e1d6;
    background: transparent;
    transition: background-color 160ms ease, border-left-color 160ms ease;
  }
  .editorial-chat-shell .conversation-item:hover {
    background: #ece5da;
  }
  .editorial-chat-shell .conversation-item.selected {
    background: #fffdf9;
    border-left-color: var(--brand-green);
  }
  .editorial-chat-shell .chat-placeholder {
    background: #fffdf9;
  }
  @keyframes editorial-thread-fade {
    from {
      transform: translate3d(0, 4px, 0);
    }
    to {
      transform: translate3d(0, 0, 0);
    }
  }
  @keyframes editorial-msg-spring {
    from {
      transform: translate3d(0, 6px, 0) scale(0.985);
    }
    to {
      transform: translate3d(0, 0, 0) scale(1);
    }
  }
  .editorial-thread-enter {
    animation: editorial-thread-fade 210ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  .editorial-msg-fresh {
    animation: editorial-msg-spring 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
    transform-origin: bottom right;
  }
  .message-row:not(.mine).editorial-msg-fresh {
    transform-origin: bottom left;
  }
  .editorial-composer-bar {
    border-top: 1px solid #e5dfd4;
    padding: 12px 16px;
    background: #faf6ef;
  }
  .editorial-composer-tray {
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
  .editorial-composer-tray:focus-within {
    border-color: var(--brand-green);
    box-shadow: 0 0 0 3px rgba(23, 107, 91, 0.12);
  }
  .editorial-composer-tray textarea {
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
  .editorial-composer-tray textarea:focus,
  .editorial-composer-tray textarea:focus-visible {
    outline: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .editorial-chat-shell,
    .editorial-chat-shell * {
      animation: none !important;
      transition: none !important;
    }
  }
`;

export default function ChatPage() {
  const { locale, t } = useI18n();
  const { state, update } = useDemo();
  const { conversationId } = useParams();
  const [search, setSearch] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const selected = state.conversations.find(
    (item) => item.id === conversationId,
  );
  const unread = selected?.unreadCount ?? 0;
  const latestIncomingId = selected?.messages
    .filter(
      (message) =>
        message.senderId !== state.profile.id && message.body !== null,
    )
    .at(-1)?.id;
  const visibleConversations = state.conversations.filter(
    (item) => Boolean(item.hidden) === showHidden,
  );
  const totalUnread = visibleConversations.reduce(
    (sum, item) => sum + item.unreadCount,
    0,
  );

  useEffect(() => {
    if (conversationId && unread && latestIncomingId)
      update((s) => markConversationRead(s, conversationId, latestIncomingId));
  }, [conversationId, latestIncomingId, unread, update]);

  const list = visibleConversations
    .sort((a, b) =>
      (b.messages.at(-1)?.sentAt || "").localeCompare(
        a.messages.at(-1)?.sentAt || "",
      ),
    )
    .filter((item) =>
      candidateById(item.participantId)
        ?.fullName.toLocaleLowerCase(locale)
        .includes(search.toLocaleLowerCase(locale)),
    );

  return (
    <>
      <style>{chatStyles}</style>
      <div className="page-heading chat-heading">
        <div>
          <h1>{t("chat.title")}</h1>
        </div>
      </div>
      {!state.conversations.length ? (
        <div
          style={{
            border: "1px solid #dfd8cd",
            borderRadius: "14px",
            background: "#fffdf9",
            padding: "48px 20px",
          }}
        >
          <EmptyState
            title={t("chat.noConversationsTitle")}
            description={t("chat.demoEmptyDesc")}
          >
            <Link className="button button-primary" to="/discover">
              {t("likes.discoverNow")}
            </Link>
          </EmptyState>
        </div>
      ) : (
        <div
          className={`chat-layout editorial-chat-shell ${conversationId ? "has-selection" : ""}`}
        >
          <section
            className="conversation-list"
            aria-label={t("chat.listAria")}
          >
            <div className="conversation-list-top">
              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  justifyContent: "space-between",
                  marginBottom: visibleConversations.length > 1 ? "12px" : "0",
                }}
              >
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
                  {t("chat.messagesTabTitle")}
                </h2>
                {totalUnread > 0 && (
                  <span
                    style={{
                      fontSize: "12px",
                      color: "var(--ink-soft)",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {t("chat.demoUnreadCount", { count: totalUnread })}
                  </span>
                )}
              </div>
              {(showHidden ||
                state.conversations.some((item) => item.hidden)) && (
                <Button
                  variant="ghost"
                  onClick={() => setShowHidden((current) => !current)}
                >
                  {showHidden
                    ? t("chat.visibleChats")
                    : t("chat.hiddenChats")}
                </Button>
              )}
              {visibleConversations.length > 1 && (
                <div className="chat-search">
                  <Search size={15} aria-hidden="true" />
                  <label className="sr-only" htmlFor="chat-search">
                    {t("chat.demoSearchAria")}
                  </label>
                  <input
                    id="chat-search"
                    type="search"
                    placeholder={t("chat.searchPlaceholder")}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              )}
            </div>
            {list.length ? (
              list.map((item) => {
                const person = candidateById(item.participantId);
                const last = item.messages.at(-1);
                const isSelected = selected?.id === item.id;
                const hasUnread = item.unreadCount > 0;
                return (
                  person && (
                    <Link
                      to={`/chat/${item.id}`}
                      key={item.id}
                      className={`conversation-item ${isSelected ? "selected" : ""}`}
                      aria-current={isSelected ? "page" : undefined}
                    >
                      <img
                        src={person.avatar}
                        alt=""
                        style={{
                          width: "44px",
                          height: "44px",
                          borderRadius: "50%",
                          objectFit: "cover",
                          border: "1px solid rgba(21, 22, 21, 0.08)",
                        }}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="conversation-title">
                          <strong
                            style={{
                              fontSize: "14.5px",
                              fontWeight: hasUnread || isSelected ? 600 : 500,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              color: "var(--ink)",
                            }}
                          >
                            {person.fullName}
                          </strong>
                          {last && (
                            <time
                              dateTime={last.sentAt}
                              title={dateLabel(last.sentAt)}
                              style={{
                                fontSize: "11.5px",
                                flexShrink: 0,
                                fontVariantNumeric: "tabular-nums",
                                color: "var(--ink-soft)",
                              }}
                            >
                              {timeLabel(last.sentAt)}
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
                              color: hasUnread
                                ? "var(--ink)"
                                : "var(--ink-soft)",
                              fontWeight: hasUnread ? 500 : 400,
                            }}
                          >
                            {!item.active
                              ? t("chat.connectionClosed")
                              : last
                                ? last.body === null
                                  ? t("chat.recalledBubble")
                                  : `${last.senderId === state.profile.id ? t("chat.demoYouPrefix") : ""}${last.body}`
                                : t("chat.sendFirstHello")}
                          </p>
                          {hasUnread && (
                            <span
                              className="badge"
                              aria-label={t("nav.unreadCount", {
                              count: item.unreadCount,
                            })}
                            >
                              {item.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </Link>
                  )
                );
              })
            ) : (
              <p className="chat-no-results" style={{ fontSize: "13px" }}>
                {t("chat.demoNoResults")}
              </p>
            )}
          </section>
          {selected ? (
            <ChatThread key={selected.id} conversation={selected} />
          ) : (
            <div className="chat-placeholder">
              <EmptyState
                title={
                  conversationId
                    ? t("chat.demoNotFoundTitle")
                    : t("chat.demoSelectTitle")
                }
                description={
                  conversationId
                    ? t("chat.demoNotFoundDesc")
                    : t("chat.demoSelectDesc")
                }
              >
                {conversationId && (
                  <Link className="button button-secondary" to="/chat">
                    {t("chat.demoBackToList")}
                  </Link>
                )}
              </EmptyState>
            </div>
          )}
        </div>
      )}
    </>
  );
}
