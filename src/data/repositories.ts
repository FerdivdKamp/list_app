import {
  collection, doc, documentId, getDocFromServer, getDocsFromServer, limit, onSnapshot, orderBy, query, runTransaction,
  serverTimestamp, startAfter, updateDoc, setDoc, Timestamp, where, writeBatch, waitForPendingWrites,
} from 'firebase/firestore';
import type { DocumentData, DocumentSnapshot, Query, SnapshotMetadata } from 'firebase/firestore';
import { firestore } from './firebase';
import { defaultPreferences, inbox, validZone } from '../domain/model';
import type { Preferences, Task, TaskFields, TodoList } from '../domain/model';
import type { Backup, BackupTask } from '../domain/backup';

export type SyncMetadata = Pick<SnapshotMetadata, 'fromCache' | 'hasPendingWrites'>;
type Observer<T> = (result: T, state: SyncMetadata) => void;
type Failure = (error: Error) => void;

function readList(snapshot: DocumentSnapshot): TodoList {
  const data = snapshot.data({ serverTimestamps: 'estimate' }) as Omit<TodoList, 'id' | 'archived'> & { archivedAt: unknown };
  return { id: snapshot.id, name: data.name, color: data.color, sortOrder: data.sortOrder, archived: data.archivedAt != null };
}

function readTask(snapshot: DocumentSnapshot): Task {
  const data = snapshot.data({ serverTimestamps: 'estimate' }) as TaskFields & {
    status: Task['status']; completedAt: { toMillis(): number } | null; deletedAt: unknown; sortOrder: number;
  };
  const { title, notes, priority, listId, dueDate, subtasks, status, sortOrder } = data;
  return {
    id: snapshot.id, title, notes, priority, listId, dueDate,
    subtasks: subtasks.flatMap((item) => item && typeof item.id === 'string' &&
      typeof item.title === 'string' && typeof item.completed === 'boolean'
      ? [{ id: item.id, title: item.title, completed: item.completed }] : []),
    status, sortOrder, completedAt: data.completedAt?.toMillis() ?? null, deleted: data.deletedAt != null,
  };
}

function readPreferences(snapshot: DocumentSnapshot): Preferences | undefined {
  const data = snapshot.data() as Preferences | undefined;
  if (!data) return;
  const { displayName, timeZone, theme } = data;
  return { displayName, timeZone: validZone(timeZone) ? timeZone : defaultPreferences().timeZone, theme };
}

function subscribe<T>(source: Query, read: (snapshot: DocumentSnapshot) => T, next: Observer<T[]>, fail: Failure) {
  return onSnapshot(source, { includeMetadataChanges: true }, (snapshot) => {
    next(snapshot.docs.map(read), snapshot.metadata);
  }, fail);
}

function completedPages(source: Query, size: number, next: Observer<Task[]>, fail: Failure) {
  type Cursor = { time: Timestamp; id: string };
  type Page = { stop: () => void; tasks: Task[]; last?: Cursor; state: SyncMetadata };
  const pages: Page[] = [];
  let requested = 1;

  function trim(length: number) {
    pages.splice(length).forEach((page) => page.stop());
  }

  function extend() {
    const previous = pages.at(-1);
    if (pages.length >= requested || (previous && !previous.last)) return;
    const page: Page = { stop: () => {}, tasks: [], state: { fromCache: true, hasPendingWrites: false } };
    pages.push(page);
    const bounds = previous?.last ? query(source, startAfter(previous.last.time, previous.last.id), limit(size)) : query(source, limit(size));
    page.stop = onSnapshot(bounds, { includeMetadataChanges: true }, (result) => {
      const last = result.docs.at(-1);
      const time = last?.get('completedAt', { serverTimestamps: 'estimate' }) as Timestamp | undefined;
      const cursor = result.size === size && last && time ? { id: last.id, time } : undefined;
      if (page.last?.id !== cursor?.id || (page.last && cursor && !page.last.time.isEqual(cursor.time))) {
        trim(pages.indexOf(page) + 1);
      }
      page.last = cursor;
      page.tasks = result.docs.map(readTask);
      page.state = result.metadata;
      const combined = new Map<string, Task>();
      for (const entry of pages) entry.tasks.forEach((task) => combined.set(task.id, task));
      next([...combined.values()], {
        fromCache: pages.some((entry) => entry.state.fromCache),
        hasPendingWrites: pages.some((entry) => entry.state.hasPendingWrites),
      });
      extend();
    }, fail);
  }

  extend();
  return {
    setPageCount(count: number) {
      requested = count;
      trim(count);
      extend();
    },
    close: () => trim(0),
  };
}

