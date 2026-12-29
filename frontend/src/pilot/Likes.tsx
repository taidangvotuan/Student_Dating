import { useCallback, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BadgeCheck } from "lucide-react";
import { Button, Modal } from "../components/ui";
import {
  translateConnectionGoal,
  translateFaculty,
  translateInterest,
  useI18n,
} from "../i18n";
import {
  acknowledgement,
  errorText,
  likeResponse,
  type Candidate,
} from "./api";
import { getHeldLikeHint, getHeldLikeLink } from "./like-reply";
import { AssetImage } from "./AssetImage";
import { LoadFeedback } from "./Feedback";
import { usePilot } from "./PilotProvider";
import { likedProfilesResponse } from "./likes-api";
import { useResource } from "./useResource";
import "./likes.css";

type LikesTab = "received" | "sent" | "skipped";
type LikesAction = "like" | "skip" | "unskip";

const tabs = ["received", "sent", "skipped"] as const;

const tabPaths: Record<LikesTab, string> = {
  received: "/interactions/likes/received",
  sent: "/interactions/likes",
  skipped: "/interactions/skips",
};

function readTab(value: string | null): LikesTab {
  return value === "received" || value === "skipped" ? value : "sent";
}

export function Likes() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const tab = readTab(params.get("tab"));

  const tabMeta = {
    received: {
      label: t("likes.tabLikedYou"),
      description: t("likes.emptyReceivedDesc"),
    },
    sent: {
      label: t("likes.tabSentExact"),
      description: t("likes.emptySentDesc"),
    },
    skipped: {
      label: t("likes.tabSkippedExact"),
      description: t("likes.emptySkippedDesc"),
    },
  };

  return (
    <div className="pilot-likes-screen">
      <header className="pilot-likes-header">
        <div>
          <h1>{t("likes.title")}</h1>
          <p>{tabMeta[tab].description}</p>
        </div>
      </header>
      <nav className="pilot-likes-tabs" aria-label={t("likes.title")}>
        {tabs.map((key) => (
          <button
            key={key}
            type="button"
            className="pilot-likes-tab"
            aria-current={tab === key ? "page" : undefined}
            onClick={() => setParams(key === "sent" ? {} : { tab: key })}
          >
            {tabMeta[key].label}
          </button>
        ))}
      </nav>
      <LikesList key={tab} tab={tab} />
    </div>
  );
}

