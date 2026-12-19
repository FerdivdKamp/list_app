# Personal Todo App — Design Document

**Status:** Proposed architecture / v1 specification  
**Target:** Android and desktop browsers  
**Deployment:** Google Firebase (Spark plan initially)  
**Product working name:** Todo

## 1. Purpose

Build a fast, personal task manager that works on an Android phone and in a desktop browser. Both devices use the same account and data. Android users can install the web application from a supported browser and launch it from their home screen. The application must be useful without an internet connection and synchronize changes when connectivity returns.

The original SharedLists deployment (sharedlists-46413.web.app) provides the inspiration for hosting, not a dependency. Create a separate Firebase project; do not modify the existing deployment or reuse its database without an explicit decision.

### Goals

- Capture a task quickly, with minimal required input.
- Organize personal, household, work and hobby tasks into separate lists.
- See overdue, today's and future work at a glance.
- Complete and edit tasks on either device and see changes on the other.
- Use the application without managing a server or paying for hosting during normal personal use within free quotas.
- Keep the codebase small, testable and portable enough for eventual self-hosting.

### Non-goals for the MVP

- Native Android application, Play Store distribution or Android widgets.
- Complex team/project management, dependency graphs, time tracking or attachments.
- Integration with work systems or storing regulated patient or employer data.
- Reliable scheduled background notifications, calendar synchronization and shared household access (later phases).

## 2. Functional specification

### MVP

| Feature | Behavior |
|---|---|
| Account | Sign in with Google; one private workspace per Firebase UID. Sign out explicitly. |
| Quick capture | Enter a task title and press Enter or tap Add; optional list, date and priority. Default to Inbox. |
| Task management | Create, edit, complete, reopen, soft-delete and restore tasks. |
| Lists | Create, rename, color-code, reorder and archive lists. Inbox is built-in and cannot be archived. |
| Dates | Optional date-only due date; overdue if incomplete and before the user's local today. |
| Priority | None, low, medium, high. Never use color alone to convey priority. |
| Subtasks | Optional checklist in task details; completing a parent does not implicitly modify its checklist. |
| Notes | Plain-text task description. |
| Search & filters | Search titles/notes of loaded active tasks; filter by list, date, priority and completion. |
| Views | Inbox, Today, Upcoming, All tasks, individual lists and Completed. |
| Persistence | Save tasks immediately; show cached data and queued writes offline. |
| Preferences | Light/dark/system appearance and time zone (default handset/browser zone, editable). |
| Export | Export personal tasks, lists and preferences as versioned JSON; import an export with confirmation and ID validation. |

### Next iteration

- Recurrence (daily, weekly, monthly; defined in section 8).
- Bulk editing, drag reordering and favorite lists.
- Optional reminder time with in-app reminder display.
- Trash retention and deliberate permanent deletion.
- Keyboard shortcuts and optional Android share-target capture (where supported).

### Future options

- Background push reminders via Firebase Cloud Messaging (FCM) and a trusted scheduler.
- Shared lists with explicit member roles, invitations and authorization rules.
- Optional GitHub issue integration for hobby projects, via a trusted backend; never place personal access tokens in the browser.
- Calendar export/integration and Kanban project view.
- Native Android wrapper only if system integration becomes essential.

## 3. User experience

### Desktop

Use a responsive three-region layout: a persistent navigation sidebar, main task list, and optional task-detail panel. Show the selected view name, task count, search, filters and quick capture. On narrow desktop windows switch to the mobile layout instead of horizontal scrolling.

### Android

Prioritize one-handed use: a top app bar, task list, a prominent add-task action and navigation for Inbox, Today, Upcoming and Lists. Open task details as a full-height sheet or page. Provide a visible completion checkbox, task title and compact metadata on every row.

A typical Today view groups overdue tasks above tasks due today, followed by an optional no-date group only when explicitly selected. Completed items are collapsed by default. Upcoming contains future-dated unfinished tasks, grouped by date. All tasks includes undated tasks. Task counts refer to unfinished visible tasks. Archived lists are excluded from normal navigation and smart views until restored.

### Interaction and accessibility

