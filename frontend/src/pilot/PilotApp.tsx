import { createClient } from "@supabase/supabase-js";
import { useCallback, useEffect, type CSSProperties } from "react";
import {
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  Heart,
  Compass,
  LogOut,
  MessageCircle,
  Settings2,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Brand, Button } from "../components/ui";
import { accountResponse, pilotConfig } from "./api";
import { AccountGate, AccountSettings } from "./Account";
import { Admin } from "./Admin";
import { Chat, useConversations } from "./Chat";
import { Discovery } from "./Discovery";
import { LoadFeedback } from "./Feedback";
import { Moderation } from "./Moderation";
import { Notifications, useNotifications } from "./Notifications";
import { PilotNotificationMenu } from "./PilotNotificationMenu";
import { Likes } from "./Likes";
import { PilotAuth } from "./PilotAuth";
import { PilotProvider, usePilot } from "./PilotProvider";
import { Profile } from "./Profile";
import { useResource } from "./useResource";
import {
  CoastalAuthLayout,
  WelcomePage,
} from "../components/auth/CoastalAuthLayout";
import "./pilot.css";
import "../components/layout/discovery-shell.css";

const nav = [
  { path: "/discover", label: "Khám phá", Icon: Compass },
  { path: "/likes", label: "Lượt thích", Icon: Heart },
  { path: "/chat", label: "Trò chuyện", Icon: MessageCircle },
  { path: "/profile", label: "Hồ sơ", Icon: UserRound },
];

