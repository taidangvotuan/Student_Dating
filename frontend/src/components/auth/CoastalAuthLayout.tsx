import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Heart,
  MessageCircle,
} from "lucide-react";
import { useI18n } from "../../i18n";
import { LanguageToggle } from "../LanguageToggle";
import { Brand } from "../ui";
import "./coastal-auth.css";

function CoastalScene() {
  const { t } = useI18n();
  const [motion, setMotion] = useState(false);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    function update() {
      setMotion(!preference.matches);
      if (preference.matches) setPlaying(false);
    }
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);
  return (
    <aside className="coastal-scene" aria-label={t("coastal.sceneAria")}>
      <img
        className="coastal-poster"
        src="/media/coastal-poster.jpg"
        alt={t("coastal.posterAlt")}
      />
      {motion && (
        <video
          className={`coastal-video${playing ? " is-ready" : ""}`}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/media/coastal-poster.jpg"
          aria-hidden="true"
          onPlaying={() => setPlaying(true)}
          onError={() => setPlaying(false)}
        >
          <source
            src="/media/coastal-loop.mp4"
            type="video/mp4"
            onError={() => setPlaying(false)}
          />
        </video>
      )}
      <span className="coastal-scene-label">{t("coastal.sceneLabel")}</span>
      <div className="coastal-cards" aria-hidden="true">
        <div className="coastal-card coastal-profile-card" data-enter="card">
          <div className="coastal-card-top">
            <span>{t("coastal.cardStudentProfile")}</span>
            <Heart size={15} />
          </div>
          <div className="coastal-profile-line">
            <img src="/images/linh.jpg" alt="" />
            <div>
              <strong>{t("coastal.cardNameAge")}</strong>
              <span>{t("coastal.cardMeta")}</span>
            </div>
          </div>
          <div className="coastal-profile-footer">
            <span>{t("coastal.cardFooter")}</span>
            <ArrowUpRight size={16} />
          </div>
        </div>
        <div className="coastal-card coastal-chat-card" data-enter="card">
          <div className="coastal-chat-top">
            <MessageCircle size={17} />
            <strong>{t("coastal.cardChatTitle")}</strong>
          </div>
          <p>{t("coastal.cardChatMsg")}</p>
          <span className="coastal-chat-reply">
            {t("coastal.cardChatReply")}
          </span>
          <div className="coastal-chat-footer">
            <span>{t("coastal.cardChatFooter")}</span>
            <ArrowUpRight size={14} />
          </div>
        </div>
        <div className="coastal-card coastal-interest-card" data-enter="card">
          <div className="coastal-interest-top">
            <span>{t("coastal.cardInterestLabel")}</span>
            <ArrowDownLeft size={16} />
          </div>
          <p>
            {t("coastal.cardInterestLine1")}
            <br />
            <em>{t("coastal.cardInterestLine2")}</em>
          </p>
          <div className="coastal-interest-tags">
            <span>{t("coastal.tagCoffee")}</span>
            <span>{t("coastal.tagMusic")}</span>
            <span>{t("coastal.tagTravel")}</span>
          </div>
        </div>
      </div>
      <div className="coastal-corner">
        {t("coastal.cornerLine1")}
        <br />
        <em>{t("coastal.cornerLine2")}</em>
      </div>
      <span className="coastal-illustration-label">
        {t("coastal.illustrationNote")}
      </span>
    </aside>
  );
}

export function CoastalAuthLayout({ children }: { children?: ReactNode }) {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const welcome = pathname === "/" && !children;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (preference.matches) return;
    const root = ref.current;
    if (!root) return;
    const cards = [
      ...root.querySelectorAll<HTMLElement>('[data-enter="card"]'),
    ];
    const animations = cards.map((node, cardIndex) => {
      const restingTransform = getComputedStyle(node).transform;
      const baseTransform = restingTransform === "none" ? "" : restingTransform;
      const delay = [0, 90, 180][cardIndex] ?? 0;
      const animation = node.animate(
        [
          {
            opacity: 0,
            transform:
              `${baseTransform} translate3d(0, 14px, 0) scale(0.98)`.trim(),
          },
          { opacity: 1, transform: restingTransform },
        ],
        {
          duration: 560,
          delay,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          fill: "backwards",
        },
      );
      void animation.finished.then(() => animation.cancel()).catch(() => {});
      return animation;
    });
    function reduceMotion() {
      if (preference.matches)
        animations.forEach((animation) => animation.cancel());
    }
    preference.addEventListener("change", reduceMotion);
    return () => {
      preference.removeEventListener("change", reduceMotion);
      animations.forEach((animation) => animation.cancel());
    };
  }, []);
  return (
    <div
      className={`coastal-auth ${welcome ? "coastal-welcome" : "coastal-form-page"}`}
      ref={ref}
    >
      <a className="skip-link" href="#auth-content">
        {t("app.skipToMain")}
      </a>
      <CoastalScene />
      <div className="coastal-column">
        <header className="coastal-header" data-enter="header">
          <Link
            to="/"
            className="brand-link"
            aria-label={t("app.brandHomeLabel")}
          >
            <Brand />
          </Link>
          <LanguageToggle />
        </header>
        <main id="auth-content" className="coastal-content">
          <div key={pathname} className="coastal-route-stage">
            {children ?? <Outlet />}
          </div>
        </main>
        <footer className="coastal-footer">{t("coastal.footer")}</footer>
      </div>
    </div>
  );
}

export function WelcomePage({ onDemo }: { onDemo?: () => void }) {
  const { t } = useI18n();
  return (
    <section
      className="coastal-welcome-content"
      aria-labelledby="welcome-title"
    >
      <h1 id="welcome-title">
        <span data-enter="line">{t("welcome.line1")}</span>
        <span data-enter="line">{t("welcome.line2")}</span>
        <em data-enter="line">{t("welcome.line3")}</em>
      </h1>
      <p className="coastal-lede" data-enter="lede">
        {t("welcome.lede")}
      </p>
      <div className="coastal-welcome-actions" data-enter="actions">
        <div className="coastal-welcome-primary">
          <Link className="coastal-cta" to="/register">
            {t("welcome.createAccount")}{" "}
            <span className="coastal-cta-badge" aria-hidden="true">
              <ArrowUpRight size={17} />
            </span>
          </Link>
          <Link className="coastal-signin" to="/login">
            {t("welcome.signIn")}
          </Link>
        </div>
        {onDemo && (
          <button type="button" className="coastal-demo-link" onClick={onDemo}>
            {t("welcome.tryDemo")}
          </button>
        )}
      </div>
    </section>
  );
}
