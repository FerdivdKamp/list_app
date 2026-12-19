import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { Dialog } from '../../components/Dialog';
import { priorities, validDate } from '../../domain/model';
import type { Task, TaskFields, TodoList } from '../../domain/model';

export function TaskDetails({ task, lists, onClose, save, trash }: {
  task: Task; lists: TodoList[]; onClose: () => void;
  save: (task: Task, changes: Partial<TaskFields>) => void; trash: (task: Task) => void;
}) {
  const [original] = useState<TaskFields>(() => task);
  const [draft, setDraft] = useState<TaskFields>(() => task);
  const [subtask, setSubtask] = useState('');
  const [error, setError] = useState('');
  const [mobile, setMobile] = useState(() => matchMedia('(max-width: 760px)').matches);
  const title = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const media = matchMedia('(max-width: 760px)');
    const update = () => setMobile(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!mobile) {
      title.current?.focus();
      const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }
  }, [mobile, onClose]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = { ...draft, title: draft.title.trim(),
      subtasks: draft.subtasks.map((item) => ({ ...item, title: item.title.trim() })) };
    if (!next.title) { setError('Enter a task title.'); title.current?.focus(); return; }
    if (next.subtasks.some((item) => !item.title)) { setError('Enter a title for every checklist item.'); return; }
    if (next.dueDate && !validDate(next.dueDate)) { setError('Enter a valid due date.'); return; }
    if (next.listId !== original.listId && !lists.some((list) => list.id === next.listId && !list.archived)) {
      setError('Choose an active list.'); return;
    }
    const changes: Partial<TaskFields> = {};
    for (const field of ['title', 'notes', 'listId', 'priority', 'dueDate'] as const) {
      if (next[field] !== original[field]) Object.assign(changes, { [field]: next[field] });
    }
    if (JSON.stringify(next.subtasks) !== JSON.stringify(original.subtasks)) changes.subtasks = next.subtasks;
    save(task, changes);
  }

  function addSubtask() {
    if (!subtask.trim() || draft.subtasks.length >= 50) return;
    setDraft({ ...draft, subtasks: [...draft.subtasks, { id: crypto.randomUUID(), title: subtask.trim(), completed: false }] });
    setSubtask('');
  }

  const form = <form className="task-editor" onSubmit={submit}>
    {task.deleted && <p className="notice">This task is in trash. Restore it to make changes.</p>}
    <fieldset disabled={task.deleted}>
      <label>Title<input ref={title} value={draft.title} maxLength={200} required onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
      <div className="editor-grid">
        <label>List<select value={draft.listId} onChange={(event) => setDraft({ ...draft, listId: event.target.value })}>
          {!lists.some((list) => list.id === draft.listId && !list.archived) && <option value={draft.listId}>Archived list</option>}
          {lists.filter((list) => !list.archived).map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
        </select></label>
        <label>Priority<select value={draft.priority} onChange={(event) => setDraft({ ...draft, priority: event.target.value as TaskFields['priority'] })}>
          {priorities.map((priority) => <option key={priority} value={priority}>{priority === 'none' ? 'No priority' : priority}</option>)}
        </select></label>
      </div>
      <label>Due date<input type="date" value={draft.dueDate ?? ''} onChange={(event) => setDraft({ ...draft, dueDate: event.target.value || null })} /></label>
      <label>Notes<textarea value={draft.notes} rows={4} maxLength={10000} placeholder="Add notes…" onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
      <div className="checklist">
        <h3>Checklist</h3>
        {draft.subtasks.map((item) => (
          <div className="checklist-row" key={item.id}>
            <input type="checkbox" aria-label={`Complete step ${item.title}`} checked={item.completed} onChange={(event) => setDraft({
              ...draft, subtasks: draft.subtasks.map((entry) => entry.id === item.id ? { ...entry, completed: event.target.checked } : entry),
            })} />
            <input aria-label="Checklist item title" required maxLength={200} value={item.title} onChange={(event) => setDraft({
              ...draft, subtasks: draft.subtasks.map((entry) => entry.id === item.id ? { ...entry, title: event.target.value } : entry),
            })} />
            <button type="button" className="icon-button" aria-label={`Remove step ${item.title}`} onClick={() => setDraft({
              ...draft, subtasks: draft.subtasks.filter((entry) => entry.id !== item.id),
            })}><X size={17} /></button>
          </div>
        ))}
        {draft.subtasks.length < 50 && <div className="checklist-row">
          <input aria-label="New checklist item" placeholder="Add a step…" maxLength={200} value={subtask} onChange={(event) => setSubtask(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addSubtask(); } }} />
          <button type="button" className="icon-button" aria-label="Add checklist item" onClick={addSubtask}><Plus size={20} /></button>
        </div>}
      </div>
    </fieldset>
    {error && <p className="error-text" role="alert">{error}</p>}
    <div className="editor-actions">
      {task.deleted
        ? <button type="button" className="primary" onClick={() => trash(task)}>Restore task</button>
        : <><button type="button" className="icon-button danger" aria-label="Move to trash" onClick={() => trash(task)}><Trash2 size={19} /></button>
          <button type="submit" className="primary">Save changes</button></>}
    </div>
  </form>;

  return mobile ? <Dialog title="Task details" onClose={onClose} className="sheet">{form}</Dialog> :
    <aside className="detail-panel" aria-label="Task details">
      <div className="panel-heading"><h2>Task details</h2><button type="button" className="icon-button" aria-label="Close task details" onClick={onClose}><X size={20} /></button></div>
      {form}
    </aside>;
}
