import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { User } from 'firebase/auth';
import { Brand } from '../../components/Brand';
import { observeAccess, requestAccess } from '../../data/access';
import type { AccessStatus } from '../../data/access';
import { authService } from '../../data/firebase';

export function AccessCard({ title, children }: { title: string; children: ReactNode }) {
  return <main className="signin-layout">
    <section className="signin-card">
      <Brand />
      <h1>{title}</h1>
      {children}
    </section>
  </main>;
}

export function AccessGate({ user, children }: { user: User; children: ReactNode }) {
  const [status, setStatus] = useState<AccessStatus | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { uid, email, emailVerified } = user;

  useEffect(() => observeAccess(uid, setStatus, () => {
    setStatus(undefined);
    setError('Could not check access. Reload the page to try again.');
  }), [uid]);

  async function submit() {
    if (!email || !emailVerified) return;
    setBusy(true);
    setError('');
    try { await requestAccess(uid, email); }
    catch { setError('Could not send your request. Check your connection and try again.'); }
    finally { setBusy(false); }
  }

  if (status === 'approved') return children;

  const canRequest = status === null && email && emailVerified;
  return <AccessCard title={status === 'pending' ? 'Approval pending' : 'Workspace access'}>
    {status === undefined && !error && <p role="status">Checking access. Connect to the internet if this is your first visit on this device.</p>}
    {status === 'pending' && <p role="status">Your request is waiting for the site owner. Todo will open here once you’re approved.</p>}
    {status === null && <p>{canRequest
      ? 'Request access to send the site owner an email for approval.'
      : 'Sign in with a verified Google email address to request access.'}</p>}
    {email && <p>Signed in as <strong>{email}</strong></p>}
    {error && <p className="error-text" role="alert">{error}</p>}
    <div className="access-actions">
      {canRequest && <button className="primary" type="button" disabled={busy} onClick={submit}>
        {busy ? 'Sending request…' : 'Request access'}
      </button>}
      <button className="secondary" type="button" onClick={() => {
        void authService.signOut().catch(() => setError('Could not sign out. Try again.'));
      }}>Sign out</button>
    </div>
  </AccessCard>;
}
