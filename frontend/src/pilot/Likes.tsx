import { useCallback, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BadgeCheck } from "lucide-react";
import { Button, Modal } from "../components/ui";
import {
  acknowledgement,
  errorText,
  likeResponse,
  type Candidate,
} from "./api";
import { HELD_LIKE_HINT, HELD_LIKE_LINK } from "./like-reply";
import { AssetImage } from "./AssetImage";
import { LoadFeedback } from "./Feedback";
import { usePilot } from "./PilotProvider";
import { likedProfilesResponse } from "./likes-api";
import { useResource } from "./useResource";
import "./likes.css";

type LikesTab = "received" | "sent" | "skipped";
type LikesAction = "like" | "skip" | "unskip";

const tabs = ["received", "sent", "skipped"] as const;

const tabCopy = {
  received: {
    label: "Thích bạn",
    description:
      "Những người đã thích bạn. Thích lại để ghép đôi và bắt đầu trò chuyện.",
    path: "/interactions/likes/received",
    listLabel: "Người đã thích bạn",
    dialogTitle: "Người đã thích bạn",
    status: "Đã thích bạn",
    emptyTitle: "Chưa có ai thích bạn",
    emptyText:
      "Khi có người thích hồ sơ của bạn, họ sẽ hiện ở đây để bạn quyết định có thích lại không.",
  },
  sent: {
    label: "Đã thích",
    description: "Những gương mặt bạn đã chủ động gửi lời làm quen.",
    path: "/interactions/likes",
    listLabel: "Hồ sơ đã thích",
    dialogTitle: "Hồ sơ đã thích",
    status: "Đã gửi lời chào",
    emptyTitle: "Bạn chưa thích ai",
    emptyText: "Các hồ sơ bạn chọn Thích ở mục Khám phá sẽ hiển thị tại đây.",
  },
  skipped: {
    label: "Đã bỏ qua",
    description:
      "Những hồ sơ bạn đã bỏ qua. Bạn có thể đổi ý: thích, hoặc đưa họ trở lại Khám phá.",
    path: "/interactions/skips",
    listLabel: "Hồ sơ đã bỏ qua",
    dialogTitle: "Hồ sơ đã bỏ qua",
    status: "Đã bỏ qua",
    emptyTitle: "Bạn chưa bỏ qua ai",
    emptyText:
      "Hồ sơ bạn chọn Bỏ qua ở Khám phá hoặc ở mục Thích bạn sẽ nằm ở đây, để bạn đổi ý bất cứ lúc nào.",
  },
} as const;

function readTab(value: string | null): LikesTab {
  return value === "received" || value === "skipped" ? value : "sent";
}

export function Likes() {
  const [params, setParams] = useSearchParams();
  const tab = readTab(params.get("tab"));

  return (
    <div className="pilot-likes-screen">
      <header className="pilot-likes-header">
        <div>
          <h1>Lượt thích</h1>
          <p>{tabCopy[tab].description}</p>
        </div>
      </header>
      <nav className="pilot-likes-tabs" aria-label="Loại lượt thích">
        {tabs.map((key) => (
          <button
            key={key}
            type="button"
            className="pilot-likes-tab"
            aria-current={tab === key ? "page" : undefined}
            onClick={() => setParams(key === "sent" ? {} : { tab: key })}
          >
            {tabCopy[key].label}
          </button>
        ))}
      </nav>
      <LikesList key={tab} tab={tab} />
    </div>
  );
}

