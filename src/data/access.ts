import {
  collection, doc, getDocFromServer, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { firestore } from './firebase';

export type AccessStatus = 'pending' | 'approved';
export type PendingAccessRequest = { uid: string; email: string };

export function observeAccess(uid: string, next: (status: AccessStatus | null) => void, fail: () => void) {
  return onSnapshot(doc(firestore(), 'accessRequests', uid), { includeMetadataChanges: true }, (snapshot) => {
    if (snapshot.metadata.hasPendingWrites) return;
    const status = snapshot.data()?.status;
    if (status === 'approved' || status === 'pending') next(status);
    else if (!snapshot.metadata.fromCache) next(null);
  }, fail);
}

export async function requestAccess(uid: string, email: string) {
  const db = firestore();
  const config = await getDocFromServer(doc(db, 'accessConfig', 'owner'));
  const reviewUrl = config.data()?.reviewUrl;
  if (typeof reviewUrl !== 'string' || !reviewUrl) throw new Error('Access requests are unavailable.');

  const batch = writeBatch(db);
  batch.set(doc(db, 'accessRequests', uid), { email, status: 'pending', createdAt: serverTimestamp() });
  batch.set(doc(db, 'accessMail', uid), {
    toUids: ['owner'],
    message: {
      subject: 'Todo workspace access request',
      text: 'A Google account requested access to Todo. Review access requests at ' + reviewUrl,
    },
  });
  await batch.commit();
}

export async function isAccessOwner(uid: string) {
  const config = await getDocFromServer(doc(firestore(), 'accessConfig', 'owner'));
  return config.data()?.uid === uid;
}

export function observeAccessOwner(uid: string, next: (owner: boolean) => void, fail: () => void) {
  return onSnapshot(doc(firestore(), 'accessConfig', 'owner'), { includeMetadataChanges: true }, (snapshot) => {
    if (!snapshot.metadata.fromCache) next(snapshot.data()?.uid === uid);
  }, fail);
}

export function observePendingRequests(next: (requests: PendingAccessRequest[]) => void, fail: () => void) {
  const pending = query(collection(firestore(), 'accessRequests'), where('status', '==', 'pending'));
  return onSnapshot(pending, { includeMetadataChanges: true }, (snapshot) => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    next(snapshot.docs.map((entry) => ({ uid: entry.id, email: entry.data().email as string })));
  }, fail);
}

export function approveAccess(uid: string) {
  return updateDoc(doc(firestore(), 'accessRequests', uid), {
    status: 'approved',
    approvedAt: serverTimestamp(),
  });
}
