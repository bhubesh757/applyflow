import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api } from './lib/api';
import type { User } from './lib/types';
import { Layout } from './components/Layout';
import { AuthPage } from './pages/AuthPage';
import { AutoApplyPage } from './pages/AutoApplyPage';
import { ResumesPage } from './pages/ResumesPage';
import { PreferencesPage } from './pages/PreferencesPage';
import { JobsPage } from './pages/JobsPage';
import { DemoAtsPage } from './pages/DemoAtsPage';

function RequireSession({ user, children }: { user: User | null; children: React.ReactNode }) {
  const loc = useLocation();
  if (!user) {
    if (loc.pathname !== '/login') {
      sessionStorage.setItem('applyflow:return-to', `${loc.pathname}${loc.search}`);
    }
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromExt = params.get('from') === 'extension';
    api
      .getSession()
      .then((res) => {
        setUser(res.user);
        if (res.user && fromExt) {
          void api.reportExtensionArrival(params.get('v') || undefined).catch(() => {});
        }
      })
      .catch(() => setUser(null))
      .finally(() => setBooting(false));
  }, []);

  if (booting) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--ink-muted)' }}>
        Loading ApplyFlow…
      </div>
    );
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={user ? <Navigate to="/auto-apply" replace /> : <AuthPage onAuthenticated={setUser} />}
      />
      <Route
        element={
          <RequireSession user={user}>
            <Layout user={user!} onLogout={() => setUser(null)} />
          </RequireSession>
        }
      >
        <Route index element={<Navigate to="/auto-apply" replace />} />
        <Route path="/auto-apply" element={<AutoApplyPage />} />
        <Route path="/auto-apply/answers" element={<Navigate to="/preferences#answers" replace />} />
        <Route path="/auto-apply/preferences" element={<Navigate to="/preferences" replace />} />
        <Route path="/jobs" element={<JobsPage />} />
        <Route path="/resumes" element={<ResumesPage />} />
        <Route path="/preferences" element={<PreferencesPage />} />
        <Route path="/account/preferences" element={<Navigate to="/preferences" replace />} />
        <Route path="/demo-ats" element={<DemoAtsPage />} />
      </Route>
      <Route path="*" element={<Navigate to={user ? '/auto-apply' : '/login'} replace />} />
    </Routes>
  );
}