/** Shell for students: the dating features (discover, likes, chat, profile). */
function PilotShell() {
  const { refresh, realtime, matchedId, clearMatch, auth, session } =
    usePilot();
  const conversations = useConversations();
  const notifications = useNotifications();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isDiscover = pathname.startsWith("/discover");
  const chats = conversations.data?.conversations ?? [];
  const unreadChats = chats.reduce(
    (count, item) => count + item.unreadCount,
    0,
  );
  const match =
    !conversations.loading && !conversations.error
      ? chats.find(
          (item) => item.matchId === matchedId && item.status === "HOAT_DONG",
        )
      : undefined;

  useEffect(() => {
    // Refresh notification receipts, which may be committed after a match event.
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 20000);
    return () => window.clearInterval(interval);
  }, [refresh]);

  return (
    <div
      className={`app-shell coastal-shell pilot-shell ${isDiscover ? "discovery-shell" : ""}`}
    >
      <a className="skip-link" href="#main-content">
        Đến nội dung chính
      </a>
      <aside className="sidebar">
        <Link
          to="/discover"
          className="brand-link"
          aria-label="studentdating, về Khám phá"
        >
          <Brand />
        </Link>
        <nav aria-label="Điều hướng chính" className="main-nav">
          {nav.map(({ path, label, Icon }) => {
            const count = path === "/chat" ? unreadChats : 0;
            return (
              <NavLink to={path} className="nav-item" key={path}>
                <Icon size={18} />
                <span>{label}</span>
                {!!count && (
                  <span className="badge" aria-label={`${count} chưa đọc`}>
                    {count}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <Button
            variant="ghost"
            onClick={() => {
              void auth.signOut({ scope: "local" });
            }}
          >
            <LogOut size={16} aria-hidden="true" />
            Đăng xuất
          </Button>
        </div>
      </aside>
      <div className="app-body">
        <header className="topbar pilot-topbar">
          <Link to="/profile" className="pilot-account-link">
            <span>{session?.user.email ?? "Hồ sơ cá nhân"}</span>
          </Link>
          <span className="pilot-account-role">Sinh viên</span>
          {pathname.startsWith("/profile") && (
            <details className="mobile-account-tools">
              <summary>Công cụ tài khoản</summary>
              <nav aria-label="Công cụ tài khoản">
                <Link to="/settings">Cài đặt tài khoản</Link>
                <Button
                  variant="ghost"
                  onClick={() => {
                    void auth.signOut({ scope: "local" });
                  }}
                >
                  Đăng xuất
                </Button>
              </nav>
            </details>
          )}
          <PilotNotificationMenu
            resource={notifications}
            conversations={chats}
          />
        </header>
        <main
          id="main-content"
          className={`main-content ${isDiscover ? "discovery-main" : ""} ${pathname.startsWith("/chat") ? "chat-main" : ""}`}
        >
          {realtime === "unavailable" && (
            <p className="pilot-sync-banner" role="status">
              Kết nối trực tiếp gián đoạn — dữ liệu sẽ tự đồng bộ lại.
            </p>
          )}
          {match && (
            <div className="pilot-match" role="status">
              <div className="pilot-match-copy">
                <span className="pilot-match-dot" aria-hidden="true" />
                <strong>
                  Bạn và {match.participant.fullName} đã ghép đôi.
                </strong>
              </div>
              <div className="pilot-match-actions">
                <Button
                  onClick={() => {
                    clearMatch();
                    navigate(`/chat/${match.id}`);
                  }}
                >
                  Bắt đầu trò chuyện
                </Button>
                <Button variant="ghost" onClick={clearMatch}>
                  Đóng
                </Button>
              </div>
            </div>
          )}
          <Routes>
            <Route
              path="/discover"
              element={
                <Discovery
                  notificationControl={
                    <PilotNotificationMenu
                      resource={notifications}
                      conversations={chats}
                    />
                  }
                />
              }
            />
            <Route path="/likes" element={<Likes />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/settings" element={<AccountSettings />} />
            <Route
              path="/chat/:conversationId?"
              element={
                <>
                  <LoadFeedback
                    {...conversations}
                    loading={conversations.loading && !conversations.data}
                  />
                  <Chat conversations={chats} />
                </>
              }
            />
            <Route
              path="/notifications"
              element={
                <Notifications resource={notifications} conversations={chats} />
              }
            />
            <Route path="*" element={<Navigate to="/discover" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

/**
 * Shell for moderators and admins. Staff oversee the pilot and do not take
 * part in it: there are no discover, likes, chat, profile or notification
 * pages here, and nothing links to them.
 */
function StaffShell({ isAdmin }: { isAdmin: boolean }) {
  const { realtime, auth, session } = usePilot();
  const staffNav = [
    { path: "/moderation", label: "Kiểm duyệt", Icon: ShieldCheck },
    ...(isAdmin
      ? [{ path: "/admin", label: "Quản trị", Icon: Settings2 }]
      : []),
    { path: "/settings", label: "Cài đặt", Icon: UserRound },
  ];
  const signOut = () => {
    void auth.signOut({ scope: "local" });
  };

  return (
    <div className="app-shell coastal-shell pilot-shell pilot-staff-shell">
      <a className="skip-link" href="#main-content">
        Đến nội dung chính
      </a>
      <aside className="sidebar">
        <Link
          to="/moderation"
          className="brand-link"
          aria-label="studentdating, về trang đầu"
        >
          <Brand />
        </Link>
        <nav
          aria-label="Điều hướng chính"
          className="main-nav pilot-staff-nav"
          style={{ "--staff-nav-count": staffNav.length } as CSSProperties}
        >
          {staffNav.map(({ path, label, Icon }) => (
            <NavLink to={path} className="nav-item" key={path}>
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <Button variant="ghost" onClick={signOut}>
            <LogOut size={16} aria-hidden="true" />
            Đăng xuất
          </Button>
        </div>
      </aside>
      <div className="app-body">
        <header className="topbar pilot-topbar">
          <span className="pilot-account-link">
            <span>{session?.user.email ?? "Tài khoản nhân sự"}</span>
          </span>
          <span className="pilot-account-role">
            {isAdmin ? "Quản trị viên" : "Kiểm duyệt viên"}
          </span>
          <details className="mobile-account-tools">
            <summary>Tài khoản</summary>
            <nav aria-label="Công cụ tài khoản">
              <Button variant="ghost" onClick={signOut}>
                Đăng xuất
              </Button>
            </nav>
          </details>
        </header>
        <main id="main-content" className="main-content">
          {realtime === "unavailable" && (
            <p className="pilot-sync-banner" role="status">
              Kết nối trực tiếp gián đoạn — dữ liệu sẽ tự đồng bộ lại.
            </p>
          )}
          <Routes>
            <Route path="/moderation" element={<Moderation />} />
            {isAdmin && <Route path="/admin" element={<Admin />} />}
            <Route path="/settings" element={<AccountSettings staff />} />
            <Route path="*" element={<Navigate to="/moderation" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

function Admission() {
  const { request, auth, revision } = usePilot();
  const load = useCallback(
    (signal: AbortSignal) =>
      request("/account/status", accountResponse, { signal }),
    [request],
  );
  const resource = useResource(load, revision);
  if (!resource.data || resource.status === 401 || resource.status === 403)
    return (
      <main className="pilot-center">
        <div className="pilot-gate-surface pilot-form">
          <LoadFeedback {...resource} />
          <div className="pilot-inline-actions">
            <Button
              variant="secondary"
              onClick={() => {
                void auth.signOut({ scope: "local" });
              }}
            >
              Đăng xuất
            </Button>
          </div>
        </div>
      </main>
    );
  if (
    (resource.data.role === "USER" && !resource.data.enrolled) ||
    resource.data.deactivated ||
    resource.data.accountStatus !== "HOAT_DONG"
  )
    return <AccountGate account={resource.data} />;
  if (resource.data.role !== "USER")
    return <StaffShell isAdmin={resource.data.role === "ADMIN"} />;
  return <PilotShell />;
}

function PilotRoutes() {
  const { ready, session } = usePilot();
  if (!ready)
    return (
      <main className="pilot-center">
        <p role="status">Đang kiểm tra phiên đăng nhập…</p>
      </main>
    );
  return (
    <Routes>
      <Route element={<CoastalAuthLayout />}>
        <Route
          path="/"
          element={
            session?.user.email_confirmed_at ? (
              <Navigate to="/discover" replace />
            ) : (
              <WelcomePage />
            )
          }
        />
        <Route path="/login" element={<PilotAuth key="signin" />} />
        <Route path="/register" element={<PilotAuth key="signup" signup />} />
        <Route
          path="/forgot-password"
          element={<PilotAuth key="recovery" recovery />}
        />
        <Route
          path="/reset-password"
          element={<PilotAuth key="reset" reset />}
        />
      </Route>
      <Route
        path="/*"
        element={
          session?.user.email_confirmed_at ? (
            <Admission key={session.user.id} />
          ) : (
            <Navigate replace to="/login" />
          )
        }
      />
    </Routes>
  );
}

function createPilotSupabase() {
  if (!pilotConfig.success) return undefined;
  const client = createClient(pilotConfig.data.supabase, pilotConfig.data.key, {
    auth: { flowType: "pkce", detectSessionInUrl: true },
  });
  const bindAuthStateChange = client.auth.onAuthStateChange.bind(client.auth);
  let urlRecoveryToken = "";
  bindAuthStateChange((event, next) => {
    if (event === "PASSWORD_RECOVERY" && next) {
      urlRecoveryToken = next.access_token;
    } else if (!next || next.access_token !== urlRecoveryToken) {
      urlRecoveryToken = "";
    }
  });
  client.auth.onAuthStateChange = (callback) =>
    bindAuthStateChange((event, next) => {
      const effectiveEvent =
        event === "INITIAL_SESSION" &&
        Boolean(urlRecoveryToken) &&
        next?.access_token === urlRecoveryToken
          ? "PASSWORD_RECOVERY"
          : event;
      return callback(effectiveEvent, next);
    });
  return client;
}

const supabase = createPilotSupabase();

export default function PilotApp() {
  if (!pilotConfig.success || !supabase)
    return (
      <main className="pilot-center">
        <div className="pilot-gate-surface pilot-form">
          <Brand />
          <h1>Pilot chưa được cấu hình</h1>
          <p role="alert">
            Cần cấu hình dịch vụ đăng nhập và API trước khi dùng pilot.
          </p>
        </div>
      </main>
    );
  return (
    <PilotProvider config={pilotConfig.data} supabase={supabase}>
      <PilotRoutes />
    </PilotProvider>
  );
}
