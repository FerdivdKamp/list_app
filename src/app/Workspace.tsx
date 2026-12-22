import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Archive, CalendarDays, CalendarRange, CircleCheck, Inbox, Layers3, ListTodo, MoreHorizontal, Plus, Settings2, Trash2, UserCheck } from 'lucide-react';
import { Link, NavLink, Navigate, useLocation, useNavigate } from 'react-router-dom';
import type { User } from 'firebase/auth';
import { Brand } from '../components/Brand';
import { Dialog } from '../components/Dialog';
import { observeAccessOwner, observePendingRequests } from '../data/access';
import { authService, trustedDevice } from '../data/firebase';
import { defaultFilters, formatDate, isSharedListId, todayInZone, visibleTasks } from '../domain/model';
import type { Filters, Task, TodoList, View } from '../domain/model';
import { ListEditor, Lists } from '../features/lists/Lists';
import { Settings } from '../features/settings/Settings';
import { TaskDetails } from '../features/tasks/TaskDetails';
import { CompletedToggle, QuickCapture, TaskFilters, TaskResults } from '../features/tasks/TaskView';
import { PwaUpdate } from './Pwa';
import type { useInstall } from './Pwa';
import { pageSize, useWorkspace } from './useWorkspace';

const taskViews = [
  { view: 'inbox', title: 'Inbox', Icon: Inbox },
  { view: 'today', title: 'Today', Icon: CalendarDays },
  { view: 'upcoming', title: 'Upcoming', Icon: CalendarRange },
  { view: 'all', title: 'All tasks', Icon: Layers3 },
  { view: 'completed', title: 'Completed', Icon: CircleCheck },
] as const;
const utilityViews = [
  { view: 'trash', title: 'Trash', Icon: Trash2 },
  { view: 'settings', title: 'Settings', Icon: Settings2 },
] as const;

function AccessRequestsLink({ count, compact = false }: { count: number | null; compact?: boolean }) {
  return <Link to="/access-requests" className={`access-request-link${compact ? ' icon-button' : ''}`}
    aria-label={count ? `Access requests, ${count} pending` : 'Access requests'}>
    <UserCheck size={19} aria-hidden="true" />
    {!compact && <span>Access requests</span>}
    {Boolean(count) && <span className="access-count" aria-hidden="true">{count}</span>}
  </Link>;
}

function Navigation({ lists, create, user, pendingAccess }: {
  lists: TodoList[]; create: () => void; user: User; pendingAccess: number | null | undefined;
}) {
  return <aside className="sidebar">
    <Brand />
    <nav aria-label="Workspace">
      <div className="nav-section">
        {taskViews.map(({ view, title, Icon }) => <NavLink key={view} to={`/${view}`}><Icon size={19} /><span>{title}</span></NavLink>)}
      </div>
      <div className="nav-section list-nav">
        <div className="nav-label"><NavLink to="/lists">My lists</NavLink><button type="button" className="icon-button" aria-label="New list" onClick={create}><Plus size={19} /></button></div>
        {lists.filter((list) => list.id !== 'inbox').map((list) => <NavLink key={list.id} to={`/list/${list.id}`}>
          <i className={`list-dot color-${list.color}`} /><span>{list.name}</span>
        </NavLink>)}
      </div>
    </nav>
    <div className="sidebar-footer">
      <nav className="nav-section" aria-label="Workspace settings">
        {pendingAccess !== undefined && <AccessRequestsLink count={pendingAccess} />}
        {utilityViews.map(({ view, title, Icon }) => <NavLink key={view} to={`/${view}`}><Icon size={19} /><span>{title}</span></NavLink>)}
      </nav>
      <Link to="/settings" className="account"><span className="avatar">{(user.displayName || user.email || 'T').charAt(0).toUpperCase()}</span>
        <span><strong>{user.displayName || 'Your account'}</strong><small>{user.email}</small></span></Link>
    </div>
  </aside>;
}

function MobileNav() {
  return <nav className="mobile-nav" aria-label="Workspace">
    {[...taskViews.slice(0, 3), { view: 'lists', title: 'Lists', Icon: ListTodo }].map(({ view, title, Icon }) =>
      <NavLink key={view} to={`/${view}`}><Icon size={21} /><span>{title}</span></NavLink>)}
  </nav>;
}

