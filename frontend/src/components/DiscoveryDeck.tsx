import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react";
import { BadgeCheck, Heart, X } from "lucide-react";
import { useI18n } from "../i18n";
import "./discovery-deck.css";

type Direction = "like" | "skip";
type Drag = {
  profileId: string;
  pointerId: number;
  x: number;
  y: number;
  width: number;
};

type ExitingCard = {
  id: number;
  fromProfileId: string;
  direction: Direction;
  startX: number;
  name: string;
  age?: number | null;
  photo: ReactNode;
  metaLine: string;
  bio?: string | null;
  interests: string[];
  verified?: boolean;
  badge?: string;
};

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

export default function DiscoveryDeck({
  profileId,
  name,
  age,
  photo,
  subtitle,
  bio,
  goal,
  interests = [],
  verified,
  verificationLabel = "Đã xác minh",
  badge,
  hasNext = true,
  busy = false,
  onLike,
  onSkip,
  onDetails,
}: {
  profileId: string;
  name: string;
  age?: number | null;
  photo: ReactNode;
  subtitle?: string;
  bio?: string | null;
  goal?: string | null;
  interests?: string[];
  verified?: boolean;
  verificationLabel?: string;
  badge?: string;
  hasNext?: boolean;
  busy?: boolean;
  onLike: () => void | Promise<void>;
  onSkip: () => void | Promise<void>;
  onDetails: () => void;
}) {
  const drag = useRef<Drag | null>(null);
  const submitting = useRef(false);
  const exitTimer = useRef<number | null>(null);
  const [position, setPosition] = useState({ profileId, x: 0 });
  const offset = position.profileId === profileId ? position.x : 0;
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState(false);
  const [exiting, setExiting] = useState<ExitingCard | null>(null);
  const disabled = busy || pending;
  const metaLine = [subtitle, goal].filter(Boolean).join(" · ");

  useEffect(() => {
    return () => {
      if (exitTimer.current !== null) window.clearTimeout(exitTimer.current);
    };
  }, []);

  async function choose(direction: Direction, releaseX = 0) {
    if (busy || submitting.current) return;
    submitting.current = true;
    setPending(true);
    const animate = !prefersReducedMotion();
    const snapshotId = Date.now();
    const snapshotProfileId = profileId;
    if (animate) {
      if (exitTimer.current !== null) window.clearTimeout(exitTimer.current);
      setExiting({
        id: snapshotId,
        fromProfileId: snapshotProfileId,
        direction,
        startX: releaseX,
        name,
        age,
        photo,
        metaLine,
        bio,
        interests,
        verified,
        badge,
      });
    }
    try {
      await (direction === "like" ? onLike() : onSkip());
      if (animate) {
        exitTimer.current = window.setTimeout(() => {
          setExiting((current) =>
            current?.id === snapshotId ? null : current,
          );
        }, 340);
      }
    } catch {
      setExiting((current) => (current?.id === snapshotId ? null : current));
    } finally {
      submitting.current = false;
      setPending(false);
      setPosition((pos) =>
        pos.profileId === snapshotProfileId
          ? { profileId: snapshotProfileId, x: 0 }
          : pos,
      );
    }
  }

  function startDrag(event: PointerEvent<HTMLElement>) {
    if (
      disabled ||
      submitting.current ||
      !event.isPrimary ||
      event.button !== 0
    )
      return;
    drag.current = {
      profileId,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      width: event.currentTarget.getBoundingClientRect().width,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    if (start.profileId !== profileId) return resetDrag(event);
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    // A vertical gesture belongs to scrolling, never to a like or skip.
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
      resetDrag(event);
      return;
    }
    setPosition({
      profileId,
      x: Math.max(-start.width, Math.min(start.width, dx)),
    });
  }

  function resetDrag(event: PointerEvent<HTMLElement>) {
    drag.current = null;
    setDragging(false);
    setPosition({ profileId, x: 0 });
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function finishDrag(event: PointerEvent<HTMLElement>) {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    if (start.profileId !== profileId) return resetDrag(event);
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const clampedX = Math.max(-start.width, Math.min(start.width, dx));
    const threshold = Math.min(120, Math.max(80, start.width * 0.28));
    resetDrag(event);
    if (Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy) * 1.2)
      void choose(dx > 0 ? "like" : "skip", clampedX);
  }

  const { t } = useI18n();
  const activeExit =
    exiting && exiting.fromProfileId !== profileId ? exiting : null;
  const dragProgress = Math.min(Math.abs(offset) / 95, 1);
  const liftY = -Math.min(Math.abs(offset) * 0.035, 7);

  return (
    <div className="discovery-deck" aria-busy={disabled}>
      <span className="sr-only" role="status">
        {t("discovery.profileTitle", { name })}
        {age != null ? `, ${age}` : ""}
      </span>
      <div className="swipe-card-space">
        {hasNext && <div className="swipe-card-backplate" aria-hidden="true" />}
        <article
          key={profileId}
          className={`swipe-card${dragging ? " is-dragging" : ""}${activeExit && !dragging && offset === 0 ? " is-entering" : ""}`}
          aria-label={t("discovery.profileTitle", { name })}
          style={{
            transform: `translate3d(${offset}px, ${liftY}px, 0) rotate(${offset * 0.038}deg)`,
          }}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={finishDrag}
          onPointerCancel={resetDrag}
          onLostPointerCapture={resetDrag}
          onDragStart={(event) => event.preventDefault()}
        >
          <div className="swipe-photo">
            {photo}
            {badge && <span className="swipe-card-badge">{badge}</span>}
            <span
              className={`swipe-verdict ${offset >= 0 ? "is-like" : "is-skip"}`}
              style={{
                opacity: dragProgress,
                transform: `scale(${0.92 + dragProgress * 0.08})`,
              }}
              aria-hidden="true"
            >
              {offset >= 0 ? t("common.like") : t("common.skip")}
            </span>
          </div>
          <div className="swipe-card-info">
            <div className="swipe-card-header">
              <h2>
                {name}
                {age != null && <span className="swipe-age">, {age}</span>}
                {verified && (
                  <span
                    className="swipe-verified"
                    role="img"
                    aria-label={verificationLabel}
                    title={verificationLabel}
                  >
                    <BadgeCheck size={18} aria-hidden="true" />
                  </span>
                )}
              </h2>
              {metaLine && <p className="swipe-subtitle">{metaLine}</p>}
            </div>
            {bio && <p className="swipe-bio">{bio}</p>}
            {interests.length > 0 && (
              <ul
                className="swipe-interests"
                aria-label={t("common.interests")}
              >
                {interests.slice(0, 4).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </div>
        </article>
        {activeExit && (
          <div
            key={activeExit.id}
            className={`swipe-exit-ghost is-${activeExit.direction}`}
            aria-hidden="true"
            style={
              {
                "--exit-start-x": `${activeExit.startX}px`,
                "--exit-start-y": `${-Math.min(Math.abs(activeExit.startX) * 0.035, 7)}px`,
                "--exit-start-rot": `${activeExit.startX * 0.038}deg`,
              } as CSSProperties
            }
          >
            <div className="swipe-photo">
              {activeExit.photo}
              {activeExit.badge && (
                <span className="swipe-card-badge">{activeExit.badge}</span>
              )}
              <span
                className={`swipe-verdict is-${activeExit.direction}`}
                style={{ opacity: 0.96 }}
              >
                {activeExit.direction === "like"
                  ? t("common.like")
                  : t("common.skip")}
              </span>
            </div>
            <div className="swipe-card-info">
              <div className="swipe-card-header">
                <div className="swipe-ghost-title">
                  {activeExit.name}
                  {activeExit.age != null && (
                    <span className="swipe-age">, {activeExit.age}</span>
                  )}
                </div>
                {activeExit.metaLine && (
                  <p className="swipe-subtitle">{activeExit.metaLine}</p>
                )}
              </div>
              {activeExit.bio && <p className="swipe-bio">{activeExit.bio}</p>}
              {activeExit.interests.length > 0 && (
                <ul className="swipe-interests">
                  {activeExit.interests.slice(0, 4).map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="swipe-actions">
        <button
          type="button"
          className="swipe-action swipe-action-skip"
          disabled={disabled}
          aria-label={`${t("common.skip")} ${name}`}
          onClick={() => void choose("skip")}
        >
          <X size={18} strokeWidth={2} aria-hidden="true" />
          <span>{t("common.skip")}</span>
        </button>
        <button
          type="button"
          className="swipe-action swipe-action-info"
          disabled={disabled}
          aria-label={t("discovery.viewProfileAria", { name })}
          onClick={onDetails}
        >
          <span>{t("discovery.viewProfile")}</span>
        </button>
        <button
          type="button"
          className="swipe-action swipe-action-like"
          disabled={disabled}
          aria-label={`${t("common.like")} ${name}`}
          onClick={() => void choose("like")}
        >
          <Heart size={17} fill="currentColor" aria-hidden="true" />
          <span>{t("common.like")}</span>
        </button>
      </div>
    </div>
  );
}
