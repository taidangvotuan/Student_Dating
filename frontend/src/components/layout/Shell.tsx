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
import { createInitialState } from "../../mocks/data";
import { Brand, Button, Modal } from "../ui";
import { DemoNotificationMenu } from "../notifications/DemoNotificationMenu";
import "./discovery-shell.css";

const links = [
  { to: "/discover", label: "Khám phá", Icon: Compass },
  { to: "/likes", label: "Đã thích", Icon: Heart },
  { to: "/chat", label: "Trò chuyện", Icon: MessageCircle },
  { to: "/profile", label: "Hồ sơ", Icon: UserRound },
];

export default function Shell() {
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

  return (
    <div
      className={`app-shell coastal-shell demo-shell ${isDiscover ? "discovery-shell" : ""}`}
    >
      <a className="skip-link" href="#main-content">
        Đến nội dung chính
      </a>
      <aside className="sidebar">
        <NavLink
          to="/discover"
          className="brand-link"
          aria-label="studentdating, về Khám phá"
        >
          <Brand />
        </NavLink>
        <nav aria-label="Điều hướng chính" className="main-nav">
          {links.map(({ to, label, Icon }) => {
            const count = to === "/chat" ? chatUnread : 0;
            return (
              <NavLink
                key={to}
                to={to}
                aria-label={count ? `${label}, ${count} chưa đọc` : label}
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
            <RotateCcw size={15} aria-hidden="true" /> Đặt lại demo
          </Button>
          <Button
            variant="ghost"
            onClick={() => update((s) => ({ ...s, session: false }))}
          >
            <LogOut size={15} aria-hidden="true" /> Thoát trải nghiệm
          </Button>
          <NavLink to="/profile" className="user-mini">
            <img src={state.profile.avatar} alt="" />
            <span>
              <strong>{state.profile.fullName}</strong>
              <small>Hồ sơ cá nhân</small>
            </span>
          </NavLink>
        </div>
      </aside>
      <div className="app-body">
        <header className="topbar">
          <NavLink
            className="mobile-brand"
            to="/discover"
            aria-label="studentdating, về Khám phá"
          >
            <Brand />
          </NavLink>
          <div className="topbar-right">
            {pathname.startsWith("/profile") && (
              <details className="mobile-account-tools">
                <summary>Công cụ tài khoản</summary>
                <nav aria-label="Công cụ tài khoản">
                  <Button variant="ghost" onClick={() => setReset(true)}>
                    Đặt lại demo
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => update((s) => ({ ...s, session: false }))}
                  >
                    Thoát trải nghiệm
                  </Button>
                </nav>
              </details>
            )}
            <DemoNotificationMenu />
            <NavLink
              to="/profile"
              className="top-avatar"
              aria-label="Hồ sơ của tôi"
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
        <Modal title="Bắt đầu lại trải nghiệm?" onClose={() => setReset(false)}>
          <p>
            Hồ sơ, tin nhắn và lượt tương tác thử nghiệm sẽ quay về mặc định.
          </p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setReset(false)}>
              Giữ tiến độ
            </Button>
            <Button
              onClick={() => {
                update(() => ({ ...createInitialState(), session: true }));
                setReset(false);
                navigate("/discover");
              }}
            >
              Đặt lại demo
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