const timestamps = () => ({ createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
const listData = ({ name, color, sortOrder, archived }: Omit<TodoList, 'id'>) => ({
  name, color, sortOrder, archivedAt: archived ? serverTimestamp() : null, ...timestamps(),
});
const taskData = ({ id, deleted, status, ...fields }: BackupTask) => ({
  id,
  data: { ...fields, status, completedAt: status === 'completed' ? serverTimestamp() : null,
    deletedAt: deleted ? serverTimestamp() : null, ...timestamps() },
});

export function workspaceRepository(uid: string) {
  const db = firestore();
  const profile = doc(db, 'users', uid);
  const lists = collection(profile, 'lists');
  const tasks = collection(profile, 'tasks');
  const edit = (source: typeof lists, id: string, values: DocumentData) =>
    updateDoc(doc(source, id), { ...values, updatedAt: serverTimestamp() });

  const taskRepository = {
    observeOpen(next: Observer<Task[]>, fail: Failure) {
      return subscribe(query(tasks, where('deletedAt', '==', null), where('status', '==', 'open')), readTask, next, fail);
    },
    observeCompleted(size: number, next: Observer<Task[]>, fail: Failure) {
      const source = query(tasks, where('deletedAt', '==', null), where('status', '==', 'completed'),
        orderBy('completedAt', 'desc'), orderBy(documentId(), 'desc'));
      return completedPages(source, size, next, fail);
    },
    observeTrash(next: Observer<Task[]>, fail: Failure) {
      return subscribe(query(tasks, where('deletedAt', '>', nullTimestamp)), readTask, next, fail);
    },
    create(fields: TaskFields) {
      const ref = doc(tasks);
      return setDoc(ref, taskData({ ...fields, id: ref.id, status: 'open', deleted: false, sortOrder: Date.now() }).data);
    },
    edit: (id: string, changes: Partial<TaskFields>) => edit(tasks, id, changes),
    complete: (id: string, completed: boolean) => edit(tasks, id, {
      status: completed ? 'completed' : 'open', completedAt: completed ? serverTimestamp() : null,
    }),
    trash: (id: string, deleted: boolean) => edit(tasks, id, { deletedAt: deleted ? serverTimestamp() : null }),
  };

  const listRepository = {
    observeActive(next: Observer<TodoList[]>, fail: Failure) {
      return subscribe(query(lists, where('archivedAt', '==', null)), readList, next, fail);
    },
    observeArchived(next: Observer<TodoList[]>, fail: Failure) {
      return subscribe(query(lists, where('archivedAt', '>', nullTimestamp)), readList, next, fail);
    },
    create: (name: string, color: TodoList['color']) =>
      setDoc(doc(lists), listData({ name, color, sortOrder: Date.now(), archived: false })),
    edit: (id: string, changes: Pick<TodoList, 'name' | 'color'>) => edit(lists, id, changes),
    archive: (id: string, archived: boolean) => edit(lists, id, { archivedAt: archived ? serverTimestamp() : null }),
    reorder(first: TodoList, second: TodoList) {
      const batch = writeBatch(db);
      batch.update(doc(lists, first.id), { sortOrder: second.sortOrder, updatedAt: serverTimestamp() });
      batch.update(doc(lists, second.id), { sortOrder: first.sortOrder, updatedAt: serverTimestamp() });
      return batch.commit();
    },
  };

  const preferencesRepository = {
    observe(next: Observer<Preferences | undefined>, fail: Failure) {
      return onSnapshot(profile, { includeMetadataChanges: true }, (snapshot) => {
        next(readPreferences(snapshot), snapshot.metadata);
      }, fail);
    },
    edit: (values: Partial<Preferences>) => updateDoc(profile, { ...values, updatedAt: serverTimestamp() }),
  };

  async function bootstrap(displayName: string) {
    await runTransaction(db, async (transaction) => {
      const inboxRef = doc(lists, inbox.id);
      const [existingProfile, existingInbox] = await Promise.all([transaction.get(profile), transaction.get(inboxRef)]);
      if (!existingProfile.exists()) {
        transaction.set(profile, { ...defaultPreferences(displayName), schemaVersion: 1, ...timestamps() });
      }
      if (!existingInbox.exists()) transaction.set(inboxRef, listData(inbox));
    });
  }

  async function pendingWrites() {
    await waitForPendingWrites(db);
  }

  async function exportData(): Promise<Backup> {
    await pendingWrites();
    const [savedProfile, allLists, allTasks] = await Promise.all([
      getDocFromServer(profile), getDocsFromServer(lists), getDocsFromServer(tasks),
    ]);
    const preferences = readPreferences(savedProfile);
    if (!preferences) throw new Error('Workspace preferences are unavailable.');
    return {
      schemaVersion: 1, preferences, lists: allLists.docs.map(readList),
      tasks: allTasks.docs.map((snapshot) => {
        const { completedAt, ...task } = readTask(snapshot);
        void completedAt;
        return task;
      }),
    };
  }

  async function importData(backup: Backup) {
    // Keep batches small enough for task-reference checks in security rules.
    async function addMissing(source: typeof lists, rows: { id: string; data: DocumentData }[]) {
      for (let start = 0; start < rows.length; start += 15) {
        const group = rows.slice(start, start + 15);
        await runTransaction(db, async (transaction) => {
          const refs = group.map((row) => doc(source, row.id));
          const existing = await Promise.all(refs.map((ref) => transaction.get(ref)));
          refs.forEach((ref, index) => {
            if (!existing[index].exists()) transaction.set(ref, group[index].data);
          });
        });
      }
    }

    await addMissing(lists, backup.lists.map((list) => ({ id: list.id, data: listData(list) })));
    await addMissing(tasks, backup.tasks.map(taskData));
    await preferencesRepository.edit(backup.preferences);
  }

  return { taskRepository, listRepository, preferencesRepository, bootstrap, pendingWrites, exportData, importData };
}

// Timestamp-valued markers sort after Firestore's minimum representable timestamp.
const nullTimestamp = new Timestamp(-62135596800, 0);
