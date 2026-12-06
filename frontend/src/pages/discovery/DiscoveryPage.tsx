import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BadgeCheck,
  Coffee,
  Heart,
  Info,
  MessageCircle,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import { candidateById, defaultPreferences } from "../../mocks/data";
import {
  discover,
  formatRoundedDistance,
  interact,
  undoInteraction,
} from "../../services/discovery";
import {
  ageAt,
  type Candidate,
  type Conversation,
  type Preferences,
} from "../../services/models";
import { Button, EmptyState, Modal, Tags } from "../../components/ui";
import ProfileCard from "../../components/ProfileCard";
import Filters from "./Filters";
import "./DiscoveryPage.css";

function countActiveFilters(prefs: Preferences): number {
  let count = 0;
  if (prefs.minAge !== defaultPreferences.minAge) count += 1;
  if (prefs.maxAge !== defaultPreferences.maxAge) count += 1;
  if (prefs.preferredGender !== defaultPreferences.preferredGender) count += 1;
  if (prefs.preferredFaculty !== defaultPreferences.preferredFaculty) count += 1;
  if ((prefs.preferredCohort ?? "") !== (defaultPreferences.preferredCohort ?? "")) {
    count += 1;
  }
  if (
    (prefs.maxDistanceKm ?? defaultPreferences.maxDistanceKm) !==
    defaultPreferences.maxDistanceKm
  ) {
    count += 1;
  }
  if ((prefs.preferredInterests?.length ?? 0) > 0) {
    count += 1;
  }
  return count;
}

