import { Navigate, Route, Routes } from "react-router-dom";
import { DemoProvider, useDemo } from "./DemoProvider";
import Shell from "../components/layout/Shell";
import AuthPage from "../pages/auth/AuthPage";
import ForgotPasswordPage from "../pages/auth/ForgotPasswordPage";
import VerifyStudentPage from "../pages/auth/VerifyStudentPage";
import ProfilePage from "../pages/profile/ProfilePage";
import DiscoveryPage from "../pages/discovery/DiscoveryPage";
import SentLikesPage from "../pages/likes/SentLikesPage";
import ChatPage from "../pages/chat/ChatPage";
import NotificationsPage from "../pages/notifications/NotificationsPage";

function AppRoutes() {
  const { state } = useDemo();
  return (
    <Routes>
      <Route path="/login" element={<AuthPage key="login" />} />
      <Route path="/register" element={<AuthPage key="signup" signup />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/verify-student" element={<VerifyStudentPage />} />
      <Route
        element={state.session ? <Shell /> : <Navigate to="/login" replace />}
      >
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/discover" element={<DiscoveryPage />} />
        <Route path="/likes" element={<SentLikesPage />} />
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
  return (
    <DemoProvider>
      <AppRoutes />
    </DemoProvider>
  );
}
