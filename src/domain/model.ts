export const priorities = ['none', 'low', 'medium', 'high'] as const;
export const themes = ['system', 'light', 'dark'] as const;
export const colors = ['violet', 'blue', 'green', 'amber', 'rose', 'slate'] as const;
export type Priority = typeof priorities[number];
export type Theme = typeof themes[number];
export type ListColor = typeof colors[number];

export interface Preferences {
  displayName: string;
  timeZone: string;
  theme: Theme;
}

export interface TodoList {
  id: string;
  name: string;
  color: ListColor;
  sortOrder: number;
  archived: boolean;
  sharing?: { ownerUid: string; editorEmails: string[] };
}

export function isSharedListId(id: string) {
  return id.startsWith('shared:');
}

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
}

export interface TaskFields {
  title: string;
  notes: string;
  listId: string;
  priority: Priority;
  dueDate: string | null;
  subtasks: Subtask[];
}

export interface Task extends TaskFields {
  id: string;
  status: 'open' | 'completed';
  completedAt: number | null;
  deleted: boolean;
  sortOrder: number;
}

export const inbox: TodoList = { id: 'inbox', name: 'Inbox', color: 'violet', sortOrder: 0, archived: false };
export const defaultPreferences = (displayName = ''): Preferences => ({
  displayName: displayName.slice(0, 200),
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  theme: 'system',
});

export function validZone(zone: string) {
  if (!zone || zone.length > 100 || zone.startsWith('+') || zone.startsWith('-')) return false;
  try {
    return Boolean(new Intl.DateTimeFormat('en', { timeZone: zone }));
  } catch {
    return false;
  }
}

export function todayInZone(timeZone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: validZone(timeZone) ? timeZone : 'UTC',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((value) => value.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function validDate(value: string) {
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function formatDate(value: string, options: { long?: boolean; year?: boolean } = {}) {
  return new Intl.DateTimeFormat(undefined, {
    timeZone: 'UTC', weekday: options.long ? 'long' : undefined, month: options.long ? 'long' : 'short',
    day: 'numeric', year: options.year ? 'numeric' : undefined,
  }).format(new Date(`${value}T00:00:00Z`));
}

export type View = 'inbox' | 'today' | 'upcoming' | 'all' | 'completed' | 'trash' | 'lists' | 'settings' | 'list';
export type Filters = {
  search: string;
  priority: Priority | '';
  list: string;
  date: 'overdue' | 'today' | 'future' | 'undated' | '';
  status: 'open' | 'completed' | 'both';
};
export const defaultFilters: Filters = { search: '', priority: '', list: '', date: '', status: 'open' };

export function visibleTasks(tasks: Task[], lists: TodoList[], view: View, listId: string, today: string, filters: Filters) {
  const active = new Set(lists.filter((list) => !list.archived).map((list) => list.id));
  const search = filters.search.trim().toLocaleLowerCase();
  return tasks.filter((task) => {
    if (view === 'trash') return task.deleted;
    if (task.deleted || !active.has(task.listId)) return false;
    if (view === 'completed' && task.status !== 'completed') return false;
    if (view === 'upcoming' && (task.status !== 'open' || !task.dueDate || task.dueDate <= today)) return false;
    if (view === 'inbox' && task.listId !== 'inbox') return false;
    if (view === 'list' && task.listId !== listId) return false;
    if (view === 'today' && (filters.date === 'undated' ? task.dueDate !== null : !task.dueDate || task.dueDate > today)) return false;
    if (filters.list && task.listId !== filters.list) return false;
    if (filters.priority && task.priority !== filters.priority) return false;
    if (filters.date === 'undated' && task.dueDate) return false;
    if (filters.date === 'overdue' && (task.status !== 'open' || !task.dueDate || task.dueDate >= today)) return false;
    if (filters.date === 'today' && task.dueDate !== today) return false;
    if (filters.date === 'future' && (!task.dueDate || task.dueDate <= today)) return false;
    return !search || `${task.title}\n${task.notes}`.toLocaleLowerCase().includes(search);
  }).sort((a, b) => view === 'completed'
    ? (b.completedAt ?? b.sortOrder) - (a.completedAt ?? a.sortOrder) || b.id.localeCompare(a.id)
    : (a.dueDate ?? '9999-99-99').localeCompare(b.dueDate ?? '9999-99-99') || b.sortOrder - a.sortOrder || a.id.localeCompare(b.id));
}

export function taskGroup(task: Task, view: View, today: string): string {
  if (view === 'upcoming' && task.dueDate) return formatDate(task.dueDate, { long: true, year: task.dueDate.slice(0, 4) !== today.slice(0, 4) });
  if (view !== 'today') return 'Tasks';
  if (!task.dueDate) return 'No date';
  return task.dueDate < today ? 'Overdue' : 'Due today';
}
