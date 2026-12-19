import { useState } from 'react';
import type { FormEvent } from 'react';
import { Download, LogOut, Smartphone, Trash2, Upload } from 'lucide-react';
import { Dialog } from '../../components/Dialog';
import { parseBackup } from '../../domain/backup';
import type { Backup } from '../../domain/backup';
import { themes, validZone } from '../../domain/model';
import type { Preferences } from '../../domain/model';

export function Settings({ preferences, edit, exportData, importData, online, account, trusted, signOut, reset, install }: {
  preferences: Preferences; edit: (values: Partial<Preferences>) => void;
  exportData: () => Promise<Backup>; importData: (backup: Backup) => Promise<void>;
  online: boolean; account: string; trusted: boolean; signOut: () => void; reset: () => void; install: () => void;
}) {
  const [zone, setZone] = useState(preferences.timeZone);
  const [preview, setPreview] = useState<Backup>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');

  function changeZone(event: FormEvent) {
    event.preventDefault();
    const timeZone = zone.trim();
    if (!validZone(timeZone)) { setFailure('Enter a valid time zone, such as Europe/Amsterdam.'); return; }
    setFailure('');
    if (timeZone !== preferences.timeZone) edit({ timeZone });
  }

  async function download() {
    setBusy(true);
    setFailure('');
    try {
      const backup = await exportData();
      const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `todo-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage('Export downloaded.');
    } catch { setFailure('Could not export. Check your connection and try again.'); }
    finally { setBusy(false); }
  }

  async function read(file?: File) {
    if (!file) return;
    setFailure('');
    setMessage('');
    setBusy(true);
    try { setPreview(parseBackup(await file.text())); }
    catch (err) { setFailure(err instanceof SyntaxError ? 'Choose a valid JSON export.' : (err as Error).message); }
    finally { setBusy(false); }
  }

  async function confirmImport() {
    if (!preview) return;
    setBusy(true);
    setFailure('');
    try {
      await importData(preview);
      setPreview(undefined);
      setMessage('Import complete.');
    } catch { setFailure('Import stopped. You can retry with the same file. Records already added are kept.'); }
    finally { setBusy(false); }
  }

  return <>
    <header className="page-heading"><h1>Settings</h1><p>Manage your workspace and device.</p></header>
    <section className="settings-card">
      <h2>Preferences</h2>
      <label>Appearance<select value={preferences.theme} onChange={(event) => edit({ theme: event.target.value as Preferences['theme'] })}>
        {themes.map((theme) => <option key={theme} value={theme}>{theme}</option>)}
      </select></label>
      <form className="timezone" onSubmit={changeZone}>
        <label>Time zone<input value={zone} maxLength={100} onChange={(event) => setZone(event.target.value)} /></label>
        <button type="submit" className="secondary">Save time zone</button>
      </form>
    </section>
    <section className="settings-card">
      <h2>Backup</h2>
      <p>Export your tasks, lists and preferences as JSON. Connect to the internet to export or import.</p>
      <div className="settings-actions">
        <button className="secondary" type="button" onClick={download} disabled={!online || busy}><Download size={18} /> Export JSON</button>
        <label className="secondary file-label"><Upload size={18} /> Import JSON
          <input type="file" aria-label="Import JSON" accept=".json,application/json" disabled={!online || busy}
            onChange={(event) => { void read(event.target.files?.[0]); event.target.value = ''; }} />
        </label>
      </div>
      {message && <p role="status">{message}</p>}
    </section>
    <section className="settings-card">
      <h2>Account and device</h2>
      <p>{account}</p>
      <p>{trusted ? 'Offline storage enabled for this trusted device.' : 'Task data is cached for this session.'}</p>
      <div className="settings-actions">
        <button type="button" className="secondary" onClick={install}><Smartphone size={17} /> Install Todo</button>
        {trusted && <button type="button" className="secondary" onClick={reset}><Trash2 size={17} /> Clear local data</button>}
        <button type="button" className="secondary" onClick={signOut}><LogOut size={17} /> Sign out</button>
      </div>
    </section>
    {failure && !preview && <p className="error-text" role="alert">{failure}</p>}
    {preview && <Dialog title="Confirm import" onClose={() => { if (!busy) setPreview(undefined); }}>
      <p>The file contains {preview.tasks.length} tasks and {preview.lists.length} lists. Existing IDs are skipped. The file’s preferences will replace yours.</p>
      {failure && <p className="error-text" role="alert">{failure}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary" disabled={busy} onClick={() => setPreview(undefined)}>Cancel</button>
        <button type="button" className="primary" disabled={busy || !online} onClick={confirmImport}>{busy ? 'Importing…' : 'Import'}</button>
      </div>
    </Dialog>}
  </>;
}