export default function DiscoveryPage() {
  const { state, update, notify } = useDemo();
  const navigate = useNavigate();
  const [filters, setFilters] = useState(false);
  const [details, setDetails] = useState<Candidate | null>(null);
  const [blocking, setBlocking] = useState<Candidate | null>(null);
  const [match, setMatch] = useState<Conversation | null>(null);
  const [passHistory, setPassHistory] = useState<string[]>([]);

  const people = discover(state);
  const current = people[0];
  const activeFilters = countActiveFilters(state.profile.preferences);
  const hasOpenModal = !!(filters || details || blocking || match);

  const act = useCallback(
    (person: Candidate, kind: "THICH" | "BO_QUA" | "CHAN") => {
      const result = interact(state, person.id, kind);
      update(() => result.state);
      setDetails(null);
      setBlocking(null);
      if (kind === "BO_QUA") {
        setPassHistory((prev) => [...prev, person.id]);
      }
      if (result.match) {
        notify("");
        setMatch(result.match);
      } else {
        notify(
          kind === "THICH"
            ? "Đã gửi một lượt thích. Cùng khám phá tiếp nhé!"
            : kind === "CHAN"
              ? "Đã chặn hồ sơ. Bạn sẽ không gặp lại người này."
              : "Đã bỏ qua hồ sơ. Một kết nối khác đang chờ bạn.",
        );
      }
    },
    [notify, state, update],
  );

  const handleUndo = useCallback(() => {
    const lastId = passHistory.at(-1);
    if (!lastId) return;
    setPassHistory((prev) => prev.slice(0, -1));
    update((s) => undoInteraction(s, lastId));
    notify("Đã hoàn tác lượt bỏ qua.");
  }, [notify, passHistory, update]);

  useEffect(() => {
    if (hasOpenModal) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest(
          "input, textarea, select, [contenteditable], [role='radiogroup'], [role='tablist']",
        )
      ) {
        return;
      }
      if (event.key === "ArrowLeft" && current) {
        event.preventDefault();
        act(current, "BO_QUA");
      } else if (event.key === "ArrowRight" && current) {
        event.preventDefault();
        act(current, "THICH");
      } else if (event.key === "Backspace" && passHistory.length > 0) {
        if (target instanceof HTMLElement && target.closest("button, a")) {
          return;
        }
        event.preventDefault();
        handleUndo();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [act, current, handleUndo, hasOpenModal, passHistory.length]);

  const matchedPerson = match ? candidateById(match.participantId) : undefined;

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">MỘT NGÀY MỚI, MỘT KẾT NỐI MỚI</span>
          <h1>
            Gặp một người cùng nhịp<span className="heading-dot">.</span>
          </h1>
          <p>Không cần vội vàng. Cứ là bạn, rồi sẽ gặp người phù hợp.</p>
        </div>
        <Button variant="secondary" onClick={() => setFilters(true)}>
          <SlidersHorizontal size={17} aria-hidden="true" /> Bộ lọc{" "}
          {activeFilters > 0 && (
            <span className="filter-count">{activeFilters}</span>
          )}
        </Button>
      </div>
      <div className="discovery-layout">
        <section className="discovery-area" aria-label="Hồ sơ gợi ý">
          <div className="discovery-toolbar">
            <span>
              <Sparkles size={16} aria-hidden="true" /> Dành cho bạn
            </span>
            <span>{people.length} hồ sơ phù hợp</span>
          </div>
          {current ? (
            <>
              <ProfileCard
                person={current}
                onDetails={() => setDetails(current)}
                onBlock={() => setBlocking(current)}
              />
              <div className="discovery-actions">
                <div className="discovery-action-item">
                  <button
                    type="button"
                    className="circle-action secondary-circle-action undo-action"
                    aria-label="Hoàn tác lượt bỏ qua"
                    disabled={passHistory.length === 0}
                    onClick={handleUndo}
                  >
                    <RotateCcw size={20} aria-hidden="true" />
                  </button>
                  <span>Hoàn tác</span>
                </div>
                <div className="discovery-action-item">
                  <button
                    type="button"
                    className="circle-action skip-action"
                    aria-label={`Bỏ qua ${current.fullName}`}
                    onClick={() => act(current, "BO_QUA")}
                  >
                    <X size={26} aria-hidden="true" />
                  </button>
                  <span>Bỏ qua</span>
                </div>
                <div className="discovery-action-item">
                  <button
                    type="button"
                    className="circle-action like-action"
                    aria-label={`Thích ${current.fullName}`}
                    onClick={() => act(current, "THICH")}
                  >
                    <Heart size={27} fill="currentColor" aria-hidden="true" />
                  </button>
                  <span>Thích</span>
                </div>
                <div className="discovery-action-item">
                  <button
                    type="button"
                    className="circle-action secondary-circle-action info-action"
                    aria-label={`Xem chi tiết ${current.fullName}`}
                    onClick={() => setDetails(current)}
                  >
                    <Info size={20} aria-hidden="true" />
                  </button>
                  <span>Chi tiết</span>
                </div>
              </div>
              <p className="discovery-shortcuts">
                ← Bỏ qua · → Thích · Backspace Hoàn tác
              </p>
              <p className="discovery-caption">
                <Heart size={12} aria-hidden="true" /> Hai lượt thích, một khởi đầu mới.
              </p>
            </>
          ) : (
            <div className="panel">
              <EmptyState
                title="Bạn đã gặp hết gợi ý hôm nay"
                description="Một kết nối đẹp cũng cần chút thời gian. Hãy thử mở rộng bộ lọc tìm kiếm để khám phá thêm hồ sơ mới."
              >
                <Button variant="secondary" onClick={() => setFilters(true)}>
                  <SlidersHorizontal size={16} aria-hidden="true" /> Điều chỉnh bộ lọc
                </Button>
              </EmptyState>
            </div>
          )}
        </section>
        <aside className="discovery-aside">
          <section className="daily-note">
            <span className="eyebrow">CHÚT CẢM HỨNG HÔM NAY</span>
            <div className="coffee-illustration">
              <Coffee size={56} strokeWidth={1} aria-hidden="true" />
              <Sparkles className="coffee-spark" size={25} strokeWidth={1} aria-hidden="true" />
            </div>
            <h2>
              Có thể, chỉ cách
              <br />
              một lời chào.
            </h2>
            <p>
              Một người cùng nghe bài nhạc bạn thích, cùng ghé quán quen sau giờ
              học.
            </p>
            <span className="daily-note-line" />
            <span className="daily-note-end">
              Cứ mở lòng, theo cách của bạn.
            </span>
          </section>
          <section className="panel new-connections">
            <div className="aside-title">
              <h2>Kết nối của bạn</h2>
              <span>
                {state.conversations
                  .filter((item) => item.active)
                  .length.toString()
                  .padStart(2, "0")}
              </span>
            </div>
            {state.conversations.filter((item) => item.active).length ? (
              <div className="connection-avatars">
                {state.conversations
                  .filter((item) => item.active)
                  .map((item) => {
                    const person = candidateById(item.participantId);
                    return (
                      person && (
                        <Link key={item.id} to={`/chat/${item.id}`}>
                          <img src={person.avatar} alt="" />
                          <span>{person.fullName.split(" ").at(-1)}</span>
                        </Link>
                      )
                    );
                  })}
              </div>
            ) : (
              <p>Một lượt thích có thể mở ra một cuộc trò chuyện mới.</p>
            )}
            <Link to="/chat" className="text-link">
              Đến trò chuyện <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </section>
          <div className="safety-note">
            <ShieldCheck size={22} aria-hidden="true" />
            <div>
              <strong>Kết nối với sự an tâm</strong>
              <p>Tôn trọng ranh giới. Chỉ chia sẻ khi bạn thấy sẵn sàng.</p>
            </div>
          </div>
        </aside>
      </div>
      {filters && <Filters onClose={() => setFilters(false)} />}
      {details && (
        <Modal
          title="Hồ sơ sinh viên"
          onClose={() => setDetails(null)}
          className="profile-detail-modal"
        >
          <img
            className="detail-photo"
            src={details.avatar}
            alt={`Ảnh hồ sơ ${details.fullName}`}
          />
          <div className="detail-name">
            <h2>
              {details.fullName}, {ageAt(details.birthDate)}
            </h2>
            {details.verified && (
              <BadgeCheck size={20} aria-label="Sinh viên đã xác thực" />
            )}
          </div>
          <p className="detail-meta">
            {details.faculty} · Khóa {details.cohort} ·{" "}
            {formatRoundedDistance(details.distanceKm)}
          </p>
          <span className="eyebrow detail-label">MỘT CHÚT VỀ MÌNH</span>
          <p>{details.bio}</p>
          <span className="eyebrow detail-label">SỞ THÍCH</span>
          <Tags items={details.interests} />
          <div className="connection-goal">
            <Heart size={16} aria-hidden="true" />
            {details.connectionGoal}
          </div>
          <p className="detail-privacy-note">
            Khoảng cách được hiển thị gần đúng để bảo vệ quyền riêng tư của bạn.
          </p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setBlocking(details)}>
              Chặn hồ sơ
            </Button>
            <Button onClick={() => act(details, "THICH")}>
              <Heart size={17} aria-hidden="true" /> Thích{" "}
              {details.fullName.split(" ").at(-1)}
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
            Bạn sẽ không thấy lại hồ sơ này trong Khám phá. Kết nối và khả năng
            gửi tin nhắn giữa hai bạn sẽ bị tắt.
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
          title="Tương hợp rồi!"
          onClose={() => setMatch(null)}
          className="match-modal"
        >
          <div className="match-accent-bar" aria-hidden="true" />
          <span className="eyebrow">MỘT KẾT NỐI MỚI BẮT ĐẦU</span>
          <div className="match-portraits">
            <img src={state.profile.avatar} alt="Ảnh đại diện của bạn" />
            <span>
              <Heart fill="currentColor" size={25} aria-hidden="true" />
            </span>
            <img
              src={matchedPerson.avatar}
              alt={`Ảnh hồ sơ ${matchedPerson.fullName}`}
            />
          </div>
          <h3>
            Bạn và {matchedPerson.fullName.split(" ").slice(-2).join(" ")} đã
            ghép đôi
          </h3>
          <p>
            Đừng để câu chuyện chỉ dừng ở một lượt thích. Gửi lời chào đầu tiên nhé!
          </p>
          <div className="match-actions">
            <Button
              className="full-width"
              onClick={() => navigate(`/chat/${match.id}`)}
            >
              <MessageCircle size={18} aria-hidden="true" /> Bắt đầu trò chuyện
            </Button>
            <Button
              variant="secondary"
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
