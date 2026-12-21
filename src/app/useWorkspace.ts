import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { workspaceRepository } from '../data/repositories';
import type { SyncMetadata } from '../data/repositories';
import { defaultPreferences } from '../domain/model';
import type { Preferences, Task, TodoList } from '../domain/model';

export const pageSize = 50;

export function useWorkspace(user: User, completedSize: number, trashEnabled: boolean, archiveEnabled: boolean) {
  const { uid, displayName } = user;
  const sharingEmail = user.emailVerified && user.providerData.some(({ providerId }) => providerId === 'google.com')
    ? user.email?.toLowerCase() ?? null : null;
  const repository = useMemo(() => workspaceRepository(uid), [uid]);
  const [preferences, setPreferences] = useState<Preferences>();
  const [open, setOpen] = useState<Task[]>([]);
  const [completed, setCompleted] = useState<Task[]>([]);
  const [trash, setTrash] = useState<Task[]>([]);
  const [active, setActive] = useState<TodoList[]>([]);
  const [archived, setArchived] = useState<TodoList[]>([]);
  const [shared, setShared] = useState<{ lists: TodoList[]; tasks: Task[] }>({ lists: [], tasks: [] });
  const [metadata, setMetadata] = useState<Record<string, SyncMetadata>>({});
  const [pending, setPending] = useState(0);
  const [error, setError] = useState('');
  const [failedWrite, setFailedWrite] = useState<(() => Promise<unknown>)>();
  const [revision, retry] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const bootstrapping = useRef(false);
  const completedEnabled = completedSize > 0;
  const completedObserver = useRef<ReturnType<typeof repository.taskRepository.observeCompleted>>(null);

  const failed = useCallback((err: Error) => {
    const code = 'code' in err ? err.code : '';
    setError(code === 'permission-denied' ? 'Firebase denied this action. Check your connection and account, then retry.' :
      code === 'failed-precondition' ? 'Firebase could not read this view. Check that the Firestore indexes are ready, then retry.' :
      'Firebase could not finish this action. Check your connection and try again.');
  }, []);

  const write = useCallback((action: () => Promise<unknown>) => {
    setPending((count) => count + 1);
    setError('');
    setFailedWrite(undefined);
    void Promise.resolve().then(action).catch((err: Error) => {
      setFailedWrite(() => action);
      failed(err);
    }).finally(() => setPending((count) => count - 1));
  }, [failed]);

  const note = useCallback((key: string, value: SyncMetadata) => {
    setMetadata((previous) => ({ ...previous, [key]: value }));
  }, []);

  useEffect(() => {
    return repository.observeShared(sharingEmail, (value, meta) => {
      setShared(value);
      note('shared', meta);
    }, failed);
  }, [repository, sharingEmail, failed, note, revision]);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  useEffect(() => {
    const stopPreferences = repository.preferencesRepository.observe((value, meta) => {
      setPreferences(value);
      note('profile', meta);
    }, failed);
    const stopLists = repository.listRepository.observeActive((value, meta) => {
      setActive(value.sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)));
      note('lists', meta);
    }, failed);
    const stopTasks = repository.taskRepository.observeOpen((value, meta) => {
      setOpen(value);
      note('open', meta);
    }, failed);
    return () => { stopPreferences(); stopLists(); stopTasks(); };
  }, [repository, failed, note, revision]);

  const hasInbox = active.some((list) => list.id === 'inbox');
  useEffect(() => {
    if (metadata.profile?.fromCache !== false || metadata.lists?.fromCache !== false ||
        (preferences && hasInbox) || bootstrapping.current || !online) return;
    bootstrapping.current = true;
    write(async () => {
      try { await repository.bootstrap(displayName ?? ''); }
      finally { bootstrapping.current = false; }
    });
  }, [repository, displayName, preferences, hasInbox, metadata.profile, metadata.lists, online, write, revision]);

  useEffect(() => {
    if (!completedEnabled) return;
    const observer = repository.taskRepository.observeCompleted(pageSize, (value, meta) => {
      setCompleted(value);
      note('completed', meta);
    }, failed);
    completedObserver.current = observer;
    return () => { observer.close(); completedObserver.current = null; };
  }, [completedEnabled, repository, failed, note, revision]);

  useEffect(() => {
    if (completedEnabled) completedObserver.current?.setPageCount(completedSize / pageSize);
  }, [completedEnabled, completedSize, revision]);

  useEffect(() => {
    if (!trashEnabled) return;
    return repository.taskRepository.observeTrash((value, meta) => {
      setTrash(value);
      note('trash', meta);
    }, failed);
  }, [trashEnabled, repository, failed, note, revision]);

  useEffect(() => {
    if (!archiveEnabled) return;
    return repository.listRepository.observeArchived(setArchived, failed);
  }, [archiveEnabled, repository, failed, revision]);

  const relevant = ['profile', 'lists', 'open', 'shared', ...(completedSize ? ['completed'] : []), ...(trashEnabled ? ['trash'] : [])];
  const hasPending = pending > 0 || relevant.some((key) => metadata[key]?.hasPendingWrites);
  const ready = Boolean(preferences && hasInbox);
  const sync = error ? 'Action failed' : !online ? (hasPending ? 'Offline · changes queued' : 'Offline · cached')
    : relevant.some((key) => metadata[key]?.fromCache !== false) ? (ready ? 'Cached · connecting' : 'Connecting')
    : hasPending ? 'Syncing' : 'Online';

  return {
    repository, ready, preferences: preferences ?? defaultPreferences(displayName ?? ''),
    active: [...active, ...shared.lists.filter((list) => !list.archived)],
    archived: [...archived, ...shared.lists.filter((list) => list.archived)],
    sharedTasks: shared.tasks,
    open: [...open, ...shared.tasks.filter((task) => !task.deleted && task.status === 'open')],
    completed: completedSize ? [...completed, ...shared.tasks.filter((task) => !task.deleted && task.status === 'completed')] : [],
    moreCompleted: completed.length >= completedSize && completed.length > 0,
    trash: trashEnabled ? [...trash, ...shared.tasks.filter((task) => task.deleted)] : [],
    online, hasPending, sync, error, write,
    completedReady: Boolean(metadata.completed), trashReady: Boolean(metadata.trash), failedWrite,
    clearError() { setError(''); setFailedWrite(undefined); },
    retry() { setError(''); setFailedWrite(undefined); retry((value) => value + 1); },
  };
}