- Minimum practical touch target of 44–48 CSS pixels where possible.
- Tab navigation, visible focus, meaningful labels, keyboard-operable dialogs and no color-only statuses.
- New tasks appear optimistically, without waiting for a network round trip.
- Provide actionable empty states and clear error messages; never show an unsynchronized write as confirmed by the server.
- Confirm destructive actions; offer undo for soft deletes/completion.
- Quick task capture must not force a due date or list selection.
- On first sign-in, offer brief PWA install guidance if appropriate; do not block access when installation is unavailable.

## 4. Architecture

```mermaid
flowchart TD
    A[Android installed PWA] --> H[Firebase Hosting / HTTPS]
    B[Desktop browser] --> H
    H --> W[React + TypeScript web app]
    W --> AUTH[Firebase Authentication]
    W --> DB[Cloud Firestore]
    W --> C[IndexedDB: Firestore offline cache]
    W --> SW[Service worker: app shell cache]
    AUTH -. identity checked by .-> R[Firestore Security Rules]
    R --> DB
```

| Layer | Selected technology |
|---|---|
| UI | React, TypeScript (strict mode), Vite |
| Navigation | React Router; Hosting SPA rewrite to index.html |
| Styling | CSS modules or lightweight component primitives; responsive design tokens |
| Client data | Firebase modular Web SDK; hooks backed by Firestore subscriptions |
| Hosting | Firebase Hosting, managed HTTPS and web.app domain |
| Identity | Firebase Authentication with Google provider |
| Database | Cloud Firestore, Standard edition |
| Offline data | Firestore persistent local cache (IndexedDB) |
| App shell | Web manifest, icons and service worker, e.g. via vite-plugin-pwa |
| Local development | Node.js LTS, Firebase CLI, Firebase Emulator Suite |
| Testing | Vitest, React Testing Library, Playwright, Firebase rules unit tests |
| CI/CD | GitHub Actions; protected production deployment |

No ASP.NET Core API, SQL database, Docker host or custom server is necessary for the MVP. The browser communicates directly with Firebase using authenticated requests and security rules. A local-first interface is not the same as a fully self-hosted application: Firebase owns the remote identity and database services.

Use domain-level service boundaries (TaskRepository, ListRepository, AuthService, PreferencesRepository) so UI/business logic is not built directly around Firestore query syntax. This makes later migration easier, but not automatic.

## 5. Firestore data model

Use private user-scoped document paths. Use Firestore auto IDs generated on the client for tasks and normal lists, and the reserved ID inbox for the default list. Store tasks separately rather than embedding them in list documents; this avoids concurrent edits to an entire list.

```text
users/{uid}                         (profile/preferences)
  lists/{listId}                    (list metadata)
  tasks/{taskId}                    (one task per document)
```

### User profile

| Field | Type / meaning |
|---|---|
| displayName | string |
| timeZone | IANA zone, e.g. Europe/Amsterdam |
| theme | system, light, dark |
| schemaVersion | integer |
| createdAt, updatedAt | server timestamps |

### List document

| Field | Type / meaning |
|---|---|
| name | string, 1–80 characters |
| color | validated palette key |
| sortOrder | number |
| archivedAt | timestamp or null |
| createdAt, updatedAt | server timestamps |

### Task document

| Field | Type / meaning |
|---|---|
| title | string, 1–200 characters |
| notes | string, up to 10,000 characters |
| listId | string referencing a list in the same workspace |
| status | open or completed |
| priority | none, low, medium, high |
| dueDate | ISO date string YYYY-MM-DD or null |
| completedAt | server timestamp or null |
| deletedAt | server timestamp or null |
| sortOrder | number |
| subtasks | bounded array of objects: id, title, completed (max 50) |
| createdAt, updatedAt | server timestamps |

Use explicit nulls for optional indexed fields rather than omitting them. Avoid storing derived fields such as isOverdue. Derive them from dueDate, status and the user's configured time zone. A date without a time must remain the same calendar date when a user changes devices or travels.

Subtasks are embedded for simplicity in v1; concurrent changes to the same checklist can overwrite each other. Move subtasks to individual documents if shared editing or heavy concurrent editing becomes important.

List archive is non-destructive; tasks retain their listId. Restoration restores visibility. Permanent list removal is deferred and must either migrate or explicitly delete tasks, because deleting a Firestore document does not cascade.

### Queries and indexing