function LikesList({ tab }: { tab: LikesTab }) {
  const { locale, t } = useI18n();
  const { request, revision, refresh } = usePilot();
  const pathBase = tabPaths[tab];
  const heldLikeLink = getHeldLikeLink(locale);
  const copy = {
    received: {
      listLabel: t("likes.listAriaReceived"),
      dialogTitle: t("likes.listAriaReceived"),
      status: t("likes.tabReceived"),
      emptyTitle: t("likes.emptyReceivedTitle"),
      emptyText: t("likes.emptyReceivedDesc"),
    },
    sent: {
      listLabel: t("likes.listAriaSent"),
      dialogTitle: t("likes.listAriaSent"),
      status: t("likes.tabSent"),
      emptyTitle: t("likes.emptySentTitle"),
      emptyText: t("likes.emptySentDesc"),
    },
    skipped: {
      listLabel: t("likes.listAriaSkipped"),
      dialogTitle: t("likes.listAriaSkipped"),
      status: t("likes.tabSkipped"),
      emptyTitle: t("likes.emptySkippedTitle"),
      emptyText: t("likes.emptySkippedDesc"),
    },
  }[tab];

  const [cursor, setCursor] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState("");
  const [answered, setAnswered] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "danger";
    text: string;
    undo?: Candidate;
    held?: boolean;
  } | null>(null);
  const load = useCallback(
    (signal: AbortSignal) =>
      request(
        `${pathBase}?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        likedProfilesResponse,
        { signal },
      ),
    [request, cursor, pathBase],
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
      setFeedback({ tone: "danger", text: errorText(err, locale) });
    } finally {
      setBusy("");
    }
  }

  function successText(person: Candidate, action: LikesAction, held: boolean) {
    if (action === "skip")
      return t("likes.skipSuccess", { name: person.fullName });
    if (action === "unskip")
      return t("likes.willAppearAgain", { name: person.fullName });
    if (held)
      return t("likes.likeBackHeld", {
        name: person.fullName,
        hint: getHeldLikeHint(locale),
      });
    return tab === "received"
      ? t("likes.likeBackSuccess", { name: person.fullName })
      : t("discovery.likedPerson", { name: person.fullName });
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
        text: t("likes.undoneBackToList", { name: person.fullName }),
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
            aria-label={t("likes.returnToDiscoverAria", {
              name: person.fullName,
            })}
            onClick={() => respond(person, "unskip")}
          >
            {t("likes.returnToDiscover")}
          </Button>
          <Button
            disabled={!!busy}
            aria-label={`${t("common.like")} ${person.fullName}`}
            onClick={() => respond(person, "like")}
          >
            {t("common.like")}
          </Button>
        </>
      );
    return (
      <>
        <Button
          variant="secondary"
          disabled={!!busy}
          aria-label={`${t("common.skip")} ${person.fullName}`}
          onClick={() => respond(person, "skip")}
        >
          {t("common.skip")}
        </Button>
        <Button
          disabled={!!busy}
          aria-label={`${t("common.likeBack")} ${person.fullName}`}
          onClick={() => respond(person, "like")}
        >
          {t("common.likeBack")}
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
              aria-label={t("discovery.undoSkipAria", {
                name: feedback.undo.fullName,
              })}
              onClick={() => undoSkip(feedback.undo!)}
            >
              {t("likes.returnToDiscover")}
            </Button>
          )}
          {feedback.held && (
            <Link to={heldLikeLink.to}>{heldLikeLink.label}</Link>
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
                  person.schoolDomain,
                  person.faculty && translateFaculty(person.faculty, locale),
                  person.cohort &&
                    t("common.cohort", { cohort: person.cohort }),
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
                          alt={t("discovery.avatarAlt", {
                            name: person.fullName,
                          })}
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
                              aria-label={t("discovery.verifiedStudentEmail")}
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
                          aria-label={t("discovery.viewProfileAria", {
                            name: person.fullName,
                          })}
                          onClick={() => setSelectedId(person.studentId)}
                        >
                          {t("discovery.viewProfile")}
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
              <h2>{cursor ? t("likes.listEndTitle") : copy.emptyTitle}</h2>
              <p>{cursor ? t("likes.listEndDesc") : copy.emptyText}</p>
              <Link className="button button-primary" to="/discover">
                {t("likes.discoverNow")}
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
                  {t("likes.backToStart")}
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
                  {t("common.nextPage")}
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
              {(selected.schoolDomain ||
                selected.faculty ||
                selected.cohort) && (
                <p className="pilot-liked-detail-subline">
                  {[
                    selected.schoolDomain,
                    selected.faculty &&
                      translateFaculty(selected.faculty, locale),
                    selected.cohort &&
                      t("common.cohort", { cohort: selected.cohort }),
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
                    <dt>{t("common.connectionGoal")}</dt>
                    <dd>
                      {translateConnectionGoal(selected.connectionGoal, locale)}
                    </dd>
                  </div>
                )}
                {selected.interests.length > 0 && (
                  <div className="pilot-liked-detail-row">
                    <dt>{t("common.interests")}</dt>
                    <dd>
                      {selected.interests
                        .map((item) => translateInterest(item, locale))
                        .join(" · ")}
                    </dd>
                  </div>
                )}
              </dl>
            )}
            <div className="pilot-liked-detail-actions">
              {tab !== "sent" ? (
                responseActions(selected)
              ) : (
                <Button variant="secondary" onClick={() => setSelectedId("")}>
                  {t("likes.closeProfile")}
                </Button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
