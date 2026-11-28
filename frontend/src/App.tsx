import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { appBase } from './lib/config';
import { useAuthStore } from './stores/auth';
import { Toaster } from './components/Toaster';
import { CommandPalette } from './components/CommandPalette';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { DashboardPage } from './pages/DashboardPage';
import { JoinPage } from './pages/JoinPage';
import { MeetingEntryPage } from './pages/MeetingEntryPage';
import { MeetingDetailsPage } from './pages/MeetingDetailsPage';
import { IntelligencePage } from './pages/IntelligencePage';
import { RecordingsPage } from './pages/RecordingsPage';
import { SettingsPage } from './pages/SettingsPage';
import { AdminPage } from './pages/AdminPage';
import { NotFoundPage } from './pages/NotFoundPage';

function LoadingScreen() {
  return (
    <div className="app-loading">
      <div style={{ textAlign: 'center' }}>
        <div className="loading-mark">IT</div>
        <p className="muted small" style={{ marginTop: 16 }}>Opening ITA Meet…</p>
      </div>
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactElement }) {
  const user = useAuthStore((state) => state.user);
  const loading = useAuthStore((state) => state.loading);
  const location = useLocation();
  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  return children;
}

function RequireAdmin({ children }: { children: React.ReactElement }) {
  const user = useAuthStore((state) => state.user);
  const loading = useAuthStore((state) => state.loading);
  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'admin') return <Navigate to="/dashboard" replace />;
  return children;
}

export function App() {
  const bootstrap = useAuthStore((state) => state.bootstrap);
  const bootstrapped = useAuthStore((state) => state.bootstrapped);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  if (!bootstrapped) return <LoadingScreen />;

  return (
    <BrowserRouter basename={appBase === '/' ? undefined : appBase}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/join" element={<JoinPage />} />
        <Route path="/meeting/:code" element={<MeetingEntryPage />} />
        <Route path="/meetings/:id" element={<RequireAuth><MeetingDetailsPage /></RequireAuth>} />
        <Route path="/meetings/:id/intelligence" element={<RequireAuth><IntelligencePage /></RequireAuth>} />
        <Route path="/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
        <Route path="/recordings" element={<RequireAuth><RecordingsPage /></RequireAuth>} />
        <Route path="/settings" element={<RequireAuth><SettingsPage /></RequireAuth>} />
        <Route path="/admin" element={<RequireAdmin><AdminPage /></RequireAdmin>} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <CommandPalette />
      <Toaster />
    </BrowserRouter>
  );
}