For a personal workspace, subscribe to non-deleted open tasks and active list metadata once, then derive smart views locally. Separately fetch completed tasks in pages (e.g. 50) ordered by completedAt descending and document ID as tie-breaker. Trash and archived views are fetched on demand. Unsubscribe when account changes; do not open a new listener per task.

Declare required composite indexes in firestore.indexes.json (e.g. status + deletedAt + completedAt for completed pagination). Use emulator tests plus staging smoke tests since emulator behavior does not prove that production indexes exist. Monitor the read cost of reconnects and full active-set listeners; if active task counts become large, replace the single active query with narrower, indexed view queries.

## 6. Synchronization and offline behavior

- Configure persistentLocalCache with persistentMultipleTabManager on supported web browsers, with a session/memory-cache fallback when persistent storage is unavailable or refused.
- Require the first sign-in and first download of relevant data to be online. Only previously cached records are available offline; offline search is limited to loaded records.
- Service worker caches versioned static assets and app shell. Do not separately cache authenticated API responses or credentials with generic service-worker caching rules.
- Use real-time listeners and snapshot metadata (fromCache, hasPendingWrites) to distinguish cached, pending and server-confirmed states.
- Display a compact sync state such as Online, Offline / cached, Syncing, or Action failed. Browse, create, update and complete tasks while offline after initialization.
- Use field-level update operations for edits instead of overwriting entire task documents. For competing changes to the same field/document, accept Firestore's last-write-wins behavior for v1; do not claim conflict-free merges.
- Soft deletion writes deletedAt; stale title or notes updates must not reset deletion state. A deliberate Restore clears deletedAt. Security rules should restrict invalid state transitions where feasible.
- Surface denied or rejected writes; reload the authoritative values when connected and allow users to retry corrections. Do not rely on an online-only transaction for ordinary offline CRUD.
- Pending timestamps may be unresolved in local snapshots; render a safe fallback until the server confirms.
- On sign-out, warn against abandoning pending changes. Unsubscribe, clear UI/query state and prevent old-user data appearing on the next sign-in. Offer persistent caching only on trusted devices and implement a deliberate local cache reset (terminate Firestore before clearing its persistence, coordinate open tabs and handle failures).

## 7. Security and privacy

Firestore rules are the authorization boundary, not the browser UI. Authentication alone is insufficient: each user must access only their own subtree.

Illustrative rules skeleton (not deploy-ready until validation is implemented and tested):

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isOwner(uid) {
      return request.auth != null && request.auth.uid == uid;
    }
    match /users/{uid} {
      allow read: if isOwner(uid);
      // Implement validated create/update operations before deployment.
      match /lists/{listId} {
        allow read: if isOwner(uid);
      }
      match /tasks/{taskId} {
        allow read: if isOwner(uid);
      }
    }
  }
}
```

The example intentionally denies all writes; add explicit per-document create/update rules for allowed fields and types. Deny direct physical deletion in MVP. Validate field lengths, enum values, optional null/date types, immutable createdAt, server timestamp transitions, task list ownership/existence, and permitted list archive behavior. Bootstrap the inbox in a controlled, idempotent write before creating tasks. For atomic creation of a list and task, rules can validate the resulting state using getAfter. Rule validation has limits for arbitrary nested arrays; cap checklist size, validate UI inputs, render text safely, and redesign as individually validated documents if strict per-item validation is required.

- Cross-UID access and unauthenticated access must fail, including direct SDK requests.
- Firebase Web configuration is public client configuration, not a secret. Do not include Admin SDK credentials, service-account keys or GitHub tokens in the SPA.
- Use restricted CI credentials; store any required secrets in GitHub environment secrets, not the repository.
- Select an appropriate European Firestore region when creating the production database; check region availability first. Do not promise that all Firebase services process data exclusively in the EU.
- No medical/patient data or work credentials in this personal app.
- Avoid analytics initially; avoid logging task contents or identity tokens.
- Consider Firebase App Check later as abuse mitigation, not a substitute for identity and access rules.
- Provide user-controlled export and a documented deletion procedure. Account deletion must also remove associated subcollections; deleting only the parent or Auth identity is insufficient. A privileged cleanup mechanism or documented administrative procedure is needed before offering full account deletion.

## 8. Recurrence and reminders (post-MVP)

### Recurrence

Model a recurrence series and occurrences with stable IDs. Support daily, weekly and monthly schedules first. Store local calendar dates and use a defined time zone; clamp invalid month days to the last day of the month. When a recurring occurrence is completed, create the next occurrence based on the schedule, not the completion time. For a schedule that has missed multiple dates, create only the next future occurrence; users can explicitly review history. Document how skip, edit series and stop repeating behave.

Generate occurrence IDs deterministically from series ID and scheduled date to avoid duplicates on retries and connection races. Use an atomic batched write for completing an occurrence and creating/updating its successor only when connected and safe; if offline, queue completion and reconcile recurrence idempotently once online. Do not overwrite an existing occurrence's user edits during reconciliation. Define and test reconciliation before release. If a browser-only implementation cannot guarantee the invariant across devices, move recurrence generation to a trusted backend.

### Reminders

In-app reminders while the application is open can remain client-only. Reliable attempt-at-time delivery while the PWA is closed requires a push subscription, service worker, permission, and a trusted notification sender/scheduler (e.g. FCM + Cloud Functions/Cloud Scheduler or a self-hosted service). Background browsers/Android may delay or suppress push; do not promise exact delivery.

This is deliberately excluded from the Spark-only MVP. Verify billing and hosting implications before enabling a cloud scheduler; a Blaze billing account may be required even when usage is small. Never put FCM server credentials in the client.

## 9. Repository layout

```text
todo-app/
  src/
    app/                 # router, providers, app shell
    features/
      auth/
      tasks/
      lists/
      settings/
    domain/              # Task/List models, date helpers, view predicates
    data/
      firebase/          # initialization, emulator connection
      repositories/      # task/list interfaces and Firestore implementations
    components/          # reusable, accessible UI primitives
    styles/
  public/                # PWA icons and static assets
  tests/
    unit/
    rules/
    e2e/
  .github/workflows/
    ci.yml
    deploy.yml
  firebase.json
  firestore.rules
  firestore.indexes.json
  .firebaserc
  .env.example
  package.json
  package-lock.json
  README.md
  docs/
    design.md
