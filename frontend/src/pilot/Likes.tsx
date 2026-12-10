import { useCallback, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck } from "lucide-react";
import { Button, Modal } from "../components/ui";
import { AssetImage } from "./AssetImage";
import { LoadFeedback } from "./Feedback";
import { usePilot } from "./PilotProvider";
import { likedProfilesResponse } from "./likes-api";
import { useResource } from "./useResource";
import "./likes.css";

export function Likes() {
  const { request, revision } = usePilot();
  const [cursor, setCursor] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const load = useCallback(
    (signal: AbortSignal) =>
      request(
        `/interactions/likes?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        likedProfilesResponse,
        { signal },
      ),
    [request, cursor],
  );
  const resource = useResource(load, revision);
  const items = resource.data?.items ?? [];
  const selected = items.find((item) => item.studentId === selectedId);

  return (
    <div className="pilot-likes-screen">
      <header className="pilot-likes-header">
        <div>
          <h1>Đã thích</h1>
          <p>Những gương mặt bạn đã chủ động gửi lời làm quen.</p>
        </div>
        {items.length > 0 && (
          <span className="pilot-likes-count">{items.length} hồ sơ</span>
        )}
      </header>
      <LoadFeedback
        {...resource}
        loading={resource.loading && !resource.data}
      />
      {resource.data && (
        <section className="pilot-liked-profiles" aria-label="Hồ sơ đã thích">
          {items.length ? (
            <ul className="pilot-liked-gallery" aria-label="Hồ sơ đã thích">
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
                              aria-label="Đã xác minh sinh viên UIT"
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
                          Đã gửi lời chào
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
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="pilot-likes-empty">
              <h2>
                {cursor ? "Bạn đã xem hết danh sách" : "Bạn chưa thích ai"}
              </h2>
              <p>
                {cursor
                  ? "Quay về đầu danh sách để xem lại các hồ sơ trước đó."
                  : "Các hồ sơ bạn chọn Thích ở mục Khám phá sẽ hiển thị tại đây."}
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
          title="Hồ sơ đã thích"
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
              <Button variant="secondary" onClick={() => setSelectedId("")}>
                Đóng hồ sơ
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
