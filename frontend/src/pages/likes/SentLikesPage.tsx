import { useState } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck, Heart, Lock, MessageCircle } from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import { candidateById } from "../../mocks/data";
import { formatRoundedDistance } from "../../services/discovery";
import { ageAt, type Candidate } from "../../services/models";
import { Button, EmptyState, Modal, Tags, VerifiedBadge } from "../../components/ui";
import "./SentLikesPage.css";

export default function SentLikesPage() {
  const { state } = useDemo();
  const [selected, setSelected] = useState<Candidate | null>(null);

  const sentLikes = Object.entries(state.interactions)
    .filter(([, kind]) => kind === "THICH")
    .map(([id]) => candidateById(id))
    .filter((item): item is Candidate => Boolean(item));

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">NHỮNG KẾT NỐI BẠN ĐÃ CHỌN</span>
          <h1>
            Lượt thích đã gửi<span className="heading-dot">.</span>
          </h1>
          <p>Những người bạn muốn bắt đầu một câu chuyện mới.</p>
        </div>
        <span className="section-chip">
          <Heart size={16} aria-hidden="true" /> {sentLikes.length} lượt thích
        </span>
      </div>

      <div className="sent-likes-privacy-banner" role="note">
        <Lock size={18} aria-hidden="true" />
        <span>
          Lượt thích đơn phương được bảo mật — đối phương không biết trừ khi hai bạn cùng thích nhau
        </span>
      </div>

      {sentLikes.length ? (
        <div className="sent-likes-grid">
          {sentLikes.map((person) => {
            const conversation = state.conversations.find(
              (item) => item.participantId === person.id && item.active,
            );
            return (
              <article key={person.id} className="sent-like-item">
                <div className="sent-like-card">
                  <img src={person.avatar} alt={`Ảnh hồ sơ ${person.fullName}`} />
                  <div className="sent-like-progress" aria-hidden="true">
                    <span className="sent-like-segment active" />
                    <span className="sent-like-segment" />
                    <span className="sent-like-segment" />
                    <span className="sent-like-segment" />
                  </div>
                  <div className="sent-like-overlay">
                    <div className="sent-like-identity">
                      <h2>
                        {person.fullName}, {ageAt(person.birthDate)}
                      </h2>
                      {person.verified && (
                        <VerifiedBadge size="sm" tooltipText="Sinh viên đã xác thực" />
                      )}
                    </div>
                    <p className="sent-like-meta">{person.faculty}</p>
                    <p className="sent-like-meta">
                      {formatRoundedDistance(person.distanceKm)}
                    </p>
                    <p className="sent-like-bio">{person.bio}</p>
                    <Tags items={person.interests} />
                  </div>
                </div>
                <div className="sent-like-footer">
                  <span
                    className={`sent-like-status ${conversation ? "sent-like-status-matched" : ""}`.trim()}
                  >
                    {conversation
                      ? "Đã tương hợp · Có thể nhắn tin"
                      : "Đã thích · Chưa tương hợp"}
                  </span>
                  <div className="sent-like-footer-actions">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setSelected(person)}
                    >
                      Xem hồ sơ
                    </Button>
                    {conversation && (
                      <Link
                        className="button button-primary button-sm"
                        to={`/chat/${conversation.id}`}
                      >
                        <MessageCircle size={15} aria-hidden="true" /> Nhắn tin
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="panel">
          <EmptyState
            icon={<Heart size={28} />}
            title="Bạn chưa gửi lượt thích nào"
            description="Hãy khám phá và nhấn Thích những hồ sơ bạn thấy phù hợp. Lượt thích đơn phương luôn được giữ bí mật."
          >
            <Link className="button button-primary" to="/discover">
              Khám phá ngay
            </Link>
          </EmptyState>
        </div>
      )}

      {selected && (
        <Modal
          title="Hồ sơ sinh viên"
          onClose={() => setSelected(null)}
          className="profile-detail-modal"
        >
          <img
            className="detail-photo"
            src={selected.avatar}
            alt={`Ảnh hồ sơ ${selected.fullName}`}
          />
          <div className="detail-name">
            <h2>
              {selected.fullName}, {ageAt(selected.birthDate)}
            </h2>
            {selected.verified && (
              <BadgeCheck size={20} aria-label="Sinh viên đã xác thực" />
            )}
          </div>
          <p className="detail-meta">
            {selected.faculty} · Khóa {selected.cohort} ·{" "}
            {formatRoundedDistance(selected.distanceKm)}
          </p>
          <span className="eyebrow detail-label">MỘT CHÚT VỀ MÌNH</span>
          <p>{selected.bio}</p>
          <span className="eyebrow detail-label">SỞ THÍCH</span>
          <Tags items={selected.interests} />
          <div className="connection-goal">
            <Heart size={16} aria-hidden="true" />
            {selected.connectionGoal}
          </div>
          <p className="detail-privacy-note">
            Khoảng cách được hiển thị gần đúng để bảo vệ quyền riêng tư của bạn.
          </p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setSelected(null)}>
              Đóng
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