interface Confirmation {
  title: string;
  message: string;
  action: string;
  run: () => void;
}
interface Undo { message: string; run: () => void }

export function Workspace({ user, install }: { user: User; install: ReturnType<typeof useInstall> }) {
  const { pathname, search } = useLocation();
  const [route, listId = ''] = pathname.slice(1).split('/');
  const view = route as View;
  const recognized = ['inbox', 'today', 'upcoming', 'all', 'completed', 'trash', 'lists', 'settings', 'list'].includes(view);
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [showCompleted, setShowCompleted] = useState(false);
  const [completedSize, setCompletedSize] = useState(pageSize);
  const [showArchived, setShowArchived] = useState(false);
  const [selected, setSelected] = useState<Task>();
  const [listEditor, setListEditor] = useState<TodoList | 'new'>();
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [undo, setUndo] = useState<Undo>();
  const [pendingAccess, setPendingAccess] = useState<number | null>();
  const [clock, setClock] = useState(() => Date.now());
  const capture = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement>(null);
  const more = useRef<HTMLDetailsElement>(null);
  const navigate = useNavigate();

  const needsCompleted = view === 'completed' || showCompleted || filters.status !== 'open';
  const workspace = useWorkspace(user, needsCompleted ? completedSize : 0, view === 'trash', view === 'lists' && showArchived);
  const { repository, preferences, active, archived, open, completed, trash, ready, write, sync, online, hasPending } = workspace;
  const today = todayInZone(preferences.timeZone, new Date(clock));
  const currentList = active.find((list) => list.id === listId);

  useLayoutEffect(() => {
    setFilters(defaultFilters);
    setShowCompleted(false);
    setCompletedSize(pageSize);
    setShowArchived(false);
    setSelected(undefined);
  }, [pathname]);

  useEffect(() => {
    document.documentElement.dataset.theme = preferences.theme;
  }, [preferences.theme]);

  useEffect(() => {
    let stopRequests: (() => void) | undefined;
    const hideAccess = () => {
      stopRequests?.();
      stopRequests = undefined;
      setPendingAccess(undefined);
    };
    const stopOwner = observeAccessOwner(user.uid, (owner) => {
      if (!owner) hideAccess();
      else if (!stopRequests) {
        setPendingAccess(null);
        stopRequests = observePendingRequests((requests) => setPendingAccess(requests.length),
          () => setPendingAccess(null));
      }
    }, hideAccess);
    return () => { stopOwner(); stopRequests?.(); };
  }, [user.uid]);

  useEffect(() => {
    const tick = () => setClock(Date.now());
    const timer = setInterval(tick, 15000);
    window.addEventListener('focus', tick);
    return () => { clearInterval(timer); window.removeEventListener('focus', tick); };
  }, []);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(undefined), 8000);
    return () => clearTimeout(timer);
  }, [undo]);

  useEffect(() => {
    if (new URLSearchParams(search).has('capture') && ready) capture.current?.focus();
  }, [ready, search, pathname]);

  const closeDetails = useCallback(() => {
    setSelected(undefined);
    requestAnimationFrame(() => { if (opener.current?.isConnected) opener.current.focus(); });
  }, []);

  if (!recognized) return <Navigate to="/inbox" replace />;
  const allTasks = [...open, ...completed, ...trash];
  const selectedIsShared = selected && isSharedListId(selected.listId);
  const detail = selected && (selectedIsShared
    ? workspace.sharedTasks.find((task) => task.id === selected.id)
    : allTasks.find((task) => task.id === selected.id) ?? selected);
  const filteredTasks = visibleTasks(allTasks, active, view, listId, today, filters);
  const openTasks = filteredTasks.filter((task) => task.status === 'open');
  const completedTasks = filteredTasks.filter((task) => task.status === 'completed');
  const openCount = filters.status === 'completed' ? 0 : openTasks.length;
  const activeFilters = Boolean(filters.search || filters.priority || filters.date || filters.list || filters.status !== 'open');
  const title = view === 'list' ? currentList?.name ?? 'List unavailable' :
    taskViews.find((item) => item.view === view)?.title ?? 'Trash';
  const taskPage = !['settings', 'lists', 'trash', 'completed'].includes(view);
  const collapsible = taskPage && view !== 'upcoming' && filters.status === 'open';

  function select(task: Task) {
    opener.current = document.activeElement as HTMLElement;
    setSelected(task);
  }

  function complete(task: Task) {
    const next = task.status === 'open';
    const update = (value: boolean) => repository.taskRepository.complete(task.id, value);
    write(() => update(next));
    setUndo({ message: next ? 'Task completed' : 'Task reopened', run: () => write(() => update(!next)) });
  }

  function changeTrash(task: Task) {
    const update = (value: boolean) => repository.taskRepository.trash(task.id, value);
    if (task.deleted) { write(() => update(false)); closeDetails(); return; }
    setConfirmation({
      title: 'Move task to trash?', message: task.title, action: 'Move to trash',
      run() {
        write(() => update(true));
        closeDetails();
        setUndo({ message: 'Task moved to trash', run: () => write(() => update(false)) });
      },
    });
  }

  function changeArchive(list: TodoList) {
    if (list.archived) { write(() => repository.listRepository.archive(list.id, false)); return; }
    setConfirmation({
      title: 'Archive this list?', message: `Tasks in “${list.name}” will be hidden until you restore the list.`, action: 'Archive list',
      run() { write(() => repository.listRepository.archive(list.id, true)); },
    });
  }

  function leave(reset: boolean) {
    const run = () => write(reset ? authService.reset : authService.signOut);
    const warn = () => setConfirmation({
      title: reset ? 'Clear local data?' : 'Sign out?',
      message: reset
        ? 'This signs you out and clears the offline cache for this site. Unsynced changes may be lost. Close your other Todo tabs first.'
        : 'Changes may still be waiting to sync. Sign out after reconnecting if you want to keep those changes.',
      action: reset ? 'Clear local data' : 'Sign out', run,
    });
    if (reset || hasPending || !online) { warn(); return; }
    let timer: ReturnType<typeof setTimeout>;
    const timeout = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), 350); });
    void Promise.race([repository.pendingWrites().then(() => true), timeout])
      .then((flushed) => { if (flushed) run(); else warn(); })
      .catch(warn).finally(() => clearTimeout(timer));
  }

  function focusCapture() {
    if (capture.current) capture.current.focus();
    else navigate('/inbox?capture=1');
  }

  const rows = { today, lists: active, selected: detail?.id, select, complete, restore: changeTrash };
  return <div className={`workspace ${detail ? 'workspace-detail' : ''}`}>
    <a className="skip-link" href="#content">Skip to tasks</a>
    <Navigation lists={active} create={() => setListEditor('new')} user={user} pendingAccess={pendingAccess} />
    <header className="mobile-header">
      <Brand />
      <div className="mobile-actions">
        {pendingAccess !== undefined && <AccessRequestsLink count={pendingAccess} compact />}
        <span className="sync-dot" data-state={sync} aria-label={sync} role="status" />
        <details ref={more} className="mobile-more">
          <summary className="icon-button" aria-label="Open more views"><MoreHorizontal size={23} /></summary>
          <nav aria-label="More views">
            {[...taskViews.slice(3), ...utilityViews].map(({ view: target, title: label, Icon }) =>
              <NavLink key={target} to={`/${target}`} onClick={() => { if (more.current) more.current.open = false; }}><Icon size={18} /> {label}</NavLink>)}
          </nav>
        </details>
      </div>
    </header>
    <main id="content" className="main-region">
      <div className="main-content">
        <div className="workspace-top">
          <span>{formatDate(today, { long: true })}</span>
          <span role="status" className="sync-state"><i className="sync-dot" data-state={sync} />{sync}</span>
        </div>
        {workspace.error && <div className="notice error-notice" role="alert">{workspace.error}
          <button type="button" className="text-button" onClick={() => {
            if (workspace.failedWrite) write(workspace.failedWrite);
            else workspace.retry();
          }}>{workspace.failedWrite ? 'Retry change' : 'Retry connection'}</button>
          <button type="button" className="text-button" onClick={workspace.clearError}>Dismiss</button>
        </div>}
        {!ready ? <div className="empty-state"><span className="empty-icon"><Archive size={27} /></span><h1>Loading your workspace</h1>
          <p>{online ? 'Connecting to Firebase…' : 'Connect to the internet to load your workspace on this device.'}</p>
          <button type="button" className="text-button" onClick={() => leave(false)}>Sign out</button></div> : <>
          {install.banner}
          {view === 'lists' ? <Lists active={active} archived={archived} uid={user.uid} showArchived={showArchived}
            toggleArchived={() => setShowArchived(!showArchived)} create={() => setListEditor('new')} edit={setListEditor}
            archive={changeArchive} reorder={(a, b) => write(() => repository.listRepository.reorder(a, b))} /> :
            view === 'settings' ? <Settings preferences={preferences} edit={(changes) => write(() => repository.preferencesRepository.edit(changes))}
              exportData={repository.exportData} importData={repository.importData}
              online={online} account={user.email ?? preferences.displayName} trusted={trustedDevice()}
              signOut={() => leave(false)} reset={() => leave(true)} install={install.install} /> :
              <>
                <header className="page-heading">
                  <h1>{title}</h1>
                  {taskPage && <p>{openCount} {openCount === 1 ? 'open task' : 'open tasks'}</p>}
                  {view === 'trash' && <p>Restore tasks you still need.</p>}
                </header>
                {view === 'list' && !currentList ? <p>Check your available lists. <Link to="/lists">Open lists</Link></p> : <>
                  {taskPage && <QuickCapture key={`capture:${pathname}`} lists={active} listId={currentList?.id ?? 'inbox'}
                    today={view === 'today' ? today : null} input={capture} create={(fields) => write(() => repository.taskRepository.create(fields))} />}
                  {view !== 'trash' && <TaskFilters key={`filters:${pathname}`} value={filters} onChange={setFilters} lists={active} view={view} />}
                  {view === 'trash' ? <TaskResults {...rows} tasks={filteredTasks} view={view} loading={!workspace.trashReady} /> :
                    view === 'completed' || filters.status === 'completed'
                      ? <TaskResults {...rows} tasks={completedTasks} view="completed" filtered={activeFilters} loading={!workspace.completedReady} />
                      : <TaskResults {...rows} tasks={openTasks} view={view} filtered={activeFilters} />}
                  {collapsible && <CompletedToggle open={showCompleted} onClick={() => setShowCompleted(!showCompleted)} />}
                  {taskPage && (showCompleted || filters.status === 'both') && filters.status !== 'completed' &&
                    <TaskResults {...rows} tasks={completedTasks} view="completed" filtered={activeFilters} loading={!workspace.completedReady} />}
                  {needsCompleted && workspace.moreCompleted &&
                    <button className="secondary load-more" type="button" onClick={() => setCompletedSize((size) => size + pageSize)}>Load more completed tasks</button>}
                </>}
              </>}
        </>}
      </div>
    </main>
    {detail && <TaskDetails key={detail.id} task={detail} lists={active.filter((list) =>
      isSharedListId(detail.listId) ? list.id === detail.listId : !list.sharing)} onClose={closeDetails}
      save={(task, changes) => {
        if (Object.keys(changes).length) write(() => repository.taskRepository.edit(task.id, changes));
        closeDetails();
      }} trash={changeTrash} />}
    <MobileNav />
    {ready && <button className="fab primary" type="button" aria-label="Add a task" onClick={focusCapture}><Plus size={26} /></button>}
    {undo && <div className="toast" role="status">{undo.message}<button type="button" onClick={() => { undo.run(); setUndo(undefined); }}>Undo</button></div>}
    {listEditor && <ListEditor list={listEditor === 'new' ? undefined : listEditor} ownEmail={user.email} close={() => setListEditor(undefined)}
      save={(name, color, editorEmails) => {
        if (listEditor === 'new') write(() => repository.listRepository.create(name, color, editorEmails));
        else write(() => repository.listRepository.edit(listEditor, { name, color }, editorEmails));
        setListEditor(undefined);
      }} />}
    {confirmation && <Dialog title={confirmation.title} onClose={() => setConfirmation(undefined)}>
      <p>{confirmation.message}</p><div className="dialog-actions">
        <button type="button" className="secondary" onClick={() => setConfirmation(undefined)}>Cancel</button>
        <button type="button" className="primary" onClick={() => { confirmation.run(); setConfirmation(undefined); }}>{confirmation.action}</button>
      </div>
    </Dialog>}
    {install.dialog}
    <PwaUpdate hasPending={hasPending} />
  </div>;
}
