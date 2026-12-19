import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';

let environment: RulesTestEnvironment;
const stamps = () => ({ createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
const userId = 'alice';
const taskId = 'aaaaaaaaaaaaaaaaaaaa';
const listId = 'bbbbbbbbbbbbbbbbbbbb';
const inbox = () => ({ name: 'Inbox', color: 'violet', sortOrder: 0, archivedAt: null, ...stamps() });
const task = () => ({
  title: 'Take a walk', notes: '', listId: 'inbox', status: 'open', priority: 'none', dueDate: null,
  subtasks: [], deletedAt: null, completedAt: null, sortOrder: 1, ...stamps(),
});

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId: 'demo-personal-todo',
    firestore: { rules: await readFile('firestore.rules', 'utf8') },
  });
});
beforeEach(() => environment.clearFirestore());
afterAll(() => environment?.cleanup());

describe('private workspace rules', () => {
  it('lets the owner bootstrap and blocks signed-out and cross-account requests', async () => {
    const own = environment.authenticatedContext(userId).firestore();
    const other = environment.authenticatedContext('bob').firestore();
    const guest = environment.unauthenticatedContext().firestore();
    await assertSucceeds(setDoc(doc(own, 'users', userId), {
      displayName: 'Alice', timeZone: 'Europe/Amsterdam', theme: 'system', schemaVersion: 1, ...stamps(),
    }));
    await assertSucceeds(setDoc(doc(own, 'users', userId, 'lists', 'inbox'), inbox()));
    await assertSucceeds(setDoc(doc(own, 'users', userId, 'tasks', taskId), task()));
    await assertSucceeds(getDoc(doc(own, 'users', userId, 'tasks', taskId)));
    await assertFails(getDocs(collection(other, 'users', userId, 'tasks')));
    await assertFails(getDoc(doc(guest, 'users', userId)));
    await assertFails(updateDoc(doc(other, 'users', userId, 'tasks', taskId), { title: 'Changed', updatedAt: serverTimestamp() }));
  });

  it('rejects malformed rows, invalid references, arbitrary timestamps and physical deletes', async () => {
    const db = environment.authenticatedContext(userId).firestore();
    const defaultList = doc(db, 'users', userId, 'lists', 'inbox');
    const entry = doc(db, 'users', userId, 'tasks', taskId);
    await assertFails(setDoc(entry, task()));
    await assertSucceeds(setDoc(defaultList, inbox()));
    for (const malformed of [
      { title: '' }, { title: '   ' }, { notes: 'x'.repeat(10001) }, { listId }, { priority: 'critical' },
      { dueDate: '2026-13-01' }, { dueDate: '2026-02-29' }, { status: 'completed' }, { deletedAt: Timestamp.fromMillis(2000) },
      { subtasks: Array.from({ length: 51 }, () => ({ title: 'Step' })) }, { extra: 'unexpected' },
    ]) await assertFails(setDoc(entry, { ...task(), ...malformed }));
    await assertFails(updateDoc(defaultList, { archivedAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(entry, { ...task(), dueDate: '2024-02-29' }));
    await assertFails(updateDoc(entry, { createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(entry));
    await assertFails(deleteDoc(defaultList));
  });

  it('allows atomic list creation, preserves trash during edits and requires a deliberate restore', async () => {
    const db = environment.authenticatedContext(userId).firestore();
    const entry = doc(db, 'users', userId, 'tasks', taskId);
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', userId, 'lists', listId), { ...inbox(), name: 'Personal', color: 'blue' });
    batch.set(entry, { ...task(), listId });
    await assertSucceeds(batch.commit());
    await assertSucceeds(updateDoc(entry, { deletedAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(entry, { notes: 'Stale edit', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(entry, { title: 'Stale edit', deletedAt: null, updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(entry, { deletedAt: null, updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(entry, { status: 'completed', completedAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(entry, { status: 'open', completedAt: null, updatedAt: serverTimestamp() }));
  });
});
