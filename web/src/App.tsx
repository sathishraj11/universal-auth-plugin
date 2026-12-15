import { FormEvent, useEffect, useState } from 'react';
import {
  ApiError,
  getProfile,
  login,
  logout,
  logoutAll,
  refreshSession,
  register,
  requestPasswordReset,
  resetPassword,
  UserProfile,
  verifyEmail,
} from './lib/api';
import SetupBuilder from './SetupBuilder';
import './App.css';

type AuthView = 'login' | 'register' | 'forgot' | 'reset' | 'verify';
type Notice = { kind: 'success' | 'error' | 'info'; text: string };
type AuthenticatedState = {
  accessToken: string;
  sessionId: string;
  profile: UserProfile;
};

const SESSION_ID_KEY = 'universal-auth-session-id';

function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'Something went wrong. Please try again.';
}

function App() {
  const isDemo = window.location.pathname.replace(/\/+$/, '') === '/demo';
  return isDemo ? <AuthDemo /> : <SetupBuilder />;
}

function AuthDemo() {
  const [view, setView] = useState<AuthView>('login');
  const [auth, setAuth] = useState<AuthenticatedState | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [token, setToken] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    let active = true;
    const savedSessionId = window.sessionStorage.getItem(SESSION_ID_KEY);

    if (!savedSessionId) {
      setRestoring(false);
      return () => {
        active = false;
      };
    }

    void (async () => {
      try {
        const tokens = await refreshSession(savedSessionId);
        const result = await getProfile(tokens.accessToken);
        if (active) {
          setAuth({ ...tokens, sessionId: savedSessionId, profile: result.user });
        }
      } catch {
        window.sessionStorage.removeItem(SESSION_ID_KEY);
        if (active) {
          setNotice({ kind: 'info', text: 'Your previous session expired. Sign in to continue.' });
        }
      } finally {
        if (active) setRestoring(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);

    try {
      if (view === 'register') {
        const result = await register(email, password);
        setView('login');
        setPassword('');
        setNotice({
          kind: 'success',
          text: `Account created (${result.userId}). Sign in now, or verify your email first if verification is enabled.`,
        });
      } else if (view === 'login') {
        const tokens = await login(email, password);
        if (!tokens.sessionId) throw new Error('The server did not return a session ID.');
        const result = await getProfile(tokens.accessToken);
        window.sessionStorage.setItem(SESSION_ID_KEY, tokens.sessionId);
        setAuth({ ...tokens, sessionId: tokens.sessionId, profile: result.user });
        setPassword('');
      } else if (view === 'forgot') {
        await requestPasswordReset(email);
        setView('reset');
        setNotice({
          kind: 'info',
          text: 'If that account exists, a reset token has been sent to its email address.',
        });
      } else if (view === 'reset') {
        await resetPassword(token.trim(), newPassword);
        setView('login');
        setPassword('');
        setNewPassword('');
        setToken('');
        setNotice({ kind: 'success', text: 'Password updated. Sign in with your new password.' });
      } else {
        await verifyEmail(token.trim());
        setView('login');
        setToken('');
        setNotice({ kind: 'success', text: 'Email verified. You can now sign in.' });
      }
    } catch (error) {
      setNotice({ kind: 'error', text: errorText(error) });
    } finally {
      setBusy(false);
    }
  }

  async function signOut(everywhere = false) {
    if (!auth) return;
    setBusy(true);
    setNotice(null);
    try {
      if (everywhere) {
        try {
          await logoutAll(auth.accessToken);
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 401) throw error;
          const refreshed = await refreshSession(auth.sessionId);
          await logoutAll(refreshed.accessToken);
        }
      } else {
        await logout(auth.sessionId);
      }
      setAuth(null);
      window.sessionStorage.removeItem(SESSION_ID_KEY);
      setView('login');
      setNotice({
        kind: 'success',
        text: everywhere ? 'You have signed out of all sessions.' : 'You have signed out.',
      });
    } catch (error) {
      setNotice({ kind: 'error', text: errorText(error) });
    } finally {
      setBusy(false);
    }
  }

  async function refreshProfile() {
    if (!auth) return;
    setBusy(true);
    setNotice(null);
    try {
      let accessToken = auth.accessToken;
      let result: { user: UserProfile };
      try {
        result = await getProfile(accessToken);
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error;
        const refreshed = await refreshSession(auth.sessionId);
        accessToken = refreshed.accessToken;
        result = await getProfile(accessToken);
      }
      setAuth({ ...auth, accessToken, profile: result.user });
      setNotice({ kind: 'success', text: 'Your profile is up to date.' });
    } catch (error) {
      setNotice({ kind: 'error', text: errorText(error) });
      if (error instanceof ApiError && error.status === 401) {
        setAuth(null);
        window.sessionStorage.removeItem(SESSION_ID_KEY);
      }
    } finally {
      setBusy(false);
    }
  }

  function chooseView(nextView: AuthView) {
    setView(nextView);
    setNotice(null);
    setToken('');
  }

  if (restoring) {
    return (
      <main className="loading-screen" aria-live="polite">
        <div className="loading-mark">U</div>
        <p>Restoring your secure session...</p>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Universal Auth home">
          <span className="brand-mark" aria-hidden="true">U</span>
          <span>universal<span className="brand-light">auth</span></span>
        </a>
        <div className="topbar-note">
          <span className="status-dot" />
          Identity foundation for app builders
        </div>
      </header>

      <main className="main-content">
        <section className="intro-panel" aria-labelledby="intro-title">
          <div className="eyebrow"><span className="eyebrow-line" /> BUILD THE APP, NOT AUTH FROM SCRATCH</div>
          <h1 id="intro-title">Build your idea.<br /><span>Start with safer auth.</span></h1>
          <p className="intro-copy">
            AI can help turn an idea into an app. Accounts, recovery, sessions, and access rules still need careful
            handling. Universal Auth gives builders a reusable starting point, so they can focus on the product instead
            of reinventing every sign-in flow.
          </p>
          <div className="feature-list">
            <div className="feature-item">
              <span className="feature-icon" aria-hidden="true">01</span>
              <div><strong>Core account flows</strong><span>Registration, sign-in, email verification, and password recovery.</span></div>
            </div>
            <div className="feature-item">
              <span className="feature-icon" aria-hidden="true">02</span>
              <div><strong>Safer session patterns</strong><span>Rotating refresh sessions, an HTTP-only cookie, and session revocation.</span></div>
            </div>
            <div className="feature-item">
              <span className="feature-icon" aria-hidden="true">03</span>
              <div><strong>Fits real applications</strong><span>TypeScript core, Express routes, PostgreSQL adapter, and tenant roles.</span></div>
            </div>
          </div>
          <div className="intro-footer"><span className="footer-rule" /> LESS AUTH PLUMBING. MORE PRODUCT-BUILDING.</div>
        </section>

        <section className="auth-panel" aria-label="Account access">
          {auth ? (
            <div className="dashboard-card">
              <div className="card-heading">
                <span className="card-kicker">ACCOUNT OVERVIEW</span>
                <span className="secure-badge"><span aria-hidden="true">●</span> Protected</span>
              </div>
              <div className="avatar" aria-hidden="true">{auth.profile.email.slice(0, 1).toUpperCase()}</div>
              <p className="welcome-label">SIGNED IN AS</p>
              <h2 className="dashboard-title">Welcome back</h2>
              <p className="account-email">{auth.profile.email}</p>

              <div className="account-details">
                <div><span>Account ID</span><code>{auth.profile.userId}</code></div>
                <div><span>Session</span><code>{auth.sessionId.slice(0, 12)}…</code></div>
                <div><span>Access</span><span className="access-value"><span className="status-dot" /> Active</span></div>
              </div>

              {notice && <NoticeView notice={notice} />}
              <button className="button button-primary full-width" type="button" onClick={() => void refreshProfile()} disabled={busy}>
                {busy ? 'Checking session…' : 'Refresh profile'}
              </button>
              <div className="signout-actions">
                <button className="text-button" type="button" onClick={() => void signOut()} disabled={busy}>Sign out</button>
                <button className="text-button danger-text" type="button" onClick={() => void signOut(true)} disabled={busy}>Sign out everywhere</button>
              </div>
              <p className="security-note"><span aria-hidden="true">◆</span> Your refresh token is never stored in browser storage.</p>
            </div>
          ) : (
            <div className="form-card">
              <div className="form-topline">
                <span className="card-kicker">
                  {view === 'register' ? 'GET STARTED' : view === 'forgot' ? 'ACCOUNT RECOVERY' : view === 'reset' ? 'CHOOSE A NEW PASSWORD' : view === 'verify' ? 'VERIFY YOUR EMAIL' : 'WELCOME BACK'}
                </span>
                <span className="step-count">01 <span>/</span> 01</span>
              </div>
              <h2>{view === 'register' ? 'Create your account' : view === 'forgot' ? 'Reset your password' : view === 'reset' ? 'Set a new password' : view === 'verify' ? 'Confirm your email' : 'Sign in to your account'}</h2>
              <p className="form-subtitle">
                {view === 'register'
                  ? 'A few details and you’ll be ready to go.'
                  : view === 'forgot'
                    ? 'We’ll send a reset token if an account matches.'
                    : view === 'reset'
                      ? 'Enter the one-time token from your reset email.'
                      : view === 'verify'
                        ? 'Paste the one-time token sent to your email.'
                        : 'Enter your credentials to access your workspace.'}
              </p>

              {notice && <NoticeView notice={notice} />}

              <form className="auth-form" onSubmit={(event) => void handleSubmit(event)}>
                {(view === 'login' || view === 'register' || view === 'forgot') && (
                  <label className="field">
                    <span>Email address</span>
                    <input
                      type="email"
                      name="email"
                      autoComplete="email"
                      placeholder="name@company.com"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      maxLength={254}
                      required
                    />
                  </label>
                )}

                {(view === 'login' || view === 'register') && (
                  <label className="field">
                    <span>Password</span>
                    <input
                      type="password"
                      name="password"
                      autoComplete={view === 'register' ? 'new-password' : 'current-password'}
                      placeholder={view === 'register' ? 'At least 8 characters' : 'Enter your password'}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      minLength={view === 'register' ? 8 : 1}
                      maxLength={128}
                      required
                    />
                  </label>
                )}

                {(view === 'reset' || view === 'verify') && (
                  <label className="field">
                    <span>{view === 'verify' ? 'Verification token' : 'Reset token'}</span>
                    <input
                      type="text"
                      name="token"
                      autoComplete="one-time-code"
                      placeholder="Paste the token from your email"
                      value={token}
                      onChange={(event) => setToken(event.target.value)}
                      maxLength={512}
                      required
                    />
                  </label>
                )}

                {view === 'reset' && (
                  <label className="field">
                    <span>New password</span>
                    <input
                      type="password"
                      name="newPassword"
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      minLength={8}
                      maxLength={128}
                      required
                    />
                  </label>
                )}

                {view === 'login' && (
                  <div className="form-options">
                    <span className="remember-label"><span className="small-shield" aria-hidden="true">◆</span> Secure session</span>
                    <button className="inline-link" type="button" onClick={() => chooseView('forgot')}>Forgot password?</button>
                  </div>
                )}

                <button className="button button-primary full-width submit-button" type="submit" disabled={busy}>
                  {busy ? <><span className="spinner" /> Please wait…</> : view === 'register' ? 'Create account' : view === 'forgot' ? 'Send reset token' : view === 'reset' ? 'Update password' : view === 'verify' ? 'Verify email' : 'Sign in'}
                  {!busy && <span className="button-arrow" aria-hidden="true">↗</span>}
                </button>
              </form>

              <div className="form-switch">
                {view === 'login' ? (
                  <>New here? <button className="inline-link" type="button" onClick={() => chooseView('register')}>Create an account</button></>
                ) : view === 'register' ? (
                  <>Already have an account? <button className="inline-link" type="button" onClick={() => chooseView('login')}>Sign in</button></>
                ) : (
                  <button className="inline-link" type="button" onClick={() => chooseView('login')}>← Back to sign in</button>
                )}
              </div>
              {view === 'login' && (
                <button className="verify-link" type="button" onClick={() => chooseView('verify')}>Have a verification token?</button>
              )}
              <div className="card-bottom"><span>Protected by Universal Auth</span><span>SECURE ACCESS</span></div>
            </div>
          )}
        </section>
      </main>

      <footer className="page-footer">
        <span>© {new Date().getFullYear()} Universal Auth</span>
        <span className="footer-status"><span className="status-dot" /> Demo environment</span>
        <span>A reusable starting point, not a security certification</span>
      </footer>
    </div>
  );
}

function NoticeView({ notice }: { notice: Notice }) {
  return (
    <div className={`notice notice-${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
      <span className="notice-icon" aria-hidden="true">{notice.kind === 'error' ? '!' : notice.kind === 'success' ? '✓' : 'i'}</span>
      <span>{notice.text}</span>
    </div>
  );
}

export default App;