```

## 10. Deployment and operations

1. Create a separate Google Firebase project and register a web app. Start on Spark.
2. Enable Google Authentication and configure authorized production/local domains as required.
3. Create Firestore in the selected region in locked-down production mode.
4. Initialize Hosting, Firestore and emulators with the Firebase CLI. Configure Hosting public directory as dist and SPA fallback to index.html.
5. Configure PWA manifest (name, short_name, start_url, display standalone, theme/background colors, 192/512 icons including maskable), service worker and update prompt.
6. Build and validate locally against emulators. Never point automated tests at production.
7. Deploy indexes and validated security rules, then Hosting. Confirm production indexes are ready.
8. Verify Android installation from Chrome and desktop browsing; test real-device offline and reconnection behavior.
9. Set up GitHub Actions for lint, type-check, tests, production build and controlled deployment from main. Do not grant deployment secrets to untrusted pull requests. Use preview/staging environments with non-production data.
10. Monitor Firebase console usage. Keep on Spark until a specific requirement justifies a billing change. Use budget alerts if billing is enabled; alerts are not hard spending caps.

Expected cost: no hosting charge within the applicable Spark quotas; actual availability/limits may change. Firestore's free daily document-read allowance is currently 50,000, with other quotas for writes, deletes, storage and transfer. A personal task app should generally fit, but every initial listener, changed document and some reconnects can incur reads. Avoid polling, excessive listeners and large documents.

Backups: v1 includes on-demand versioned JSON export and import for the authenticated user. Validate imported data, preview changes and use stable IDs or a deliberate duplicate policy. Reject unsupported schema versions. Test export/import round trips. Do not describe this as automatic cloud backup; managed export/backup options may require billing.

## 11. Testing and acceptance criteria

| Area | Acceptance criteria |
|---|---|
| Authentication | Google login works; signed-out users cannot access private data. |
| Isolation | Emulator rules tests deny cross-user read/write, malformed fields, invalid list references and unauthorized destructive actions. |
| CRUD | Create, edit, complete, reopen, move, soft-delete and restore; views and counts reflect changes. |
| Lists | Inbox always available; create, reorder, archive and restore lists without losing tasks. |
| Dates | Tests cover midnight, daylight-saving transitions, date-only comparisons and users in different zones. |
| Sync | Two signed-in browsers see a new/changed task within a few seconds under ordinary network conditions. |
| Offline | After online initialization, load the installed app offline; create/edit/complete cached tasks; reconnect and verify expected changes on another device. |
| Conflict | Two devices edit different fields and same fields; expected merge/last-write policy is tested; stale edits do not resurrect trash. |
| Sign-out | No old-user data appears after switching accounts; pending-write and cache reset paths tested. |
| PWA | Valid manifest, HTTPS, icons, app shell and offline reload; Android Chrome installation verified on a real device. |
| Desktop/mobile | Usable at 360 px and desktop widths; keyboard and screen-reader labels tested; no unintended horizontal scrolling. |
| Export | Export and import restore a test workspace correctly without duplicating records or accepting invalid data. |
| Deployment | Clean CI build; emulator suite passes; staged deployment and production smoke test succeed. |

Unit tests cover date helpers, validation, sorting and smart-view predicates. Component tests cover task editing, quick capture and keyboard workflows. Rules tests use separate authenticated and unauthenticated emulator contexts. Playwright covers main workflows, simulated offline behavior and responsive layouts. Manual Android tests cover actual install, persistence limits, app lifecycle and reconnects.

## 12. Implementation phases

| Phase | Deliverable | Exit condition |
|---|---|---|
| 1 — Foundation | Vite/React/TS scaffold, responsive shell, Firebase config, emulator and CI | Build, lint and emulator run locally. |
| 2 — Identity + model | Google sign-in, workspace bootstrap, repositories, rules/indexes | Cross-user and invalid-write tests pass. |
| 3 — Task workflow | Lists, tasks, details, priorities, dates, quick capture, search and smart views | All MVP CRUD/view acceptance tests pass. |
| 4 — PWA + offline | Manifest, icons, service worker, persistent data cache, status indicators | Android install + two-device offline sync test passes. |
| 5 — Release | Export/import, accessibility pass, staged/production deploy, usage check | Acceptance checklist passes; user can start using v1. |
| 6 — Enhancements | Recurrence, ordering shortcuts, reminder UX | Each feature has tests and explicit conflict behavior. |
| 7 — Optional backend | Push scheduler, sharing, integrations | Billing, privacy, credentials and authorization reviewed first. |

## 13. Future migration to a mini-PC

No migration is required merely because a mini-PC becomes available. If desired, introduce self-hosting later using a Docker Compose deployment with a static frontend, ASP.NET Core API, SQLite or PostgreSQL, reverse proxy and secure remote access.

Preserve repository interfaces, schema-versioned exports and Firebase-independent domain types. Migration requires replacing Firestore listeners/offline synchronization and identity handling, migrating data and IDs, testing security and resolving any existing PWA origin/storage changes. It is not a simple redeployment of the Firebase client.

## 14. Decisions and open questions

The proposed MVP is private/single-user-per-account and free-tier-first. The recommendations below are design assumptions rather than confirmed requirements:

- React/TypeScript over Blazor because Firebase's Web SDK integrates naturally with a JS SPA.
- Google sign-in, rather than a separate password database.
- A new Firebase project, separate from SharedLists.
- Simple lists and date-only due dates before advanced reminders.
- Last-write-wins with field updates, not a custom sync engine.
- Household sharing and recurring tasks follow MVP. If either is essential on day one, revise the backlog and data/security model first.
- Working product name is provisional.

## 15. Official references

- [Firebase Hosting](https://firebase.google.com/docs/hosting)
- [Firebase pricing plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)
- [Cloud Firestore quotas](https://firebase.google.com/docs/firestore/quotas)
- [Firestore offline data persistence](https://firebase.google.com/docs/firestore/manage-data/enable-offline)
- [Firebase Authentication](https://firebase.google.com/docs/auth/)
- [Firestore Security Rules](https://firebase.google.com/docs/firestore/security/get-started)
- [Firebase Hosting GitHub integration](https://firebase.google.com/docs/hosting/github-integration)
- [Firebase Cloud Messaging](https://firebase.google.com/docs/cloud-messaging)
- [FCM web setup](https://firebase.google.com/docs/cloud-messaging/web/get-started)
- [Firebase PWA guidance](https://firebase.google.com/docs/web/pwa)

References checked December 2026. Reconfirm current billing, quota and platform details during implementation.
