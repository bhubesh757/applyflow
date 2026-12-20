import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { api, clearAutoApplyCaches } from '../lib/api';
import { isExtensionBridgePresent } from '../lib/bridge';
import type { User } from '../lib/types';

export function Layout({ user, onLogout }: { user: User; onLogout: () => void }) {
  const navigate = useNavigate();
  const [extConnected, setExtConnected] = useState(() => isExtensionBridgePresent());

  useEffect(() => {
    const check = () => setExtConnected(isExtensionBridgePresent());
    const id = window.setInterval(check, 2000);
    return () => window.clearInterval(id);
  }, []);

  async function handleLogout() {
    await api.logout().catch(() => {});
    clearAutoApplyCaches();
    onLogout();
    navigate('/login');
  }

  const navItems = [
    { to: '/auto-apply', label: 'Auto Apply' },
    { to: '/jobs', label: 'Jobs' },
    { to: '/resumes', label: 'Résumés' },
    { to: '/preferences', label: 'Preferences' },
    { to: '/demo-ats', label: 'Demo ATS' }
  ];

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/auto-apply" className="brand">
            <span className="brand-mark" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12l5 5L20 7" />
              </svg>
            </span>
            <span>ApplyFlow</span>
          </NavLink>

          <nav className="nav-links" aria-label="Main navigation">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="topbar-right">
            <span
              className={`ext-pill${extConnected ? ' connected' : ''}`}
              title={extConnected ? 'Chrome extension bridge detected in this tab' : 'Load the Chrome extension from extension/dist to pair'}
            >
              <span className="ext-dot" aria-hidden="true" />
              {extConnected ? 'Extension ready' : 'Extension offline'}
            </span>
            <span className="field-hint" style={{ display: 'none' }}>{user.email}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="main-container">
        <Outlet />
      </main>

      <nav className="bottom-nav" aria-label="Mobile navigation">
        <NavLink to="/auto-apply" className={({ isActive }) => (isActive ? 'active' : '')}>Auto Apply</NavLink>
        <NavLink to="/jobs" className={({ isActive }) => (isActive ? 'active' : '')}>Jobs</NavLink>
        <NavLink to="/resumes" className={({ isActive }) => (isActive ? 'active' : '')}>Résumés</NavLink>
        <NavLink to="/preferences" className={({ isActive }) => (isActive ? 'active' : '')}>Memory</NavLink>
      </nav>
    </div>
  );
}
