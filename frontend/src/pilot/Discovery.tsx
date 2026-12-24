import {
  useCallback,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import {
  BadgeCheck,
  GraduationCap,
  Heart,
  MessageCircle,
  SlidersHorizontal,
  Sparkles,
  Target,
  Users,
  X,
} from "lucide-react";
import DiscoveryDeck from "../components/DiscoveryDeck";
import { Button, Field, Modal, SelectField } from "../components/ui";
import {
  acknowledgement,
  criteriaResponse,
  discoveryResponse,
  errorText,
  interestList,
  likeResponse,
  type Candidate,
  type Criteria,
} from "./api";
import { LoadFeedback } from "./Feedback";
import { usePilot } from "./PilotProvider";
import { ReportDialog } from "./ReportDialog";
import { useResource } from "./useResource";
import { AssetImage } from "./AssetImage";
import { HELD_LIKE_HINT, HELD_LIKE_LINK } from "./like-reply";

const defaultCriteria: Criteria = {
  minAge: 18,
  maxAge: 100,
  preferredGender: null,
  preferredFaculty: null,
  preferredCohort: null,
  interestIds: [],
  verifiedOnly: true,
};

function CriteriaForm({
  values,
  onClose,
  onSave,
}: {
  values: Criteria;
  onClose: () => void;
  onSave: () => void;
}) {
  const [draft, setDraft] = useState(values);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { request } = usePilot();
  const loadInterests = useCallback(
    (signal: AbortSignal) =>
      request("/profile/interests", interestList, { signal }),
    [request],
  );
  const interests = useResource(loadInterests);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.minAge > draft.maxAge)
      return setError("Tuổi tối đa phải từ tuổi tối thiểu trở lên.");
    setBusy(true);
    setError("");
    try {
      await request("/discovery/criteria", criteriaResponse, {
        method: "PUT",
        body: { ...draft, verifiedOnly: true },
      });
      onSave();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Bộ lọc khám phá" onClose={onClose}>
      <form className="pilot-form" onSubmit={submit}>
        <div className="form-grid">
          <Field
            label="Tuổi tối thiểu"
            type="number"
            min={18}
            max={100}
            required
            value={draft.minAge || ""}
            onChange={(event) =>
              setDraft({ ...draft, minAge: event.target.valueAsNumber })
            }
          />
          <Field
            label="Tuổi tối đa"
            type="number"
            min={18}
            max={100}
            required
            value={draft.maxAge || ""}
            onChange={(event) =>
              setDraft({ ...draft, maxAge: event.target.valueAsNumber })
            }
          />
        </div>
        <SelectField
          label="Giới tính muốn gặp"
          value={draft.preferredGender ?? ""}
          onChange={(event) =>
            setDraft({ ...draft, preferredGender: event.target.value || null })
          }
        >
          <option value="">Tất cả</option>
          <option>Nam</option>
          <option>Nữ</option>
          <option>Khác</option>
        </SelectField>
        <div className="form-grid">
          <Field
            label="Khoa muốn gặp"
            maxLength={100}
            value={draft.preferredFaculty ?? ""}
            onChange={(event) =>
              setDraft({
                ...draft,
                preferredFaculty: event.target.value.trimStart() || null,
              })
            }
            hint="Để trống nếu muốn xem mọi khoa."
          />
          <Field
            label="Khóa muốn gặp"
            maxLength={50}
            value={draft.preferredCohort ?? ""}
            onChange={(e) =>
              setDraft({
                ...draft,
                preferredCohort: e.target.value.trimStart() || null,
              })
            }
          />
        </div>
        <LoadFeedback {...interests} />
        <fieldset className="pilot-interests">
          <legend>Sở thích chung</legend>
          {interests.data?.map((item) => (
            <label key={item.id}>
              <input
                type="checkbox"
                checked={draft.interestIds.includes(item.id)}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    interestIds: e.target.checked
                      ? [...draft.interestIds, item.id]
                      : draft.interestIds.filter((id) => id !== item.id),
                  })
                }
              />
              {item.name}
            </label>
          ))}
        </fieldset>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button variant="ghost" onClick={() => setDraft(defaultCriteria)}>
            Đặt lại
          </Button>
          <Button type="submit" disabled={busy}>
            Áp dụng
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Wide screens: the details and the next steps beside the card, instead of empty margins. */
function CandidatePanel({
  person,
  remaining,
}: {
  person: Candidate;
  remaining: number;
}) {
  const study = [person.faculty, person.cohort && `Khóa ${person.cohort}`]
    .filter(Boolean)
    .join(" · ");
  return (
    <aside
      className="discovery-panel"
      aria-label={`Thông tin ${person.fullName}`}
    >
      <section className="discovery-panel-card">
        <h2>Về {person.fullName}</h2>
        <dl className="discovery-facts">
          {study && (
            <div>
              <dt>
                <GraduationCap size={16} aria-hidden="true" /> Học tập
              </dt>
              <dd>{study}</dd>
            </div>
          )}
          {person.connectionGoal && (
            <div>
              <dt>
                <Target size={16} aria-hidden="true" /> Mong muốn
              </dt>
              <dd>{person.connectionGoal}</dd>
            </div>
          )}
          {person.verified && (
            <div>
              <dt>
                <BadgeCheck size={16} aria-hidden="true" /> Xác thực
              </dt>
              <dd>Email sinh viên .edu.vn</dd>
            </div>
          )}
        </dl>
        {person.interests.length > 0 && (
          <div className="discovery-panel-interests">
            <h3>
              <Sparkles size={16} aria-hidden="true" /> Sở thích
            </h3>
            <ul>
              {person.interests.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
      <section className="discovery-panel-card">
        <h2>Cách ghép đôi</h2>
        <ol className="discovery-steps">
          <li>
            <Heart size={16} aria-hidden="true" />
            <span>
              <strong>Thích</strong> người bạn muốn làm quen. Họ chỉ biết khi
              cũng thích lại bạn.
            </span>
          </li>
          <li>
            <Users size={16} aria-hidden="true" />
            <span>
              <strong>Ghép đôi</strong> khi cả hai cùng thích. Xem ai đã thích
              bạn ở mục Lượt thích.
            </span>
          </li>
          <li>
            <MessageCircle size={16} aria-hidden="true" />
            <span>
              <strong>Trò chuyện</strong> mở ngay sau khi ghép đôi.
            </span>
          </li>
        </ol>
        <p className="discovery-panel-note">
          Còn {remaining} hồ sơ phù hợp trong lượt này.
        </p>
      </section>
    </aside>
  );
}

export function Discovery({
  notificationControl,
}: {
  notificationControl?: ReactNode;
}) {
  const { request, refresh } = usePilot();
  const load = useCallback(
    async (signal: AbortSignal) => {
      const [feed, criteria] = await Promise.all([
        request("/discovery?limit=20", discoveryResponse, { signal }),
        request("/discovery/criteria", criteriaResponse, { signal }),
      ]);
      return { candidates: feed.data, criteria };
    },
    [request],
  );
  const resource = useResource(load);
  const [filters, setFilters] = useState(false);
  const [details, setDetails] = useState<Candidate | null>(null);
  const [blocking, setBlocking] = useState<Candidate | null>(null);
  const [report, setReport] = useState<
    (Candidate & { reportImage?: boolean }) | null
  >(null);
  const [notice, setNotice] = useState("");
  /** The last like waits for the student's own profile to be published. */
  const [heldLike, setHeldLike] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const actionPending = useRef(false);
  const [dismissed, setDismissed] = useState<string[]>([]);
  /** The last skipped profile, until another action, so the skip can be undone. */
  const [lastSkipped, setLastSkipped] = useState<Candidate | null>(null);
  /** Profiles whose skip was undone, shown again at the front of the deck. */
  const [restored, setRestored] = useState<Candidate[]>([]);
  const remaining = resource.data
    ? [
        ...restored,
        ...resource.data.candidates.filter(
          (item) =>
            !restored.some((person) => person.studentId === item.studentId),
        ),
      ].filter((item) => !dismissed.includes(item.studentId))
    : [];
  const current = remaining[0];

  async function act(
    person: Candidate,
    action: "like" | "skip" | "block" | "unskip",
  ) {
    if (actionPending.current) return;
    actionPending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    setHeldLike(false);
    try {
      // Undoing a skip deletes it; the other actions record an answer.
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
      if (action === "unskip") {
        setDismissed((items) => items.filter((id) => id !== person.studentId));
        setRestored((items) => [
          person,
          ...items.filter((item) => item.studentId !== person.studentId),
        ]);
      } else {
        setDismissed((items) => [...items, person.studentId]);
      }
      setLastSkipped(action === "skip" ? person : null);
      setBlocking(null);
      setDetails(null);
      setHeldLike(held);
      setNotice(
        action === "like"
          ? held
            ? `Đã thích ${person.fullName}. ${HELD_LIKE_HINT}`
            : `Đã thích ${person.fullName}. Nếu bạn ấy cũng thích bạn, hai bạn sẽ được ghép đôi và có thể trò chuyện ngay.`
          : action === "block"
            ? "Đã chặn hồ sơ."
            : action === "unskip"
              ? `Đã đưa ${person.fullName} trở lại.`
              : "Đã bỏ qua hồ sơ.",
      );
      resource.retry();
      refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      actionPending.current = false;
      setBusy(false);
    }
  }

  const detailMeta = details
    ? [details.faculty, details.cohort && `Khóa ${details.cohort}`]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <section
      className="discovery-screen"
      aria-labelledby="pilot-discovery-title"
    >
      <header className="discovery-screen-header">
        <h1 id="pilot-discovery-title">Khám phá</h1>
        <div className="discovery-header-actions">
          {notificationControl}
          <Button
            variant="secondary"
            disabled={!resource.data}
            onClick={() => setFilters(true)}
          >
            <SlidersHorizontal size={16} aria-hidden="true" /> Bộ lọc
          </Button>
        </div>
      </header>
      {notice && (
        <div className="discovery-feedback">
          <p role="status">{notice}</p>
          {lastSkipped && (
            <span className="discovery-feedback-actions">
              <Button
                variant="ghost"
                disabled={busy}
                aria-label={`Hoàn tác bỏ qua ${lastSkipped.fullName}`}
                onClick={() => void act(lastSkipped, "unskip")}
              >
                Hoàn tác
              </Button>
              <Link to="/likes?tab=skipped">Xem mục Đã bỏ qua</Link>
            </span>
          )}
          {heldLike && (
            <span className="discovery-feedback-actions">
              <Link to={HELD_LIKE_LINK.to}>{HELD_LIKE_LINK.label}</Link>
            </span>
          )}
        </div>
      )}
      {error && !blocking && (
        <p role="alert" className="error discovery-feedback">
          {error}
        </p>
      )}
      <LoadFeedback {...resource} loading={resource.loading && !current} />
      <div className={`discovery-layout${current ? " has-panel" : ""}`}>
        <div className="discovery-stage">
          {current ? (
            <DiscoveryDeck
              profileId={current.studentId}
              name={current.fullName}
              age={current.age}
              photo={
                <AssetImage
                  id={current.avatarAssetId}
                  alt={`Ảnh đại diện ${current.fullName}`}
                />
              }
              subtitle={[
                current.faculty,
                current.cohort && `Khóa ${current.cohort}`,
              ]
                .filter(Boolean)
                .join(" · ")}
              bio={current.bio}
              goal={current.connectionGoal}
              interests={current.interests}
              hasNext={remaining.length > 1}
              verified={current.verified}
              verificationLabel="Đã xác thực email sinh viên"
              busy={busy}
              onSkip={() => act(current, "skip")}
              onLike={() => act(current, "like")}
              onDetails={() => setDetails(current)}
            />
          ) : (
            resource.data &&
            !resource.loading &&
            !resource.error && (
              <div className="discovery-empty">
                <h2>Bạn đã xem hết hồ sơ phù hợp</h2>
                <p>Thử nới bộ lọc hoặc ghé lại sau khi có thêm hồ sơ mới.</p>
                <div className="discovery-empty-actions">
                  <Button variant="secondary" onClick={() => setFilters(true)}>
                    Điều chỉnh bộ lọc
                  </Button>
                  <Link to="/profile">Xem hồ sơ của tôi</Link>
                </div>
              </div>
            )
          )}
        </div>
        {current && (
          <CandidatePanel person={current} remaining={remaining.length} />
        )}
      </div>
      {filters && resource.data && (
        <CriteriaForm
          values={resource.data.criteria}
          onClose={() => setFilters(false)}
          onSave={() => {
            setFilters(false);
            resource.retry();
          }}
        />
      )}
      {details && (
        <Modal
          title={`Hồ sơ ${details.fullName}`}
          className="profile-detail-modal"
          onClose={() => setDetails(null)}
        >
          <div className="pilot-detail-photo">
            <AssetImage
              id={details.avatarAssetId}
              alt={`Ảnh đại diện ${details.fullName}`}
            />
          </div>
          <div className="detail-sheet-head">
            <div className="detail-name">
              <h2>
                {details.fullName}
                {details.age !== null ? `, ${details.age}` : ""}
              </h2>
              {details.verified && (
                <BadgeCheck
                  size={18}
                  role="img"
                  aria-label="Đã xác thực email sinh viên"
                />
              )}
            </div>
            {detailMeta && <p className="detail-subline">{detailMeta}</p>}
          </div>
          {details.bio && <p className="detail-bio">{details.bio}</p>}
          {(details.connectionGoal || details.interests.length > 0) && (
            <dl className="detail-meta-list">
              {details.connectionGoal && (
                <div className="detail-meta-row">
                  <dt>Mong muốn</dt>
                  <dd>{details.connectionGoal}</dd>
                </div>
              )}
              {details.interests.length > 0 && (
                <div className="detail-meta-row">
                  <dt>Sở thích</dt>
                  <dd>{details.interests.join(" · ")}</dd>
                </div>
              )}
            </dl>
          )}
          <div className="modal-actions detail-decision">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void act(details, "skip")}
            >
              <X size={16} aria-hidden="true" /> Bỏ qua
            </Button>
            <Button disabled={busy} onClick={() => void act(details, "like")}>
              <Heart size={16} fill="currentColor" aria-hidden="true" /> Thích
            </Button>
          </div>
          <div className="pilot-inline-actions detail-safety">
            <Button
              variant="ghost"
              onClick={() => {
                setDetails(null);
                setReport(details);
              }}
            >
              Báo cáo
            </Button>
            {details.avatarAssetId && (
              <Button
                variant="ghost"
                onClick={() => {
                  setDetails(null);
                  setReport({ ...details, reportImage: true });
                }}
              >
                Báo cáo ảnh
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => {
                setError("");
                setDetails(null);
                setBlocking(details);
              }}
            >
              Chặn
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
            Hai bạn sẽ không thấy lại hồ sơ của nhau và không thể tiếp tục nhắn
            tin.
          </p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setBlocking(null)}>
              Hủy
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                void act(blocking, "block");
              }}
            >
              Chặn
            </Button>
          </div>
        </Modal>
      )}
      {report && (
        <ReportDialog
          target={{
            studentId: report.studentId,
            name: report.fullName,
            context:
              report.reportImage && report.avatarAssetId
                ? { type: "IMAGE", id: report.avatarAssetId }
                : { type: "PROFILE", id: report.studentId },
          }}
          onClose={() => setReport(null)}
          onSent={() => {
            setReport(null);
            setNotice("Đã gửi báo cáo.");
          }}
        />
      )}
    </section>
  );
}
