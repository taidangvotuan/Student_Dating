import { BadgeCheck, MoreHorizontal } from "lucide-react";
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
  return (
    <article className="discovery-card">
      <div className="candidate-photo">
        <img src={person.avatar} alt={`Ảnh chân dung ${person.fullName}`} />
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
                  aria-label="Đã xác minh email sinh viên"
                />
              )}
            </h2>
            <p className="candidate-meta">
              {person.faculty} · Khóa {person.cohort}
            </p>
          </div>
          <Button
            variant="ghost"
            aria-label={`Chặn ${person.fullName}`}
            title="Chặn hồ sơ"
            onClick={onBlock}
          >
            <MoreHorizontal size={19} />
          </Button>
        </div>
        <p className="candidate-bio">{person.bio}</p>
        {person.interests.length > 0 && (
          <p className="candidate-interests">{person.interests.join(" · ")}</p>
        )}
        <div className="candidate-footer">
          <span className="candidate-goal">{person.connectionGoal}</span>
          <Button variant="secondary" onClick={onDetails}>
            Xem hồ sơ
          </Button>
        </div>
      </div>
    </article>
  );
}
