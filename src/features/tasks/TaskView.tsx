import { useState } from 'react';
import type { FormEvent, RefObject } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronRight, CircleCheck, ListTodo, Plus, Search, SlidersHorizontal, Undo2 } from 'lucide-react';
import { defaultFilters, formatDate, isSharedListId, priorities, taskGroup, validDate } from '../../domain/model';
import type { Filters, Task, TaskFields, TodoList, View } from '../../domain/model';

export function QuickCapture({ lists, listId, today, input, create }: {
  lists: TodoList[]; listId: string; today: string | null;
  input: RefObject<HTMLInputElement | null>; create: (fields: TaskFields) => void;
}) {
  const [title, setTitle] = useState('');
  const [options, setOptions] = useState(false);
  const [list, setList] = useState(listId);
  const [chosenDate, setDate] = useState<string>();
  const date = chosenDate ?? today ?? '';
  const [priority, setPriority] = useState<TaskFields['priority']>('none');
  const [error, setError] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) { input.current?.focus(); return; }
    if (date && !validDate(date)) { setError('Enter a valid due date.'); return; }
    const available = lists.some((item) => item.id === list);
    if (!available && isSharedListId(list)) { setOptions(true); setError('Choose an available list.'); return; }
    create({ title: title.trim(), notes: '', listId: available ? list : 'inbox',
      priority, dueDate: date || null, subtasks: [] });
    setTitle('');
    setError('');
  }

  return (
    <form className="capture" onSubmit={submit}>
      <div className="capture-row">
        <Plus size={22} className="capture-icon" aria-hidden="true" />
        <input ref={input} aria-label="Task title" placeholder="Add a task…" maxLength={200} value={title}
          onChange={(event) => setTitle(event.target.value)} />
        <button type="button" className="icon-button" aria-label="Task options" aria-expanded={options} onClick={() => setOptions(!options)}>
          <CalendarDays size={19} />
        </button>
        <button type="submit" className="primary capture-add">Add task</button>
      </div>
      {options && <div className="capture-options">
        <label>List<select value={list} onChange={(event) => setList(event.target.value)}>
          {!lists.some((item) => item.id === list) && <option value={list} disabled>List unavailable</option>}
          {lists.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>Due date<input aria-label="Quick capture due date" type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label>Priority<select value={priority} onChange={(event) => setPriority(event.target.value as TaskFields['priority'])}>
          {priorities.map((item) => <option key={item} value={item}>{item === 'none' ? 'No priority' : item}</option>)}
        </select></label>
      </div>}
      {error && <p className="error-text capture-error" role="alert">{error}</p>}
    </form>
  );
}

