import { BadgeCheck, MoreHorizontal } from "lucide-react";
import {
  translateConnectionGoal,
  translateFaculty,
  translateInterest,
  useI18n,
} from "../i18n";
import { ageAt, type Candidate } from "../services/models";
import { Button } from "./ui";
import "./discovery-deck.css";

export default function ProfileCard({
  person,
  onDetails,
  onBlock,
}: {
  person: Candidate;
  onDetails: () => void;
  onBlock: () => void;
}) {
  const { locale, t } = useI18n();
  return (
    <article className="discovery-card">
      <div className="candidate-photo">
        <img
          src={person.avatar}
          alt={t("discovery.portraitAlt", { name: person.fullName })}
        />
      </div>
      <div className="candidate-info">
        <div className="candidate-top">
          <div>
            <h2>
              {person.fullName}, {ageAt(person.birthDate)}
              {person.verified && (
                <BadgeCheck
                  size={17}
                  role="img"
                  className="candidate-verified-icon"
                  aria-label={t("common.verifiedBadge")}
                />
              )}
            </h2>
            <p className="candidate-meta">
              {translateFaculty(person.faculty, locale)} ·{" "}
              {t("common.cohort", { cohort: person.cohort })}
            </p>
          </div>
          <Button
            variant="ghost"
            aria-label={t("discovery.blockAria", { name: person.fullName })}
            title={t("discovery.blockTooltip")}
            onClick={onBlock}
          >
            <MoreHorizontal size={19} />
          </Button>
        </div>
        <p className="candidate-bio">{person.bio}</p>
        {person.interests.length > 0 && (
          <p className="candidate-interests">
            {person.interests
              .map((item) => translateInterest(item, locale))
              .join(" · ")}
          </p>
        )}
        <div className="candidate-footer">
          <span className="candidate-goal">
            {translateConnectionGoal(person.connectionGoal, locale)}
          </span>
          <Button variant="secondary" onClick={onDetails}>
            {t("discovery.viewProfile")}
          </Button>
        </div>
      </div>
    </article>
  );
}
