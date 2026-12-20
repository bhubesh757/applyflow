import { useState, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import type { User } from '../lib/types';

export function AuthPage({ onAuthenticated }: { onAuthenticated: (user: User) => void }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  function goNext(user: User) {
    onAuthenticated(user);
    const returnTo = sessionStorage.getItem('applyflow:return-to');
    sessionStorage.removeItem('applyflow:return-to');
    navigate(returnTo && returnTo.startsWith('/') ? returnTo : '/auto-apply', { replace: true });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.register({ email, password, displayName });
      goNext(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }

  async function handleDemo() {
    setError('');
    setLoading(true);
    try {
      const res = await api.demoLogin();
      goNext(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start demo session.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-wrap">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="row" style={{ marginBottom: 18 }}>
          <span className="brand-mark" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12l5 5L20 7" />
            </svg>
          </span>
          <strong style={{ fontSize: 18, color: 'var(--forest)', letterSpacing: '-0.03em' }}>ApplyFlow</strong>
        </div>

        <h1 id="auth-title" style={{ fontSize: 25, fontWeight: 700, color: 'var(--forest)' }}>
          {mode === 'login' ? 'Welcome back' : 'Create your account'}
        </h1>
        <p className="field-hint" style={{ margin: '6px 0 20px', fontSize: 14 }}>
          Save your résumé, work rights, and remembered answers once. Auto-fill every job form with AI and human review.
        </p>

        {error && (
          <div className="banner banner-danger" role="alert" style={{ marginBottom: 14 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="stack-md">
          {mode === 'register' && (
            <div className="field">
              <label htmlFor="auth-name" className="field-label">Full name</label>
              <input
                id="auth-name"
                className="input"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Kavya Menon"
                required
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="auth-email" className="field-label">Email</label>
            <input
              id="auth-email"
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="auth-password" className="field-label">Password</label>
            <input
              id="auth-password"
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              minLength={6}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary btn-lg" disabled={loading}>
            {loading ? 'Working…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <div style={{ margin: '18px 0', display: 'flex', alignItems: 'center', gap: 10 }}>
          <hr style={{ flex: 1, border: 0, borderTop: '1px solid var(--border)' }} />
          <span className="field-hint">or</span>
          <hr style={{ flex: 1, border: 0, borderTop: '1px solid var(--border)' }} />
        </div>

        <button
          id="demo-login-btn"
          type="button"
          className="btn btn-emerald btn-lg"
          style={{ width: '100%' }}
          onClick={handleDemo}
          disabled={loading}
        >
          Try Demo Workspace (pre-filled résumé &amp; data)
        </button>

        <p style={{ marginTop: 18, textAlign: 'center', fontSize: 13.5, color: 'var(--ink-muted)' }}>
          {mode === 'login' ? (
            <>
              New here?{' '}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: '0 4px', color: 'var(--forest)' }}
                onClick={() => { setMode('register'); setError(''); }}
              >
                Create an account
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: '0 4px', color: 'var(--forest)' }}
                onClick={() => { setMode('login'); setError(''); }}
              >
                Sign in
              </button>
            </>
          )}
        </p>
      </section>
    </div>
  );
}