export function TaskFilters({ value, onChange, lists, view }: {
  value: Filters; onChange: (filters: Filters) => void; lists: TodoList[]; view: View;
}) {
  const [expanded, setExpanded] = useState(false);
  const count = Number(Boolean(value.priority)) + Number(Boolean(value.list)) +
    Number(Boolean(value.date)) + Number(value.status !== 'open');

  return (
    <div className="filters">
      <div className="toolbar">
        <label className="search-field"><Search size={17} aria-hidden="true" />
          <input type="search" aria-label="Search tasks" placeholder="Search tasks" value={value.search}
            onChange={(event) => onChange({ ...value, search: event.target.value })} />
        </label>
        <button type="button" className={`secondary filter-toggle ${count ? 'filter-active' : ''}`}
          aria-expanded={expanded} onClick={() => setExpanded(!expanded)}><SlidersHorizontal size={17} /> Filters{count ? ` (${count})` : ''}</button>
      </div>
      {expanded && <div className="filter-fields">
        {view !== 'inbox' && view !== 'list' && <label>List<select value={value.list} onChange={(event) => onChange({ ...value, list: event.target.value })}>
          <option value="">All lists</option>
          {lists.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select></label>}
        <label>Due date<select value={value.date} onChange={(event) => onChange({ ...value, date: event.target.value as Filters['date'] })}>
          <option value="">Any date</option>
          {view !== 'upcoming' && <>
            <option value="overdue">Overdue</option><option value="today">Today</option><option value="undated">No date</option>
          </>}
          {view !== 'today' && <option value="future">Future</option>}
        </select></label>
        <label>Priority<select value={value.priority} onChange={(event) => onChange({ ...value, priority: event.target.value as Filters['priority'] })}>
          <option value="">Any priority</option>
          {priorities.map((item) => <option key={item} value={item}>{item === 'none' ? 'No priority' : item}</option>)}
        </select></label>
        {view !== 'completed' && view !== 'upcoming' && <label>Status<select value={value.status} onChange={(event) => onChange({ ...value, status: event.target.value as Filters['status'] })}>
          <option value="open">Open</option><option value="completed">Completed</option><option value="both">All statuses</option>
        </select></label>}
        <button className="text-button" type="button" onClick={() => onChange(defaultFilters)}>Reset</button>
      </div>}
    </div>
  );
}

function TaskRow({ task, list, today, selected, select, complete, restore }: {
  task: Task; list?: TodoList; today: string; selected: boolean;
  select: () => void; complete: () => void; restore: () => void;
}) {
  const completed = task.status === 'completed';
  return (
    <li className={`task-row ${selected ? 'task-selected' : ''} ${completed ? 'task-completed' : ''}`}>
      {!task.deleted && <button type="button" className="task-check" role="checkbox" aria-checked={completed}
        aria-label={`Complete ${task.title}`} onClick={complete}><span>{completed && <Check size={14} strokeWidth={3} />}</span></button>}
      <button type="button" className="task-name" onClick={select} aria-label={`Open ${task.title}`}>
        <span className="task-title">{task.title}</span>
        <span className="task-meta">
          {list && <span><i className={`list-dot color-${list.color}`} />{list.name}</span>}
          {task.dueDate && <span className={`task-date ${!completed && task.dueDate < today ? 'overdue' : ''}`}><CalendarDays size={13} />{formatDate(task.dueDate, { year: task.dueDate.slice(0, 4) !== today.slice(0, 4) })}</span>}
          {task.priority !== 'none' && <span className={`priority priority-${task.priority}`}>{task.priority} priority</span>}
          {task.subtasks.length > 0 && <span>{task.subtasks.filter((item) => item.completed).length}/{task.subtasks.length} steps</span>}
        </span>
        {!task.deleted && <span className="task-chevron" aria-hidden="true"><ChevronRight size={17} /></span>}
      </button>
      {task.deleted && <button type="button" className="secondary row-restore" onClick={restore}><Undo2 size={16} /> Restore</button>}
    </li>
  );
}

const emptyCopy: Partial<Record<View, [string, string]>> = {
  inbox: ['Your inbox is clear', 'Add a task above to capture something for later.'],
  today: ['Nothing due today', 'Tasks due today and overdue tasks will show up here.'],
  upcoming: ['Nothing coming up', 'Give a task a future due date to see it here.'],
  completed: ['No completed tasks', 'Check off a task and it will appear here.'],
  trash: ['Trash is empty', 'Tasks you move to trash will be available here to restore.'],
};

export function TaskResults({ tasks, view, today, lists, selected, select, complete, restore, filtered, loading }: {
  tasks: Task[]; view: View; today: string; lists: TodoList[]; selected?: string;
  select: (task: Task) => void; complete: (task: Task) => void; restore: (task: Task) => void;
  filtered?: boolean; loading?: boolean;
}) {
  if (!tasks.length) {
    if (loading) return <p className="loading" role="status">Loading tasks…</p>;
    const [title, copy] = filtered ? ['No matching tasks', 'Try changing your search or filters.'] :
      emptyCopy[view] ?? ['No tasks yet', 'Add a task to get started.'];
    const Icon = view === 'completed' ? CircleCheck : ListTodo;
    return <div className="empty-state"><span className="empty-icon"><Icon size={28} strokeWidth={1.6} /></span><h2>{title}</h2><p>{copy}</p></div>;
  }
  const groups = new Map<string, { label: string; items: Task[] }>();
  const byId = new Map(lists.map((list) => [list.id, list]));
  for (const task of tasks) {
    const label = taskGroup(task, view, today);
    const key = view === 'upcoming' ? task.dueDate ?? label : label;
    const group = groups.get(key);
    if (group) group.items.push(task);
    else groups.set(key, { label, items: [task] });
  }
  return <div className="task-results">{Array.from(groups, ([key, { label, items }]) => (
    <section key={key} className="task-group" aria-label={label}>
      <h2>{label}<span>{items.length}</span></h2>
      <ul>{items.map((task) => <TaskRow key={task.id} task={task} today={today} list={byId.get(task.listId)}
        selected={selected === task.id} select={() => select(task)} complete={() => complete(task)} restore={() => restore(task)} />)}</ul>
    </section>
  ))}</div>;
}

export function CompletedToggle({ open, onClick }: { open: boolean; onClick: () => void }) {
  const Icon = open ? ChevronDown : ChevronRight;
  return <button type="button" className="completed-toggle" aria-expanded={open} onClick={onClick}><Icon size={18} /> Completed</button>;
}
