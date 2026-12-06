import { useState, type FormEvent } from 'react';
import {
  authErrorMessage,
  confirmGoogleAgain,
  sendReset,
  signedInWithGoogle,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../lib/cloud.ts';
import { useAppState } from '../state-context.tsx';

type Mode = 'in' | 'up' | 'reset';

export function Account() {
  const { user, syncMode, uploadOffer, acceptUpload, signOutUser, deleteAccount } = useAppState();
  const [mode, setMode] = useState<Mode>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    if (!email.trim() || (mode !== 'reset' && password.length < 6)) {
      setError(mode === 'reset' ? 'Enter the email on the account.' : 'Enter an email and a password of at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'up') {
        await signUpWithEmail(email, password);
        setMessage('Account created. Records can now sync to it.');
      } else if (mode === 'in') {
        await signInWithEmail(email, password);
      } else {
        await sendReset(email);
        setMessage('If that inbox is yours, a reset message is on its way.');
      }
    } catch (caught) {
      const text = authErrorMessage(caught);
      if (text) setError(text);
    } finally {
      setBusy(false);
    }
  }

  async function onGoogle() {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (caught) {
      const text = authErrorMessage(caught);
      if (text) setError(text);
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(google: boolean) {
    setError(null);
    setBusy(true);
    try {
      if (google) await confirmGoogleAgain();
      await deleteAccount(google ? null : password);
      setMessage('The account and its cloud records have been deleted.');
      setConfirmDelete(false);
      setPassword('');
    } catch (caught) {
      const text = caught instanceof Error ? caught.message : authErrorMessage(caught);
      setError(text || 'The account was not deleted.');
      setConfirmDelete(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <a className="back" href="#/more">More</a>
      <div>
        <p className="kicker">Account</p>
        <h1>{user ? 'Signed in' : 'Sign in'}</h1>
        <p>
          The phone works with no account and with no signal. An account keeps your projects, logs, checklists, diary, quiz
          scores, settings, hours and weather place with you. On a shared phone, sign out so the next person does not see them.
        </p>
      </div>
      {error ? <p className="callout warn">{error}</p> : null}
      {message ? <p className="hint">{message}</p> : null}

      {user ? (
        <section className="card stack">
          <p>
            <strong>{user.email || user.displayName || 'Signed in'}</strong>
          </p>
          <p className="fine">
            {syncMode === 'account'
              ? 'Records sync to this account and stay on the phone when the signal drops.'
              : 'Signed in. The records on screen are still only on this phone until you upload them.'}
          </p>
          {uploadOffer ? (
            <button type="button" className="btn primary block" onClick={() => void acceptUpload()} disabled={busy}>
              Upload and merge this phone’s records
            </button>
          ) : null}
          <button
            type="button"
            className="btn block"
            onClick={() => {
              if (window.confirm('Sign out on this phone? The account keeps its records. This phone goes back to its own copy.')) {
                void signOutUser();
              }
            }}
            disabled={busy}
          >
            Sign out
          </button>
          {confirmDelete ? (
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault();
                void onDelete(false);
              }}
            >
              <div className="field">
                <label htmlFor="delete-password">Password to confirm deletion</label>
                <input
                  id="delete-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
              <button type="submit" className="btn danger block" disabled={busy}>
                Delete account
              </button>
              {signedInWithGoogle() ? (
                <button type="button" className="btn danger block" disabled={busy} onClick={() => void onDelete(true)}>
                  Confirm with Google and delete
                </button>
              ) : null}
            </form>
          ) : (
            <button type="button" className="btn danger block" onClick={() => setConfirmDelete(true)}>
              Delete account
            </button>
          )}
        </section>
      ) : (
        <form className="stack" onSubmit={(event) => void onSubmit(event)}>
          <div className="field">
            <label htmlFor="account-email">Email</label>
            <input
              id="account-email"
              type="email"
              autoComplete="username"
              inputMode="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          {mode === 'reset' ? null : (
            <div className="field">
              <label htmlFor="account-password">{mode === 'up' ? 'New password' : 'Password'}</label>
              <input
                id="account-password"
                type="password"
                autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
          )}
          <button type="submit" className="btn primary block" disabled={busy}>
            {mode === 'up' ? 'Create account' : mode === 'reset' ? 'Send reset email' : 'Sign in'}
          </button>
          <button type="button" className="btn block" onClick={() => void onGoogle()} disabled={busy}>
            Continue with Google
          </button>
          <div className="row">
            {mode === 'in' ? (
              <button type="button" className="btn" onClick={() => setMode('up')}>
                Create an account
              </button>
            ) : (
              <button type="button" className="btn" onClick={() => setMode('in')}>
                Have an account
              </button>
            )}
            <button type="button" className="btn" onClick={() => setMode(mode === 'reset' ? 'in' : 'reset')}>
              {mode === 'reset' ? 'Back to sign in' : 'Forgot password'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
