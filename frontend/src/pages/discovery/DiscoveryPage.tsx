import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BadgeCheck, SlidersHorizontal } from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import { candidateById, defaultPreferences } from "../../mocks/data";
import { discover, interact } from "../../services/discovery";
import {
  ageAt,
  type Candidate,
  type Conversation,
} from "../../services/models";
import { Button, Modal } from "../../components/ui";
import DiscoveryDeck from "../../components/DiscoveryDeck";
import Filters from "./Filters";
import { DemoNotificationMenu } from "../../components/notifications/DemoNotificationMenu";

export default function DiscoveryPage() {
  const { state, update, notify } = useDemo();
  const navigate = useNavigate();
  const [filters, setFilters] = useState(false);
  const [details, setDetails] = useState<Candidate | null>(null);
  const [blocking, setBlocking] = useState<Candidate | null>(null);
  const [match, setMatch] = useState<Conversation | null>(null);
  const people = discover(state);
  const current = people[0];
  const activeFilters = Object.entries(state.profile.preferences).filter(
    ([key, value]) =>
      value !== defaultPreferences[key as keyof typeof defaultPreferences],
  ).length;

  function act(person: Candidate, kind: "THICH" | "BO_QUA" | "CHAN") {
    const result = interact(state, person.id, kind);
    update(() => result.state);
    setDetails(null);
    setBlocking(null);
    if (result.match) {
      notify("");
      setMatch(result.match);
    } else
      notify(
        kind === "THICH"
          ? "Đã gửi lượt thích."
          : kind === "CHAN"
            ? "Đã chặn hồ sơ. Bạn sẽ không gặp lại người này."
            : "Đã bỏ qua hồ sơ.",
      );
  }

  const matchedPerson = match ? candidateById(match.participantId) : undefined;

  return (
    <>
      <section className="discovery-screen">
        <header className="discovery-screen-header">
          <h1>Khám phá</h1>
          <div className="discovery-header-actions">
            <DemoNotificationMenu />
            <Button variant="secondary" onClick={() => setFilters(true)}>
              <SlidersHorizontal size={16} aria-hidden="true" /> Bộ lọc
              {activeFilters > 0 && (
                <span className="filter-count">{activeFilters}</span>
              )}
            </Button>
          </div>
        </header>
        <section className="discovery-stage" aria-label="Hồ sơ gợi ý">
          {current ? (
            <DiscoveryDeck
              profileId={current.id}
              name={current.fullName}
              age={ageAt(current.birthDate)}
              photo={
                <img
                  src={current.avatar}
                  alt={`Ảnh chân dung ${current.fullName}`}
                  draggable={false}
                />
              }
              subtitle={`${current.faculty} · Khóa ${current.cohort}`}
              bio={current.bio}
              goal={current.connectionGoal}
              interests={current.interests}
              hasNext={people.length > 1}
              verified={current.verified}
              verificationLabel="Đã xác minh email sinh viên"
              onLike={() => act(current, "THICH")}
              onSkip={() => act(current, "BO_QUA")}
              onDetails={() => setDetails(current)}
            />
          ) : (
            <div className="discovery-empty">
              <h2>Bạn đã xem hết hồ sơ phù hợp</h2>
              <p>Mở rộng độ tuổi hoặc khoa để xem thêm sinh viên khác.</p>
              <div className="discovery-empty-actions">
                <Button variant="secondary" onClick={() => setFilters(true)}>
                  Điều chỉnh bộ lọc
                </Button>
              </div>
            </div>
          )}
        </section>
      </section>
      {filters && <Filters onClose={() => setFilters(false)} />}
      {details && (
        <Modal
          title={`Hồ sơ ${details.fullName}`}
          onClose={() => setDetails(null)}
          className="profile-detail-modal"
        >
          <img
            className="detail-photo"
            src={details.avatar}
            alt={`Ảnh chân dung ${details.fullName}`}
          />
          <div className="detail-sheet-head">
            <div className="detail-name">
              <h2>
                {details.fullName}, {ageAt(details.birthDate)}
              </h2>
              {details.verified && (
                <BadgeCheck
                  size={18}
                  role="img"
                  aria-label="Đã xác minh email sinh viên"
                />
              )}
            </div>
            <p className="detail-subline">
              {details.faculty} · Khóa {details.cohort}
            </p>
          </div>
          <p className="detail-bio">{details.bio}</p>
          <dl className="detail-meta-list">
            <div className="detail-meta-row">
              <dt>Mong muốn</dt>
              <dd>{details.connectionGoal}</dd>
            </div>
            {details.interests.length > 0 && (
              <div className="detail-meta-row">
                <dt>Sở thích</dt>
                <dd>{details.interests.join(" · ")}</dd>
              </div>
            )}
          </dl>
          <div className="modal-actions">
            <Button
              variant="secondary"
              onClick={() => {
                setBlocking(details);
                setDetails(null);
              }}
            >
              Chặn hồ sơ
            </Button>
            <Button onClick={() => act(details, "THICH")}>
              Thích {details.fullName.split(" ").at(-1)}
            </Button>
          </div>
        </Modal>
      )}
      {blocking && (
        <Modal
          title={`Chặn ${blocking.fullName}?`}
          onClose={() => setBlocking(null)}
        >
          <p>
            Bạn sẽ không gặp lại hồ sơ này trong Khám phá và hai bên không thể
            nhắn tin cho nhau.
          </p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setBlocking(null)}>
              Hủy, giữ hồ sơ
            </Button>
            <Button variant="danger" onClick={() => act(blocking, "CHAN")}>
              Xác nhận chặn
            </Button>
          </div>
        </Modal>
      )}
      {match && matchedPerson && (
        <Modal
          title="Kết nối mới"
          onClose={() => setMatch(null)}
          className="match-modal"
        >
          <div className="match-portraits">
            <img src={state.profile.avatar} alt="Ảnh đại diện của bạn" />
            <img
              src={matchedPerson.avatar}
              alt={`Ảnh chân dung ${matchedPerson.fullName}`}
            />
          </div>
          <h3>
            Bạn và {matchedPerson.fullName.split(" ").slice(-2).join(" ")} đã
            ghép đôi
          </h3>
          <p>
            Gửi một lời chào ngắn cho {matchedPerson.fullName.split(" ").at(-1)}{" "}
            để bắt đầu trò chuyện.
          </p>
          <div className="match-modal-actions">
            <Button
              className="full-width"
              onClick={() => navigate(`/chat/${match.id}`)}
            >
              Bắt đầu trò chuyện
            </Button>
            <Button
              variant="ghost"
              className="full-width"
              onClick={() => setMatch(null)}
            >
              Tiếp tục khám phá
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
