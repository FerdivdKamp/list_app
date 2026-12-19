import { colors, inbox, priorities, themes, validDate, validZone } from './model';
import type { Preferences, Task, TodoList } from './model';

export type BackupTask = Omit<Task, 'completedAt'>;
export interface Backup {
  schemaVersion: 1;
  preferences: Preferences;
  lists: TodoList[];
  tasks: BackupTask[];
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function shape(value: Record<string, unknown>, keys: string[]) {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function enumValue<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (values as readonly string[]).includes(value);
}

function text(value: unknown, min: number, max: number): value is string {
  return typeof value === 'string' && value.trim().length >= min && value.length <= max;
}

function order(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 1e15;
}

const autoId = (value: unknown) => typeof value === 'string' && /^[a-zA-Z0-9]{20}$/.test(value);

function validList(value: unknown): value is TodoList {
  return record(value) && shape(value, ['id', 'name', 'color', 'sortOrder', 'archived']) &&
    (value.id === 'inbox' || autoId(value.id)) && text(value.name, 1, 80) &&
    enumValue(colors, value.color) && order(value.sortOrder) && typeof value.archived === 'boolean' &&
    (value.id !== 'inbox' || (value.name === inbox.name && value.color === inbox.color &&
      value.sortOrder === inbox.sortOrder && !value.archived));
}

function validTask(value: unknown): value is BackupTask {
  if (!record(value) || !shape(value, ['id', 'title', 'notes', 'listId', 'priority', 'dueDate', 'subtasks',
    'status', 'deleted', 'sortOrder']) || !autoId(value.id) || !text(value.title, 1, 200) ||
    !text(value.notes, 0, 10000) || (value.listId !== 'inbox' && !autoId(value.listId)) ||
    !enumValue(priorities, value.priority) || (value.dueDate !== null &&
      (typeof value.dueDate !== 'string' || !validDate(value.dueDate))) ||
    !enumValue(['open', 'completed'], value.status) || typeof value.deleted !== 'boolean' ||
    !order(value.sortOrder) || !Array.isArray(value.subtasks) || value.subtasks.length > 50) return false;

  const ids = new Set<string>();
  return value.subtasks.every((item: unknown) => {
    if (!record(item) || !shape(item, ['id', 'title', 'completed']) ||
      typeof item.id !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(item.id) ||
      ids.has(item.id) || !text(item.title, 1, 200) || typeof item.completed !== 'boolean') return false;
    ids.add(item.id);
    return true;
  });
}

export function parseBackup(raw: string): Backup {
  const data: unknown = JSON.parse(raw);
  if (!record(data) || data.schemaVersion !== 1) throw new Error('Choose a Todo export with schema version 1.');
  if (!shape(data, ['schemaVersion', 'preferences', 'lists', 'tasks'])) throw new Error('The export has unsupported fields.');
  const { preferences, lists, tasks } = data;
  if (!record(preferences) || !shape(preferences, ['displayName', 'timeZone', 'theme']) ||
    !text(preferences.displayName, 0, 200) || typeof preferences.timeZone !== 'string' ||
    !validZone(preferences.timeZone) || !enumValue(themes, preferences.theme)) {
    throw new Error('The export contains invalid preferences.');
  }
  if (!Array.isArray(lists) || !lists.every(validList)) throw new Error('The export contains an invalid list.');
  if (!Array.isArray(tasks) || !tasks.every(validTask)) throw new Error('The export contains an invalid task or checklist.');
  const listIds = new Set(lists.map((list) => list.id));
  if (listIds.size !== lists.length || new Set(tasks.map((task) => task.id)).size !== tasks.length) {
    throw new Error('The export contains duplicate IDs.');
  }
  listIds.add('inbox');
  if (tasks.some((task) => !listIds.has(task.listId))) throw new Error('A task refers to a missing list.');
  return {
    schemaVersion: 1,
    preferences: { displayName: preferences.displayName, timeZone: preferences.timeZone, theme: preferences.theme },
    lists,
    tasks,
  };
}
