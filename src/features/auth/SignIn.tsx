import { useEffect, useState } from 'react';
import { ArrowRight, Cloud, LockKeyhole } from 'lucide-react';
import { Brand } from '../../components/Brand';
import { authService, trustedDevice, useEmulators } from '../../data/firebase';

export function SignIn() {
  const [trusted, setTrusted] = useState(trustedDevice);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => {
    try {
      const message = sessionStorage.getItem('todo-reset-error') ?? '';
      sessionStorage.removeItem('todo-reset-error');
      return message;
    } catch { return ''; }
  });
  useEffect(() => { document.documentElement.dataset.theme = 'system'; }, []);

  async function signIn() {
    setBusy(true);
    setError('');
    try { await authService.signIn(trusted); }
    catch (err) {
      const code = err && typeof err === 'object' && 'code' in err ? err.code : '';
      setError(code === 'auth/popup-blocked' ? 'Allow pop-ups for this site and try again.' :
        code === 'auth/popup-closed-by-user' ? 'Sign-in was closed. Try again when you’re ready.' :
        'Could not sign in. Check your connection and Firebase setup, then try again.');
    } finally { setBusy(false); }
  }

  return (
    <main className="signin-layout">
      <section className="signin-card">
        <Brand />
        <h1>Your personal task space</h1>
        <p>Sign in with Google. New accounts need approval from the site owner.</p>
        {useEmulators && <p className="notice">Local mode. Use a test account in the Firebase sign-in window.</p>}
        <button className="primary sign-in-button" type="button" onClick={signIn} disabled={busy}>
          {busy ? 'Opening sign-in…' : 'Continue with Google'} <ArrowRight size={18} />
        </button>
        <label className="check-label trust-label">
          <input type="checkbox" checked={trusted} onChange={(event) => {
            const checked = event.target.checked;
            if (!checked && trustedDevice()) {
              void authService.reset().catch(() => setError('Close other Todo tabs, then try clearing local data again.'));
            } else setTrusted(checked);
          }} />
          <span>Keep tasks available offline on this trusted device</span>
        </label>
        {error && <p className="error-text" role="alert">{error}</p>}
        {trustedDevice() && <button className="text-button" type="button" onClick={() => {
          void authService.reset().catch(() => {
            setError('Close other Todo tabs, then try clearing local data again.');
          });
        }}>Clear local data</button>}
        <div className="signin-footer"><span><LockKeyhole size={15} /> Private workspace</span><span><Cloud size={16} /> Syncs across devices</span></div>
      </section>
    </main>
  );
}
