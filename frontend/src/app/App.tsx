import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { pilotMode } from "../pilot/api";
import { useI18n } from "../i18n";
import { DemoProvider, useDemo } from "./DemoProvider";
import Shell from "../components/layout/Shell";
import AuthPage from "../pages/auth/AuthPage";
import SignupPage from "../pages/auth/SignupPage";
import ProfilePage from "../pages/profile/ProfilePage";
import DiscoveryPage from "../pages/discovery/DiscoveryPage";
import ChatPage from "../pages/chat/ChatPage";
import NotificationsPage from "../pages/notifications/NotificationsPage";
import LikesPage from "../pages/likes/LikesPage";
import {
  CoastalAuthLayout,
  WelcomePage,
} from "../components/auth/CoastalAuthLayout";

const PilotApp = lazy(() => import("../pilot/PilotApp"));

function AppRoutes() {
  const { state, update } = useDemo();
  const navigate = useNavigate();
  return (
    <Routes>
      <Route element={<CoastalAuthLayout />}>
        <Route
          path="/"
          element={
            state.session ? (
              <Navigate to="/discover" replace />
            ) : (
              <WelcomePage
                onDemo={() => {
                  update((value) => ({ ...value, session: true }));
                  navigate("/discover");
                }}
              />
            )
          }
        />
        <Route path="/login" element={<AuthPage />} />
        <Route path="/register" element={<SignupPage />} />
      </Route>
      <Route
        element={state.session ? <Shell /> : <Navigate to="/login" replace />}
      >
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/discover" element={<DiscoveryPage />} />
        <Route path="/likes" element={<LikesPage />} />
        <Route path="/chat/:conversationId?" element={<ChatPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
      </Route>
      <Route
        path="*"
        element={
          <Navigate to={state.session ? "/discover" : "/login"} replace />
        }
      />
    </Routes>
  );
}
export default function App() {
  const { t } = useI18n();
  if (pilotMode)
    return (
      <Suspense fallback={<main role="status">{t("app.loadingPilot")}</main>}>
        <PilotApp />
      </Suspense>
    );
  return (
    <DemoProvider>
      <AppRoutes />
    </DemoProvider>
  );
}