function LikesList({ tab }: { tab: LikesTab }) {
  const { request, revision, refresh } = usePilot();
  const copy = tabCopy[tab];
  const [cursor, setCursor] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState("");
  const [answered, setAnswered] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "danger";
    text: string;
    /** The person just skipped, so the skip can be undone right away. */
    undo?: Candidate;
    /** The like waits for the student's own profile to be published. */
    held?: boolean;
  } | null>(null);
  const load = useCallback(
    (signal: AbortSignal) =>
      request(
        `${copy.path}?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        likedProfilesResponse,
        { signal },
      ),
    [request, cursor, copy.path],
  );
  const resource = useResource(load, revision);
  const items = (resource.data?.items ?? []).filter(
    (item) => !answered.includes(item.studentId),
  );
  const selected = items.find((item) => item.studentId === selectedId);

  async function send(
    person: Candidate,
    action: LikesAction,
    done: (held: boolean) => void,
  ) {
    setBusy(person.studentId);
    setFeedback(null);
    try {
      // Undoing a skip deletes it; liking and skipping record an answer.
      const path = `/interactions/${encodeURIComponent(person.studentId)}/${action === "unskip" ? "skip" : action}`;
      let held = false;
      if (action === "like")
        held =
          (await request(path, likeResponse, { method: "POST" }))
            .heldUntilPublished ?? false;
      else
        await request(path, acknowledgement, {
          method: action === "unskip" ? "DELETE" : "POST",
        });
      setSelectedId("");
      done(held);
      refresh();
    } catch (err) {
      setFeedback({ tone: "danger", text: errorText(err) });
    } finally {
      setBusy("");
    }
  }

  function successText(person: Candidate, action: LikesAction, held: boolean) {
    if (action === "skip") return `Đã bỏ qua ${person.fullName}.`;
    if (action === "unskip")
      return `${person.fullName} sẽ xuất hiện lại trong Khám phá.`;
    if (held)
      return `${tab === "received" ? "Đã thích lại" : "Đã thích"} ${person.fullName}. ${HELD_LIKE_HINT}`;
    return tab === "received"
      ? `Bạn đã thích lại ${person.fullName}. Hai bạn sẽ được ghép đôi trong giây lát.`
      : `Đã thích ${person.fullName}. Nếu bạn ấy cũng thích bạn, hai bạn sẽ được ghép đôi.`;
  }

  function respond(person: Candidate, action: LikesAction) {
    void send(person, action, (held) => {
      setAnswered((ids) => [...ids, person.studentId]);
      setFeedback({
        tone: "success",
        text: successText(person, action, held),
        undo: action === "skip" ? person : undefined,
        held,
      });
    });
  }

  function undoSkip(person: Candidate) {
    void send(person, "unskip", () => {
      setAnswered((ids) => ids.filter((id) => id !== person.studentId));
      setFeedback({
        tone: "success",
        text: `Đã hoàn tác. ${person.fullName} đã trở lại danh sách.`,
      });
    });
  }

  function responseActions(person: Candidate) {
    if (tab === "skipped")
      return (
        <>
          <Button
            variant="secondary"
            disabled={!!busy}
            aria-label={`Đưa ${person.fullName} trở lại Khám phá`}
            onClick={() => respond(person, "unskip")}
          >
            Đưa lại Khám phá
          </Button>
          <Button
            disabled={!!busy}
            aria-label={`Thích ${person.fullName}`}
            onClick={() => respond(person, "like")}
          >
            Thích
          </Button>
        </>
      );
    return (
      <>
        <Button
          variant="secondary"
          disabled={!!busy}
          aria-label={`Bỏ qua ${person.fullName}`}
          onClick={() => respond(person, "skip")}
        >
          Bỏ qua
        </Button>
        <Button
          disabled={!!busy}
          aria-label={`Thích lại ${person.fullName}`}
          onClick={() => respond(person, "like")}
        >
          Thích lại
        </Button>
      </>
    );
  }

  return (
    <>
      {feedback && (
        <div className="pilot-likes-feedback" data-tone={feedback.tone}>
          <p role={feedback.tone === "danger" ? "alert" : "status"}>
            {feedback.text}
          </p>
          {feedback.undo && (
            <Button
              variant="ghost"
              disabled={!!busy}
              aria-label={`Hoàn tác bỏ qua ${feedback.undo.fullName}`}
              onClick={() => undoSkip(feedback.undo!)}
            >
              Hoàn tác
            </Button>
          )}
          {feedback.held && (
            <Link to={HELD_LIKE_LINK.to}>{HELD_LIKE_LINK.label}</Link>
          )}
        </div>
      )}
      <LoadFeedback
        {...resource}
        loading={resource.loading && !resource.data}
      />
      {resource.data && (
        <section className="pilot-liked-profiles" aria-label={copy.listLabel}>
          {items.length ? (
            <ul className="pilot-liked-gallery" aria-label={copy.listLabel}>
              {items.map((person, index) => {
                const subline = [
                  person.faculty,
                  person.cohort && `Khóa ${person.cohort}`,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <li
                    key={person.studentId}
                    className="pilot-folio-card"
                    style={{ "--i": index } as CSSProperties}
                  >
                    <div className="pilot-folio-main">
                      <div className="pilot-folio-portrait">
                        <AssetImage
                          id={person.avatarAssetId}
                          alt={`Ảnh đại diện ${person.fullName}`}
                        />
                      </div>
                      <div className="pilot-folio-body">
                        <div className="pilot-folio-heading">
                          <h2>
                            {person.fullName}
                            {person.age !== null && (
                              <span className="pilot-folio-age">
                                , {person.age}
                              </span>
                            )}
                          </h2>
                          {person.verified && (
                            <BadgeCheck
                              size={17}
                              role="img"
                              aria-label="Đã xác thực email sinh viên"
                            />
                          )}
                        </div>
                        {subline && (
                          <p className="pilot-folio-meta">{subline}</p>
                        )}
                        {person.bio && (
                          <p className="pilot-folio-bio">{person.bio}</p>
                        )}
                      </div>
                      <div className="pilot-folio-footer">
                        <span className="pilot-folio-status">
                          <span
                            className="pilot-folio-dot"
                            aria-hidden="true"
                          />
                          {copy.status}
                        </span>
                        <button
                          type="button"
                          className="pilot-folio-trigger"
                          aria-label={`Xem hồ sơ ${person.fullName}`}
                          onClick={() => setSelectedId(person.studentId)}
                        >
                          Xem hồ sơ
                        </button>
                      </div>
                      {tab !== "sent" && (
                        <div className="pilot-folio-actions">
                          {responseActions(person)}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="pilot-likes-empty">
              <h2>{cursor ? "Bạn đã xem hết danh sách" : copy.emptyTitle}</h2>
              <p>
                {cursor
                  ? "Quay về đầu danh sách để xem lại các hồ sơ trước đó."
                  : copy.emptyText}
              </p>
              <Link className="button button-primary" to="/discover">
                Khám phá ngay
              </Link>
            </div>
          )}
          {(cursor || resource.data.nextCursor) && (
            <div className="pilot-liked-pagination">
              {cursor && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setSelectedId("");
                    setCursor("");
                  }}
                >
                  Về đầu danh sách
                </Button>
              )}
              {resource.data.nextCursor && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSelectedId("");
                    setCursor(resource.data?.nextCursor ?? "");
                  }}
                >
                  Trang tiếp theo
                </Button>
              )}
            </div>
          )}
        </section>
      )}
      {selected && (
        <Modal
          title={copy.dialogTitle}
          className="pilot-liked-modal"
          onClose={() => setSelectedId("")}
        >
          <div className="pilot-liked-detail">
            <div className="pilot-liked-detail-photo">
              <AssetImage id={selected.avatarAssetId} alt={selected.fullName} />
            </div>
            <div className="pilot-liked-detail-head">
              <h3>
                {selected.fullName}
                {selected.age !== null && `, ${selected.age}`}
              </h3>
              {(selected.faculty || selected.cohort) && (
                <p className="pilot-liked-detail-subline">
                  {[
                    selected.faculty,
                    selected.cohort && `Khóa ${selected.cohort}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>
            {selected.bio && (
              <p className="pilot-liked-detail-bio">{selected.bio}</p>
            )}
            {(selected.connectionGoal || selected.interests.length > 0) && (
              <dl className="pilot-liked-detail-meta">
                {selected.connectionGoal && (
                  <div className="pilot-liked-detail-row">
                    <dt>Mong muốn</dt>
                    <dd>{selected.connectionGoal}</dd>
                  </div>
                )}
                {selected.interests.length > 0 && (
                  <div className="pilot-liked-detail-row">
                    <dt>Sở thích</dt>
                    <dd>{selected.interests.join(" · ")}</dd>
                  </div>
                )}
              </dl>
            )}
            <div className="pilot-liked-detail-actions">
              {tab !== "sent" ? (
                responseActions(selected)
              ) : (
                <Button variant="secondary" onClick={() => setSelectedId("")}>
                  Đóng hồ sơ
                </Button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
