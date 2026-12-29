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
import { LanguageToggle } from "../components/LanguageToggle";
import { Button, Field, Modal, SelectField } from "../components/ui";
import {
  translateConnectionGoal,
  translateFaculty,
  translateGender,
  translateInterest,
  useI18n,
} from "../i18n";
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
import { StudyField } from "./StudyField";
import { usePilot } from "./PilotProvider";
import { ReportDialog } from "./ReportDialog";
import { useResource } from "./useResource";
import { AssetImage } from "./AssetImage";
import { getHeldLikeHint, getHeldLikeLink } from "./like-reply";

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
  const { locale, t } = useI18n();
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
      return setError(t("discovery.maxAgeError"));
    setBusy(true);
    setError("");
    try {
      await request("/discovery/criteria", criteriaResponse, {
        method: "PUT",
        body: { ...draft, verifiedOnly: true },
      });
      onSave();
    } catch (err) {
      setError(errorText(err, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={t("discovery.filterModalTitle")} onClose={onClose}>
      <form className="pilot-form" onSubmit={submit}>
        <div className="form-grid">
          <Field
            label={t("discovery.minAge")}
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
            label={t("discovery.maxAge")}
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
          label={t("discovery.preferredGender")}
          value={draft.preferredGender ?? ""}
          onChange={(event) =>
            setDraft({ ...draft, preferredGender: event.target.value || null })
          }
        >
          <option value="">{t("common.all")}</option>
          <option value="Nam">{translateGender("Nam", locale)}</option>
          <option value="Nữ">{translateGender("Nữ", locale)}</option>
          <option value="Khác">{translateGender("Khác", locale)}</option>
        </SelectField>
        <div className="form-grid">
          <StudyField
            kind="faculty"
            label={t("discovery.preferredFaculty")}
            value={draft.preferredFaculty ?? ""}
            onChange={(event) =>
              setDraft({
                ...draft,
                preferredFaculty: event.target.value.trimStart() || null,
              })
            }
            hint={t("discovery.facultyHint")}
          />
          <StudyField
            kind="cohort"
            label={t("discovery.preferredCohort")}
            hint={t("discovery.cohortHint")}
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
          <legend>{t("discovery.interestsFilter")}</legend>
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
              {translateInterest(item.name, locale)}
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
            {t("common.reset")}
          </Button>
          <Button type="submit" disabled={busy}>
            {t("common.apply")}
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
  const { locale, t } = useI18n();
  const study = [
    person.schoolDomain,
    person.faculty && translateFaculty(person.faculty, locale),
    person.cohort && t("common.cohort", { cohort: person.cohort }),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <aside
      className="discovery-panel"
      aria-label={t("discovery.profileTitle", { name: person.fullName })}
    >
      <section className="discovery-panel-card">
        <h2>{t("discovery.aboutPerson", { name: person.fullName })}</h2>
        <dl className="discovery-facts">
          {study && (
            <div>
              <dt>
                <GraduationCap size={16} aria-hidden="true" />{" "}
                {t("discovery.studyLabel")}
              </dt>
              <dd>{study}</dd>
            </div>
          )}
          {person.connectionGoal && (
            <div>
              <dt>
                <Target size={16} aria-hidden="true" />{" "}
                {t("discovery.goalLabel")}
              </dt>
              <dd>{translateConnectionGoal(person.connectionGoal, locale)}</dd>
            </div>
          )}
          {person.verified && (
            <div>
              <dt>
                <BadgeCheck size={16} aria-hidden="true" />{" "}
                {t("discovery.verifiedLabel")}
              </dt>
              <dd>{t("discovery.verifiedStudentEmail")}</dd>
            </div>
          )}
        </dl>
        {person.interests.length > 0 && (
          <div className="discovery-panel-interests">
            <h3>
              <Sparkles size={16} aria-hidden="true" /> {t("common.interests")}
            </h3>
            <ul>
              {person.interests.map((item) => (
                <li key={item}>{translateInterest(item, locale)}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
      <section className="discovery-panel-card">
        <h2>{t("discovery.howMatchingWorks")}</h2>
        <ol className="discovery-steps">
          <li>
            <Heart size={16} aria-hidden="true" />
            <span>
              <strong>{t("common.like")}</strong> · {t("discovery.likeSent")}
            </span>
          </li>
          <li>
            <Users size={16} aria-hidden="true" />
            <span>
              <strong>{t("likes.tabMatched")}</strong> · {t("likes.subtitle")}
            </span>
          </li>
          <li>
            <MessageCircle size={16} aria-hidden="true" />
            <span>
              <strong>{t("nav.chat")}</strong> · {t("discovery.startChat")}
            </span>
          </li>
        </ol>
        <p className="discovery-panel-note">
          {t("discovery.remainingCount", { remaining })}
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
  const { locale, t } = useI18n();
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
  const heldLikeLink = getHeldLikeLink(locale);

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
            ? t("discovery.likedPersonHeld", {
                name: person.fullName,
                hint: getHeldLikeHint(locale),
              })
            : t("discovery.likedPerson", { name: person.fullName })
          : action === "block"
            ? t("discovery.blocked")
            : action === "unskip"
              ? t("discovery.restoredPerson", { name: person.fullName })
              : t("discovery.skipped"),
      );
      resource.retry();
      refresh();
    } catch (err) {
      setError(errorText(err, locale));
    } finally {
      actionPending.current = false;
      setBusy(false);
    }
  }

  const detailMeta = details
    ? [
        details.schoolDomain,
        details.faculty && translateFaculty(details.faculty, locale),
        details.cohort && t("common.cohort", { cohort: details.cohort }),
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <section
      className="discovery-screen"
      aria-labelledby="pilot-discovery-title"
    >
      <header className="discovery-screen-header">
        <h1 id="pilot-discovery-title">{t("discovery.title")}</h1>
        <div className="discovery-header-actions">
          <LanguageToggle />
          {notificationControl}
          <Button
            variant="secondary"
            disabled={!resource.data}
            onClick={() => setFilters(true)}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />{" "}
            {t("discovery.filters")}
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
                aria-label={t("discovery.undoSkipAria", {
                  name: lastSkipped.fullName,
                })}
                onClick={() => void act(lastSkipped, "unskip")}
              >
                {t("common.undo")}
              </Button>
              <Link to="/likes?tab=skipped">
                {t("discovery.viewSkippedLink")}
              </Link>
            </span>
          )}
          {heldLike && (
            <span className="discovery-feedback-actions">
              <Link to={heldLikeLink.to}>{heldLikeLink.label}</Link>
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
                  alt={t("discovery.avatarAlt", { name: current.fullName })}
                />
              }
              subtitle={[
                current.schoolDomain,
                current.faculty && translateFaculty(current.faculty, locale),
                current.cohort &&
                  t("common.cohort", { cohort: current.cohort }),
              ]
                .filter(Boolean)
                .join(" · ")}
              bio={current.bio}
              goal={translateConnectionGoal(current.connectionGoal, locale)}
              interests={current.interests.map((item) =>
                translateInterest(item, locale),
              )}
              hasNext={remaining.length > 1}
              verified={current.verified}
              verificationLabel={t("discovery.verifiedStudentEmail")}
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
                <h2>{t("discovery.emptyTitle")}</h2>
                <p>{t("discovery.emptyDesc")}</p>
                <div className="discovery-empty-actions">
                  <Button variant="secondary" onClick={() => setFilters(true)}>
                    {t("discovery.adjustFilters")}
                  </Button>
                  <Link to="/profile">{t("discovery.viewMyProfile")}</Link>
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
          title={t("discovery.profileTitle", { name: details.fullName })}
          className="profile-detail-modal"
          onClose={() => setDetails(null)}
        >
          <div className="pilot-detail-photo">
            <AssetImage
              id={details.avatarAssetId}
              alt={t("discovery.avatarAlt", { name: details.fullName })}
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
                  aria-label={t("discovery.verifiedStudentEmail")}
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
                  <dt>{t("common.connectionGoal")}</dt>
                  <dd>
                    {translateConnectionGoal(details.connectionGoal, locale)}
                  </dd>
                </div>
              )}
              {details.interests.length > 0 && (
                <div className="detail-meta-row">
                  <dt>{t("common.interests")}</dt>
                  <dd>
                    {details.interests
                      .map((item) => translateInterest(item, locale))
                      .join(" · ")}
                  </dd>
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
              <X size={16} aria-hidden="true" /> {t("common.skip")}
            </Button>
            <Button disabled={busy} onClick={() => void act(details, "like")}>
              <Heart size={16} fill="currentColor" aria-hidden="true" />{" "}
              {t("common.like")}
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
              {t("common.report")}
            </Button>
            {details.avatarAssetId && (
              <Button
                variant="ghost"
                onClick={() => {
                  setDetails(null);
                  setReport({ ...details, reportImage: true });
                }}
              >
                {t("discovery.reportPhoto")}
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
              {t("common.block")}
            </Button>
          </div>
        </Modal>
      )}
      {blocking && (
        <Modal
          title={t("discovery.blockTitle", { name: blocking.fullName })}
          onClose={() => setBlocking(null)}
        >
          <p>{t("discovery.blockConfirmDesc")}</p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setBlocking(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                void act(blocking, "block");
              }}
            >
              {t("common.block")}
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
            setNotice(t("discovery.reportSent"));
          }}
        />
      )}
    </section>
  );
}
