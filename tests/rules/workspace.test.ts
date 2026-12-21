import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch } from 'firebase/firestore';

let environment: RulesTestEnvironment;
const stamps = () => ({ createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
const userId = 'alice';
const ownerId = 'owner';
const applicantId = 'bob';
const applicantEmail = 'bob@example.test';
const reviewUrl = 'https://todo.example.test/access-requests';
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
beforeEach(async () => {
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'accessRequests', userId), { status: 'approved' });
    await setDoc(doc(db, 'accessConfig', 'owner'), { uid: ownerId, reviewUrl });
  });
});
afterAll(() => environment?.cleanup());

describe('workspace access approval', () => {
  it('requires an atomic request with a fixed notification and lets only the site owner approve it', async () => {
    const applicant = environment.authenticatedContext(applicantId, {
      email: applicantEmail, email_verified: true, firebase: { sign_in_provider: 'google.com' },
    }).firestore();
    const owner = environment.authenticatedContext(ownerId).firestore();
    const other = environment.authenticatedContext(userId).firestore();
    const mail = {
      toUids: ['owner'],
      message: {
        subject: 'Todo workspace access request',
        text: 'A Google account requested access to Todo. Review access requests at ' + reviewUrl,
      },
    };
    const request = { email: applicantEmail, status: 'pending', createdAt: serverTimestamp() };
    const requestRef = doc(applicant, 'accessRequests', applicantId);
    const mailRef = doc(applicant, 'accessMail', applicantId);
    const listRef = doc(applicant, 'users', applicantId, 'lists', listId);

    await environment.withSecurityRulesDisabled((context) =>
      setDoc(doc(context.firestore(), 'users', applicantId, 'lists', 'inbox'), inbox()));
    await assertFails(getDoc(doc(applicant, 'users', applicantId, 'lists', 'inbox')));
    await assertFails(setDoc(listRef, { ...inbox(), name: 'New list' }));
    await assertFails(setDoc(requestRef, request));
    await assertFails(setDoc(mailRef, mail));
    await assertFails(setDoc(doc(applicant, 'accessConfig', 'owner'), { uid: applicantId, reviewUrl }));

    function submit(db: typeof applicant, fields = {}, message = mail) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'accessRequests', applicantId), { ...request, ...fields });
      batch.set(doc(db, 'accessMail', applicantId), message);
      return batch.commit();
    }

    const unverified = environment.authenticatedContext(applicantId, {
      email: applicantEmail, email_verified: false, firebase: { sign_in_provider: 'google.com' },
    }).firestore();
    await assertFails(submit(unverified));
    await assertFails(submit(applicant, { email: 'somebody@example.test' }));
    await assertFails(submit(applicant, { status: 'approved' }));
    await assertFails(submit(applicant, {}, { ...mail, toUids: ['somebody'] }));
    await assertSucceeds(submit(applicant));
    await assertFails(submit(applicant));
    await assertFails(getDoc(mailRef));
    await assertFails(getDoc(doc(other, 'accessRequests', applicantId)));
    await assertFails(getDocs(collection(applicant, 'accessRequests')));
    await assertSucceeds(getDocs(collection(owner, 'accessRequests')));
    await assertFails(setDoc(listRef, { ...inbox(), name: 'New list' }));

    const approval = { status: 'approved', approvedAt: serverTimestamp() };
    await assertFails(updateDoc(requestRef, approval));
    const ownerRequest = doc(owner, 'accessRequests', applicantId);
    await assertFails(updateDoc(ownerRequest, { ...approval, email: 'somebody@example.test' }));
    await assertSucceeds(updateDoc(ownerRequest, approval));
    await assertSucceeds(getDoc(doc(applicant, 'users', applicantId, 'lists', 'inbox')));
    await assertSucceeds(setDoc(listRef, { ...inbox(), name: 'New list' }));
    await assertFails(getDoc(doc(owner, 'users', applicantId, 'lists', 'inbox')));
  });
});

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

describe('shared lists', () => {
  it('allows only approved members to discover a list and edit its tasks, and revokes access when removed', async () => {
    const google = { email_verified: true, firebase: { sign_in_provider: 'google.com' as const } };
    const creator = environment.authenticatedContext(userId).firestore();
    const editor = environment.authenticatedContext(applicantId, { ...google, email: 'Bob@example.test' }).firestore();
    const outsider = environment.authenticatedContext('outsider', { ...google, email: 'other@example.test' }).firestore();
    const pending = environment.authenticatedContext('pending', { ...google, email: applicantEmail }).firestore();
    const unverified = environment.authenticatedContext('outsider', { ...google, email_verified: false, email: applicantEmail }).firestore();
    const guest = environment.unauthenticatedContext().firestore();
    await environment.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await Promise.all([applicantId, 'outsider'].map((uid) => setDoc(doc(db, 'accessRequests', uid), { status: 'approved' })));
    });

    const list = (db: typeof creator) => doc(db, 'sharedLists', listId);
    const entry = (db: typeof creator) => doc(list(db), 'tasks', taskId);
    const shared = { ...inbox(), name: 'Groceries', ownerUid: userId, editorEmails: [applicantEmail] };
    await assertFails(setDoc(list(editor), shared));
    await assertSucceeds(setDoc(list(creator), shared));
    await assertSucceeds(getDocs(query(collection(creator, 'sharedLists'), where('ownerUid', '==', userId))));
    await assertSucceeds(getDocs(query(collection(editor, 'sharedLists'), where('editorEmails', 'array-contains', applicantEmail))));
    await assertFails(getDocs(collection(editor, 'sharedLists')));
    await assertFails(getDoc(doc(editor, 'users', userId, 'lists', 'inbox')));
    await assertFails(updateDoc(list(editor), { ownerUid: applicantId, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(list(editor), { editorEmails: [], updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(list(creator), { ownerUid: applicantId, updatedAt: serverTimestamp() }));

    await assertFails(setDoc(entry(editor), task()));
    await assertSucceeds(setDoc(entry(editor), { ...task(), listId }));
    await assertSucceeds(getDocs(collection(list(creator), 'tasks')));
    await assertFails(updateDoc(entry(editor), { listId: 'inbox', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(entry(editor), { title: 'Apples', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(entry(creator), { notes: 'Two bags', updatedAt: serverTimestamp() }));
    for (const db of [outsider, pending, unverified, guest]) {
      await assertFails(getDoc(list(db)));
      await assertFails(getDocs(collection(list(db), 'tasks')));
      await assertFails(updateDoc(entry(db), { title: 'Changed', updatedAt: serverTimestamp() }));
    }

    await assertSucceeds(updateDoc(list(creator), { editorEmails: [], updatedAt: serverTimestamp() }));
    await assertFails(getDoc(list(editor)));
    await assertFails(getDoc(entry(editor)));
    await assertFails(updateDoc(entry(editor), { title: 'Changed', updatedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(entry(creator)));
  });
});
