import { useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck } from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import { Modal } from "../../components/ui";
import { likedProfiles } from "../../services/likes";
import { ageAt } from "../../services/models";
import "./likes.css";

export default function LikesPage() {
  const { state } = useDemo();
  const [selectedId, setSelectedId] = useState("");
  const items = likedProfiles(state);
  const selected = items.find(({ person }) => person.id === selectedId);

  return (
    <section className="likes-screen">
      <header className="likes-header">
        <div className="likes-header-copy">
          <h1>Đã thích</h1>
          <p>
            {items.length > 0
              ? "Những gương mặt bạn đã chủ động gửi lời làm quen."
              : "Những hồ sơ bạn chọn Thích ở mục Khám phá sẽ lưu lại tại đây."}
          </p>
        </div>
        {items.length > 0 && (
          <span className="likes-count">{items.length} hồ sơ</span>
        )}
      </header>
      {items.length ? (
        <ul className="liked-gallery" aria-label="Hồ sơ đã thích">
          {items.map(({ person, conversationId }, index) => (
            <li
              className="liked-folio-card"
              key={person.id}
              style={{ "--i": index } as CSSProperties}
            >
              <div className="liked-folio-main">
                <div className="liked-folio-portrait">
                  <img
                    className="liked-folio-photo"
                    src={person.avatar}
                    alt={`Ảnh chân dung ${person.fullName}`}
                  />
                </div>
                <div className="liked-folio-body">
                  <div className="liked-folio-heading">
                    <h2>
                      {person.fullName}
                      <span className="liked-folio-age">
                        , {ageAt(person.birthDate)}
                      </span>
                    </h2>
                    {person.verified && (
                      <BadgeCheck
                        size={17}
                        role="img"
                        aria-label="Đã xác minh"
                      />
                    )}
                  </div>
                  <p className="liked-folio-meta">
                    {person.faculty} · Khóa {person.cohort}
                  </p>
                  <p className="liked-folio-bio">{person.bio}</p>
                </div>
                <div className="liked-folio-footer">
                  {conversationId ? (
                    <>
                      <span className="liked-folio-status is-connected">
                        <span className="liked-folio-dot" aria-hidden="true" />
                        Đã kết nối
                      </span>
                      <div className="liked-folio-actions">
                        <button
                          className="liked-folio-trigger"
                          type="button"
                          aria-label={`Xem hồ sơ ${person.fullName}`}
                          onClick={() => setSelectedId(person.id)}
                        >
                          Xem hồ sơ
                        </button>
                        <Link
                          className="button button-secondary liked-folio-chat"
                          to={`/chat/${conversationId}`}
                        >
                          Trò chuyện
                        </Link>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="liked-folio-status">
                        <span className="liked-folio-dot" aria-hidden="true" />
                        Chờ phản hồi
                      </span>
                      <button
                        className="liked-folio-trigger"
                        type="button"
                        aria-label={`Xem hồ sơ ${person.fullName}`}
                        onClick={() => setSelectedId(person.id)}
                      >
                        Xem hồ sơ
                      </button>
                    </>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="likes-empty">
          <h2>Bạn chưa thích hồ sơ nào</h2>
          <p>
            Dạo qua Khám phá để gặp những bạn cùng trường hợp nhịp trò chuyện.
          </p>
          <Link className="button button-primary" to="/discover">
            Khám phá ngay
          </Link>
        </div>
      )}
      {selected && (
        <Modal
          title={`${selected.person.fullName}, ${ageAt(selected.person.birthDate)}`}
          className="liked-profile-modal"
          onClose={() => setSelectedId("")}
        >
          <img
            className="liked-profile-detail-photo"
            src={selected.person.avatar}
            alt={`Ảnh chân dung ${selected.person.fullName}`}
          />
          <p className="liked-detail-subline">
            {selected.person.faculty} · Khóa {selected.person.cohort}
            {selected.person.verified ? " · Đã xác minh email sinh viên" : ""}
          </p>
          <p className="liked-detail-bio">{selected.person.bio}</p>
          <dl className="liked-detail-meta">
            <div className="liked-detail-row">
              <dt>Mong muốn</dt>
              <dd>{selected.person.connectionGoal}</dd>
            </div>
            {selected.person.interests.length > 0 && (
              <div className="liked-detail-row">
                <dt>Sở thích</dt>
                <dd>{selected.person.interests.join(" · ")}</dd>
              </div>
            )}
          </dl>
          {selected.conversationId && (
            <div className="liked-detail-actions">
              <Link
                className="button button-primary"
                to={`/chat/${selected.conversationId}`}
              >
                Mở cuộc trò chuyện
              </Link>
            </div>
          )}
        </Modal>
      )}
    </section>
  );
}
