import { useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Dialog } from '../components/Dialog';

interface InstallEvent extends Event { prompt(): Promise<void> }

export function useInstall() {
  const opportunity = useRef<InstallEvent>(null);
  const [guidance, setGuidance] = useState(false);
  const [suggest, setSuggest] = useState(false);
  useEffect(() => {
    function offer(event: Event) {
      event.preventDefault();
      opportunity.current = event as InstallEvent;
      try { setSuggest(localStorage.getItem('todo-install-seen') !== 'true'); }
      catch { setSuggest(true); }
    }
    function installed() {
      opportunity.current = null;
      setSuggest(false);
      setGuidance(false);
    }
    window.addEventListener('beforeinstallprompt', offer);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', offer);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  function dismiss() {
    setSuggest(false);
    try { localStorage.setItem('todo-install-seen', 'true'); } catch { /* Optional preference. */ }
  }

  function install() {
    const event = opportunity.current;
    opportunity.current = null;
    dismiss();
    if (event) void event.prompt().catch(() => setGuidance(true));
    else setGuidance(true);
  }

  return {
    install,
    banner: suggest && <div className="notice install-notice"><span>Open Todo from your home screen.</span>
      <button className="text-button" type="button" onClick={install}>Install</button>
      <button className="text-button" type="button" onClick={dismiss}>Dismiss</button></div>,
    dialog: guidance && <Dialog title="Install Todo" onClose={() => setGuidance(false)}>
      <p>In Chrome on Android, open the browser menu and choose Install app or Add to Home screen. On desktop Chrome, look for the install icon in the address bar.</p>
    </Dialog>,
  };
}

export function PwaUpdate({ hasPending }: { hasPending: boolean }) {
  const { needRefresh: [refresh, setRefresh], updateServiceWorker } = useRegisterSW();
  if (!refresh) return null;
  return <div className="update-notice notice" role="status">
    <span>{hasPending ? 'Update available after your changes sync.' : 'A Todo update is available.'}</span>
    <button className="text-button" type="button" disabled={hasPending} onClick={() => void updateServiceWorker(true)}>Reload</button>
    <button className="text-button" type="button" onClick={() => setRefresh(false)}>Dismiss</button>
  </div>;
}
