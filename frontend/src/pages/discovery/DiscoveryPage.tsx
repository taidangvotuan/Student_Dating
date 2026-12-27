import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BadgeCheck, SlidersHorizontal } from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import {
  translateConnectionGoal,
  translateFaculty,
  translateInterest,
  useI18n,
} from "../../i18n";
import { candidateById, defaultPreferences } from "../../mocks/data";
import { discover, interact } from "../../services/discovery";
import {
  ageAt,
  type Candidate,
  type Conversation,
} from "../../services/models";
import { LanguageToggle } from "../../components/LanguageToggle";
import { Button, Modal } from "../../components/ui";
import DiscoveryDeck from "../../components/DiscoveryDeck";
import Filters from "./Filters";
import { DemoNotificationMenu } from "../../components/notifications/DemoNotificationMenu";

export default function DiscoveryPage() {
  const { locale, t } = useI18n();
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
          ? t("discovery.likeSent")
          : kind === "CHAN"
            ? t("discovery.blocked")
            : t("discovery.skipped"),
      );
  }

  const matchedPerson = match ? candidateById(match.participantId) : undefined;

  return (
    <>
      <section className="discovery-screen">
        <header className="discovery-screen-header">
          <h1>{t("discovery.title")}</h1>
          <div className="discovery-header-actions">
            <LanguageToggle />
            <DemoNotificationMenu />
            <Button variant="secondary" onClick={() => setFilters(true)}>
              <SlidersHorizontal size={16} aria-hidden="true" />{" "}
              {t("discovery.filters")}
              {activeFilters > 0 && (
                <span className="filter-count">{activeFilters}</span>
              )}
            </Button>
          </div>
        </header>
        <section
          className="discovery-stage"
          aria-label={t("discovery.suggestedAria")}
        >
          {current ? (
            <DiscoveryDeck
              profileId={current.id}
              name={current.fullName}
              age={ageAt(current.birthDate)}
              photo={
                <img
                  src={current.avatar}
                  alt={t("discovery.portraitAlt", { name: current.fullName })}
                  draggable={false}
                />
              }
              subtitle={`${translateFaculty(current.faculty, locale)} · ${t("common.cohort", { cohort: current.cohort })}`}
              bio={current.bio}
              goal={translateConnectionGoal(current.connectionGoal, locale)}
              interests={current.interests.map((item) =>
                translateInterest(item, locale),
              )}
              hasNext={people.length > 1}
              verified={current.verified}
              verificationLabel={t("common.verifiedBadge")}
              onLike={() => act(current, "THICH")}
              onSkip={() => act(current, "BO_QUA")}
              onDetails={() => setDetails(current)}
            />
          ) : (
            <div className="discovery-empty">
              <h2>{t("discovery.emptyTitle")}</h2>
              <p>{t("discovery.emptyDesc")}</p>
              <div className="discovery-empty-actions">
                <Button variant="secondary" onClick={() => setFilters(true)}>
                  {t("discovery.adjustFilters")}
                </Button>
              </div>
            </div>
          )}
        </section>
      </section>
      {filters && <Filters onClose={() => setFilters(false)} />}
      {details && (
        <Modal
          title={t("discovery.profileTitle", { name: details.fullName })}
          onClose={() => setDetails(null)}
          className="profile-detail-modal"
        >
          <img
            className="detail-photo"
            src={details.avatar}
            alt={t("discovery.portraitAlt", { name: details.fullName })}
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
                  aria-label={t("common.verifiedBadge")}
                />
              )}
            </div>
            <p className="detail-subline">
              {translateFaculty(details.faculty, locale)} ·{" "}
              {t("common.cohort", { cohort: details.cohort })}
            </p>
          </div>
          <p className="detail-bio">{details.bio}</p>
          <dl className="detail-meta-list">
            <div className="detail-meta-row">
              <dt>{t("discovery.goalLabel")}</dt>
              <dd>{translateConnectionGoal(details.connectionGoal, locale)}</dd>
            </div>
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
          <div className="modal-actions">
            <Button
              variant="secondary"
              onClick={() => {
                setBlocking(details);
                setDetails(null);
              }}
            >
              {t("discovery.blockTooltip")}
            </Button>
            <Button onClick={() => act(details, "THICH")}>
              {t("demo.likeShort", {
                name: details.fullName.split(" ").at(-1) ?? details.fullName,
              })}
            </Button>
          </div>
        </Modal>
      )}
      {blocking && (
        <Modal
          title={t("discovery.blockTitle", { name: blocking.fullName })}
          onClose={() => setBlocking(null)}
        >
          <p>{t("demo.blockModalDesc")}</p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setBlocking(null)}>
              {t("demo.blockKeep")}
            </Button>
            <Button variant="danger" onClick={() => act(blocking, "CHAN")}>
              {t("discovery.blockConfirm")}
            </Button>
          </div>
        </Modal>
      )}
      {match && matchedPerson && (
        <Modal
          title={t("demo.newConnectionModalTitle")}
          onClose={() => setMatch(null)}
          className="match-modal"
        >
          <div className="match-portraits">
            <img src={state.profile.avatar} alt={t("demo.yourAvatarAlt")} />
            <img
              src={matchedPerson.avatar}
              alt={t("discovery.portraitAlt", { name: matchedPerson.fullName })}
            />
          </div>
          <h3>
            {t("demo.matchedWith", {
              name: matchedPerson.fullName.split(" ").slice(-2).join(" "),
            })}
          </h3>
          <p>
            {t("demo.sendShortGreeting", {
              name:
                matchedPerson.fullName.split(" ").at(-1) ??
                matchedPerson.fullName,
            })}
          </p>
          <div className="match-modal-actions">
            <Button
              className="full-width"
              onClick={() => navigate(`/chat/${match.id}`)}
            >
              {t("discovery.startChat")}
            </Button>
            <Button
              variant="ghost"
              className="full-width"
              onClick={() => setMatch(null)}
            >
              {t("discovery.keepDiscovering")}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
