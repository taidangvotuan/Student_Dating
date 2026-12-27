import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Heart,
  Compass,
  LogOut,
  MessageCircle,
  RotateCcw,
  UserRound,
} from "lucide-react";
import { useState } from "react";
import { useDemo } from "../../app/DemoProvider";
import { useI18n } from "../../i18n";
import { createInitialState } from "../../mocks/data";
import { LanguageToggle } from "../LanguageToggle";
import { Brand, Button, Modal } from "../ui";
import { DemoNotificationMenu } from "../notifications/DemoNotificationMenu";
import "./discovery-shell.css";

export default function Shell() {
  const { t } = useI18n();
  const { state, update, notice, storageWarning } = useDemo();
  const [reset, setReset] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isDiscover = pathname.startsWith("/discover");
  const routeViewKey = pathname.split("/")[1] || "discover";
  const chatUnread = state.conversations.reduce(
    (sum, item) => sum + (item.hidden ? 0 : item.unreadCount),
    0,
  );
  const links = [
    { to: "/discover", label: t("nav.discover"), Icon: Compass },
    { to: "/likes", label: t("nav.likesDemo"), Icon: Heart },
    { to: "/chat", label: t("nav.chat"), Icon: MessageCircle },
    { to: "/profile", label: t("nav.profile"), Icon: UserRound },
  ];

  return (
    <div
      className={`app-shell coastal-shell demo-shell ${isDiscover ? "discovery-shell" : ""}`}
    >
      <a className="skip-link" href="#main-content">
        {t("app.skipToMain")}
      </a>
      <aside className="sidebar">
        <NavLink
          to="/discover"
          className="brand-link"
          aria-label={t("app.brandDiscoverLabel")}
        >
          <Brand />
        </NavLink>
        <nav aria-label={t("nav.mainLabel")} className="main-nav">
          {links.map(({ to, label, Icon }) => {
            const count = to === "/chat" ? chatUnread : 0;
            return (
              <NavLink
                key={to}
                to={to}
                aria-label={
                  count ? t("nav.itemWithUnread", { label, count }) : label
                }
                className={({ isActive }) =>
                  `nav-item ${isActive ? "active" : ""}`
                }
              >
                <Icon size={19} strokeWidth={1.85} aria-hidden="true" />
                <span>{label}</span>
                {count > 0 && <span className="badge">{count}</span>}
              </NavLink>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <Button variant="ghost" onClick={() => setReset(true)}>
            <RotateCcw size={15} aria-hidden="true" /> {t("nav.resetDemo")}
          </Button>
          <Button
            variant="ghost"
            onClick={() => update((s) => ({ ...s, session: false }))}
          >
            <LogOut size={15} aria-hidden="true" /> {t("nav.exitDemo")}
          </Button>
          <NavLink to="/profile" className="user-mini">
            <img src={state.profile.avatar} alt="" />
            <span>
              <strong>{state.profile.fullName}</strong>
              <small>{t("common.personalProfile")}</small>
            </span>
          </NavLink>
        </div>
      </aside>
      <div className="app-body">
        <header className="topbar">
          <NavLink
            className="mobile-brand"
            to="/discover"
            aria-label={t("app.brandDiscoverLabel")}
          >
            <Brand />
          </NavLink>
          <div className="topbar-right">
            {!isDiscover && <LanguageToggle />}
            {pathname.startsWith("/profile") && (
              <details className="mobile-account-tools">
                <summary>{t("common.accountTools")}</summary>
                <nav aria-label={t("common.accountTools")}>
                  <Button variant="ghost" onClick={() => setReset(true)}>
                    {t("nav.resetDemo")}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => update((s) => ({ ...s, session: false }))}
                  >
                    {t("nav.exitDemo")}
                  </Button>
                </nav>
              </details>
            )}
            <DemoNotificationMenu />
            <NavLink
              to="/profile"
              className="top-avatar"
              aria-label={t("nav.myProfile")}
            >
              <img src={state.profile.avatar} alt="" />
            </NavLink>
          </div>
        </header>
        {storageWarning && (
          <div className="storage-warning" role="alert">
            {storageWarning}
          </div>
        )}
        <main
          id="main-content"
          className={`main-content ${isDiscover ? "discovery-main" : ""} ${pathname.startsWith("/chat") ? "chat-main" : ""}`}
        >
          <div key={routeViewKey} className="shell-view-frame">
            <Outlet />
          </div>
        </main>
      </div>
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
      {reset && (
        <Modal
          title={t("demo.resetModalTitle")}
          onClose={() => setReset(false)}
        >
          <p>{t("demo.resetModalDesc")}</p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setReset(false)}>
              {t("demo.keepProgress")}
            </Button>
            <Button
              onClick={() => {
                update(() => ({ ...createInitialState(), session: true }));
                setReset(false);
                navigate("/discover");
              }}
            >
              {t("nav.resetDemo")}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
