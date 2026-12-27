import { useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck } from "lucide-react";
import { useDemo } from "../../app/DemoProvider";
import {
  translateConnectionGoal,
  translateFaculty,
  translateInterest,
  useI18n,
} from "../../i18n";
import { Modal } from "../../components/ui";
import { likedProfiles } from "../../services/likes";
import { ageAt } from "../../services/models";
import "./likes.css";

export default function LikesPage() {
  const { locale, t } = useI18n();
  const { state } = useDemo();
  const [selectedId, setSelectedId] = useState("");
  const items = likedProfiles(state);
  const selected = items.find(({ person }) => person.id === selectedId);

  return (
    <section className="likes-screen">
      <header className="likes-header">
        <div className="likes-header-copy">
          <h1>{t("likes.titleDemo")}</h1>
          <p>
            {items.length > 0
              ? t("demo.likesSentDesc")
              : t("demo.likesEmptyDesc")}
          </p>
        </div>
        {items.length > 0 && (
          <span className="likes-count">
            {t("demo.likesCount", { count: items.length })}
          </span>
        )}
      </header>
      {items.length ? (
        <ul className="liked-gallery" aria-label={t("likes.listAriaSent")}>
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
                    alt={t("discovery.portraitAlt", { name: person.fullName })}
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
                        aria-label={t("common.verifiedBadge")}
                      />
                    )}
                  </div>
                  <p className="liked-folio-meta">
                    {translateFaculty(person.faculty, locale)} ·{" "}
                    {t("common.cohort", { cohort: person.cohort })}
                  </p>
                  <p className="liked-folio-bio">{person.bio}</p>
                </div>
                <div className="liked-folio-footer">
                  {conversationId ? (
                    <>
                      <span className="liked-folio-status is-connected">
                        <span className="liked-folio-dot" aria-hidden="true" />
                        {t("demo.connected")}
                      </span>
                      <div className="liked-folio-actions">
                        <button
                          className="liked-folio-trigger"
                          type="button"
                          aria-label={t("discovery.viewProfileAria", {
                            name: person.fullName,
                          })}
                          onClick={() => setSelectedId(person.id)}
                        >
                          {t("discovery.viewProfile")}
                        </button>
                        <Link
                          className="button button-secondary liked-folio-chat"
                          to={`/chat/${conversationId}`}
                        >
                          {t("nav.chat")}
                        </Link>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="liked-folio-status">
                        <span className="liked-folio-dot" aria-hidden="true" />
                        {t("demo.awaitingReply")}
                      </span>
                      <button
                        className="liked-folio-trigger"
                        type="button"
                        aria-label={t("discovery.viewProfileAria", {
                          name: person.fullName,
                        })}
                        onClick={() => setSelectedId(person.id)}
                      >
                        {t("discovery.viewProfile")}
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
          <h2>{t("demo.noLikesTitle")}</h2>
          <p>{t("demo.noLikesDesc")}</p>
          <Link className="button button-primary" to="/discover">
            {t("likes.discoverNow")}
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
            alt={t("discovery.portraitAlt", { name: selected.person.fullName })}
          />
          <p className="liked-detail-subline">
            {translateFaculty(selected.person.faculty, locale)} ·{" "}
            {t("common.cohort", { cohort: selected.person.cohort })}
            {selected.person.verified ? ` · ${t("common.verifiedBadge")}` : ""}
          </p>
          <p className="liked-detail-bio">{selected.person.bio}</p>
          <dl className="liked-detail-meta">
            <div className="liked-detail-row">
              <dt>{t("discovery.goalLabel")}</dt>
              <dd>
                {translateConnectionGoal(
                  selected.person.connectionGoal,
                  locale,
                )}
              </dd>
            </div>
            {selected.person.interests.length > 0 && (
              <div className="liked-detail-row">
                <dt>{t("common.interests")}</dt>
                <dd>
                  {selected.person.interests
                    .map((item) => translateInterest(item, locale))
                    .join(" · ")}
                </dd>
              </div>
            )}
          </dl>
          {selected.conversationId && (
            <div className="liked-detail-actions">
              <Link
                className="button button-primary"
                to={`/chat/${selected.conversationId}`}
              >
                {t("demo.openConversation")}
              </Link>
            </div>
          )}
        </Modal>
      )}
    </section>
  );
}
