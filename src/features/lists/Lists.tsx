import { useState } from 'react';
import type { FormEvent } from 'react';
import { Archive, ArrowDown, ArrowUp, ChevronDown, Pencil, Plus, RotateCcw, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Dialog } from '../../components/Dialog';
import { colors } from '../../domain/model';
import type { TodoList } from '../../domain/model';

export function ListEditor({ list, ownEmail, close, save }: {
  list?: TodoList; ownEmail: string | null; close: () => void;
  save: (name: string, color: TodoList['color'], editorEmails: string[]) => void;
}) {
  const [name, setName] = useState(list?.name ?? '');
  const [color, setColor] = useState<TodoList['color']>(list?.color ?? 'violet');
  const [error, setError] = useState('');
  const [emails, setEmails] = useState(list?.sharing?.editorEmails.join(', ') ?? '');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) { setError('Enter a list name.'); return; }
    const editors = [...new Set(emails.split(',').map((email) => email.trim().toLowerCase()).filter(Boolean))];
    if (editors.includes(ownEmail?.toLowerCase() ?? '')) { setError('Use the Google account emails of the people you want to share with.'); return; }
    if (editors.length > 20 || editors.some((email) => email.length > 320)) { setError('Enter up to 20 email addresses.'); return; }
    save(name.trim(), color, editors);
  }
  return <Dialog title={list ? 'Edit list' : 'New list'} onClose={close}>
    <form className="dialog-form" onSubmit={submit}>
      <label>Name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required placeholder="List name" /></label>
      <fieldset className="palette"><legend>Color</legend>
        {colors.map((item) => <label key={item} className={`palette-option ${item === color ? 'selected' : ''}`}>
          <input type="radio" name="color" checked={color === item} value={item} onChange={() => setColor(item)} />
          <span className={`list-dot color-${item}`} />{item}
        </label>)}
      </fieldset>
      {(!list || list.sharing) && <>
        <label>Share with<input type="email" multiple value={emails} onChange={(event) => setEmails(event.target.value)}
          placeholder="name@example.com" aria-describedby="sharing-help" /></label>
        <p id="sharing-help" className="subtle-text">Separate Google account emails with commas. Once approved for Todo, those accounts can open this list and edit its tasks.</p>
      </>}
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button type="submit" className="primary">{list ? 'Save list' : 'Create list'}</button></div>
    </form>
  </Dialog>;
}

export function Lists({ active, archived, uid, showArchived, toggleArchived, create, edit, archive, reorder }: {
  active: TodoList[]; archived: TodoList[]; uid: string; showArchived: boolean; toggleArchived: () => void; create: () => void;
  edit: (list: TodoList) => void; archive: (list: TodoList) => void; reorder: (first: TodoList, second: TodoList) => void;
}) {
  const privateLists = active.filter((list) => !list.sharing);
  const canManage = (list: TodoList) => !list.sharing || list.sharing.ownerUid === uid;
  return <>
    <header className="page-heading heading-actions"><div><h1>Lists</h1><p>Organize your tasks by area.</p></div>
      <button type="button" className="primary" onClick={create}><Plus size={19} /> New list</button></header>
    <ul className="list-management">
      {active.map((list) => <li key={list.id}>
        <Link to={list.id === 'inbox' ? '/inbox' : `/list/${list.id}`}><i className={`list-dot color-${list.color}`} /> <span>{list.name}</span>
          {list.sharing && <Users size={16} role="img" aria-label="Shared list" />}</Link>
        {list.id !== 'inbox' && canManage(list) && <div className="list-actions">
          {!list.sharing && <>
            <button type="button" className="icon-button" disabled={privateLists.indexOf(list) <= 1}
              aria-label={`Move ${list.name} up`} onClick={() => reorder(list, privateLists[privateLists.indexOf(list) - 1])}><ArrowUp size={18} /></button>
            <button type="button" className="icon-button" disabled={privateLists.indexOf(list) === privateLists.length - 1}
              aria-label={`Move ${list.name} down`} onClick={() => reorder(list, privateLists[privateLists.indexOf(list) + 1])}><ArrowDown size={18} /></button>
          </>}
          <button type="button" className="icon-button" aria-label={`Edit list ${list.name}`} onClick={() => edit(list)}><Pencil size={17} /></button>
          <button type="button" className="icon-button" aria-label={`Archive list ${list.name}`} onClick={() => archive(list)}><Archive size={18} /></button>
        </div>}
      </li>)}
    </ul>
    <button className="completed-toggle" type="button" aria-expanded={showArchived} onClick={toggleArchived}><ChevronDown size={18} /> Archived lists</button>
    {showArchived && (archived.length ? <ul className="list-management">
      {archived.map((list) => <li key={list.id}><span className="archived-name"><i className={`list-dot color-${list.color}`} /> {list.name}</span>
        {canManage(list) && <div className="list-actions">
          {list.sharing && <button type="button" className="icon-button" aria-label={`Edit list ${list.name}`} onClick={() => edit(list)}><Pencil size={17} /></button>}
          <button type="button" className="secondary" onClick={() => archive(list)}><RotateCcw size={16} /> Restore</button>
        </div>}</li>)}
    </ul> : <p className="subtle-text">No archived lists available.</p>)}
  </>;
}
