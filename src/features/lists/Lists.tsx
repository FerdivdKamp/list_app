import { useState } from 'react';
import type { FormEvent } from 'react';
import { Archive, ArrowDown, ArrowUp, ChevronDown, Pencil, Plus, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Dialog } from '../../components/Dialog';
import { colors } from '../../domain/model';
import type { TodoList } from '../../domain/model';

export function ListEditor({ list, close, save }: {
  list?: TodoList; close: () => void; save: (name: string, color: TodoList['color']) => void;
}) {
  const [name, setName] = useState(list?.name ?? '');
  const [color, setColor] = useState<TodoList['color']>(list?.color ?? 'violet');
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) { setError('Enter a list name.'); return; }
    save(name.trim(), color);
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
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button type="submit" className="primary">{list ? 'Save list' : 'Create list'}</button></div>
    </form>
  </Dialog>;
}

export function Lists({ active, archived, showArchived, toggleArchived, create, edit, archive, reorder }: {
  active: TodoList[]; archived: TodoList[]; showArchived: boolean; toggleArchived: () => void; create: () => void;
  edit: (list: TodoList) => void; archive: (list: TodoList) => void; reorder: (first: TodoList, second: TodoList) => void;
}) {
  return <>
    <header className="page-heading heading-actions"><div><h1>Lists</h1><p>Organize your tasks by area.</p></div>
      <button type="button" className="primary" onClick={create}><Plus size={19} /> New list</button></header>
    <ul className="list-management">
      {active.map((list, index) => <li key={list.id}>
        <Link to={list.id === 'inbox' ? '/inbox' : `/list/${list.id}`}><i className={`list-dot color-${list.color}`} /> <span>{list.name}</span></Link>
        {list.id !== 'inbox' && <div className="list-actions">
          <button type="button" className="icon-button" disabled={index <= 1} aria-label={`Move ${list.name} up`} onClick={() => reorder(list, active[index - 1])}><ArrowUp size={18} /></button>
          <button type="button" className="icon-button" disabled={index === active.length - 1} aria-label={`Move ${list.name} down`} onClick={() => reorder(list, active[index + 1])}><ArrowDown size={18} /></button>
          <button type="button" className="icon-button" aria-label={`Edit list ${list.name}`} onClick={() => edit(list)}><Pencil size={17} /></button>
          <button type="button" className="icon-button" aria-label={`Archive list ${list.name}`} onClick={() => archive(list)}><Archive size={18} /></button>
        </div>}
      </li>)}
    </ul>
    <button className="completed-toggle" type="button" aria-expanded={showArchived} onClick={toggleArchived}><ChevronDown size={18} /> Archived lists</button>
    {showArchived && (archived.length ? <ul className="list-management">
      {archived.map((list) => <li key={list.id}><span className="archived-name"><i className={`list-dot color-${list.color}`} /> {list.name}</span>
        <button type="button" className="secondary" onClick={() => archive(list)}><RotateCcw size={16} /> Restore</button></li>)}
    </ul> : <p className="subtle-text">No archived lists available.</p>)}
  </>;
}
