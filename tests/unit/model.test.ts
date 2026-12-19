import { describe, expect, it } from 'vitest';
import { defaultFilters, inbox, taskGroup, todayInZone, validDate, visibleTasks } from '../../src/domain/model';
import type { Task, TodoList } from '../../src/domain/model';
import { parseBackup } from '../../src/domain/backup';

const task = (id: string, changes: Partial<Task> = {}): Task => ({
  id, title: 'Water basil', notes: 'Kitchen window', listId: 'inbox', status: 'open', priority: 'none',
  dueDate: null, completedAt: null, deleted: false, sortOrder: 1, subtasks: [], ...changes,
});
const privateList: TodoList = { id: 'list', name: 'Archived', color: 'green', sortOrder: 2, archived: true };

describe('date-only calendars', () => {
  it('uses the workspace time zone at midnight', () => {
    const now = new Date('2026-03-28T23:10:00Z');
    expect(todayInZone('Europe/Amsterdam', now)).toBe('2026-03-29');
    expect(todayInZone('America/Los_Angeles', now)).toBe('2026-03-28');
  });

  it('handles daylight-saving transitions and leap dates', () => {
    expect(todayInZone('Europe/Amsterdam', new Date('2026-03-29T00:59:59Z'))).toBe('2026-03-29');
    expect(todayInZone('Europe/Amsterdam', new Date('2026-03-29T01:00:00Z'))).toBe('2026-03-29');
    expect(todayInZone('Europe/Amsterdam', new Date('2026-10-25T01:00:00Z'))).toBe('2026-10-25');
    expect(validDate('2024-02-29')).toBe(true);
    expect(validDate('2026-02-29')).toBe(false);
    expect(validDate('2026-04-31')).toBe(false);
  });
});

it('derives smart views and status filters from active records', () => {
  const today = '2026-12-19';
  const tasks = [
    task('today', { dueDate: today }),
    task('overdue', { dueDate: '2026-12-18' }),
    task('future', { dueDate: '2026-12-20' }),
    task('undated', { priority: 'high' }),
    task('archived', { listId: 'list', dueDate: today }),
    task('trashed', { deleted: true }),
    task('done', { dueDate: today, status: 'completed', completedAt: 1 }),
  ];
  const lists = [inbox, privateList];
  const due = visibleTasks(tasks, lists, 'today', '', today, defaultFilters).filter((item) => item.status === 'open');
  expect(due.map((item) => [item.id, taskGroup(item, 'today', today)])).toEqual([['overdue', 'Overdue'], ['today', 'Due today']]);
  expect(visibleTasks(tasks, lists, 'today', '', today, { ...defaultFilters, date: 'undated' }).map((item) => item.id)).toEqual(['undated']);
  expect(visibleTasks(tasks, lists, 'upcoming', '', today, defaultFilters).map((item) => item.id)).toEqual(['future']);
  expect(visibleTasks(tasks, lists, 'completed', '', today, defaultFilters).map((item) => item.id)).toEqual(['done']);
  expect(visibleTasks(tasks, lists, 'all', '', today, { ...defaultFilters, search: 'kitchen', priority: 'high' }).map((item) => item.id)).toEqual(['undated']);
  expect(visibleTasks(tasks, lists, 'trash', '', today, defaultFilters).map((item) => item.id)).toEqual(['trashed']);
});

it('validates versioned backup IDs, fields, references and dates', () => {
  const { completedAt, ...record } = task('abcdefghijklmnopqrst', { dueDate: '2026-12-19' });
  expect(completedAt).toBeNull();
  const backup = { schemaVersion: 1, preferences: { displayName: '', theme: 'dark', timeZone: 'Europe/Amsterdam' }, lists: [inbox], tasks: [record] };
  expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
  for (const invalid of [
    { ...backup, schemaVersion: 2 },
    { ...backup, tasks: [record, record] },
    { ...backup, tasks: [{ ...record, id: 'x/y' }] },
    { ...backup, tasks: [{ ...record, listId: 'ABCDEFGHIJKLMNOPQRST' }] },
    { ...backup, tasks: [{ ...record, dueDate: '2026-02-29' }] },
    { ...backup, lists: [{ ...inbox, archived: true }] },
  ]) expect(() => parseBackup(JSON.stringify(invalid))).toThrow();
});
