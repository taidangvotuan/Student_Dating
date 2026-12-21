import { useCallback, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BadgeCheck } from "lucide-react";
import { Button, Modal } from "../components/ui";
import { acknowledgement, errorText, type Candidate } from "./api";
import { AssetImage } from "./AssetImage";
import { LoadFeedback } from "./Feedback";
import { usePilot } from "./PilotProvider";
import { likedProfilesResponse } from "./likes-api";
import { useResource } from "./useResource";
import "./likes.css";

type LikesTab = "received" | "sent";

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
} as const;

export function Likes() {
  const [params, setParams] = useSearchParams();
  const tab: LikesTab = params.get("tab") === "received" ? "received" : "sent";

  return (
    <div className="pilot-likes-screen">
      <header className="pilot-likes-header">
        <div>
          <h1>Lượt thích</h1>
          <p>{tabCopy[tab].description}</p>
        </div>
      </header>
      <nav className="pilot-likes-tabs" aria-label="Loại lượt thích">
        {(["received", "sent"] as const).map((key) => (
          <button
            key={key}
            type="button"
            className="pilot-likes-tab"
            aria-current={tab === key ? "page" : undefined}
            onClick={() =>
              setParams(key === "received" ? { tab: "received" } : {})
            }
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

  async function respond(person: Candidate, action: "like" | "skip") {
    setBusy(person.studentId);
    setFeedback(null);
    try {
      await request(
        `/interactions/${encodeURIComponent(person.studentId)}/${action}`,
        acknowledgement,
        { method: "POST" },
      );
      setSelectedId("");
      setAnswered((ids) => [...ids, person.studentId]);
      setFeedback({
        tone: "success",
        text:
          action === "like"
            ? `Bạn đã thích lại ${person.fullName}. Hai bạn sẽ được ghép đôi trong giây lát.`
            : `Đã bỏ qua ${person.fullName}.`,
      });
      refresh();
    } catch (err) {
      setFeedback({ tone: "danger", text: errorText(err) });
    } finally {
      setBusy("");
    }
  }

  function responseActions(person: Candidate) {
    return (
      <>
        <Button
          variant="secondary"
          disabled={!!busy}
          aria-label={`Bỏ qua ${person.fullName}`}
          onClick={() => void respond(person, "skip")}
        >
          Bỏ qua
        </Button>
        <Button
          disabled={!!busy}
          aria-label={`Thích lại ${person.fullName}`}
          onClick={() => void respond(person, "like")}
        >
          Thích lại
        </Button>
      </>
    );
  }

  return (
    <>
      {feedback && (
        <p
          className="pilot-likes-feedback"
          data-tone={feedback.tone}
          role={feedback.tone === "danger" ? "alert" : "status"}
        >
          {feedback.text}
        </p>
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
                      {tab === "received" && (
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
              {tab === "received" ? (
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
