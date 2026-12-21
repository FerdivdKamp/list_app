import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { approveAccess, isAccessOwner, observePendingRequests } from '../../data/access';
import type { PendingAccessRequest } from '../../data/access';
import { AccessCard } from './AccessGate';

export function AccessReview({ uid }: { uid: string }) {
  const [requests, setRequests] = useState<PendingAccessRequest[]>();
  const [error, setError] = useState('');
  const [approving, setApproving] = useState<string>();

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    const loadFailed = () => setError('Could not load requests. Check your connection and reload the page.');
    void isAccessOwner(uid).then((owner) => {
      if (!active) return;
      if (owner) unsubscribe = observePendingRequests(setRequests, loadFailed);
      else setError('Only the site owner can review access requests.');
    }, () => { if (active) loadFailed(); });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [uid]);

  async function approve(request: PendingAccessRequest) {
    setApproving(request.uid);
    setError('');
    try { await approveAccess(request.uid); }
    catch { setError('Could not approve this request. Try again.'); }
    finally { setApproving(undefined); }
  }

  return <AccessCard title="Access requests">
    {!requests && !error && <p role="status">Loading requests…</p>}
    {requests?.length === 0 && <p role="status">There are no pending requests.</p>}
    {Boolean(requests?.length) && <ul className="access-requests">
      {requests?.map((request) => <li key={request.uid}>
        <span>{request.email}</span>
        <button className="primary" type="button" disabled={approving !== undefined}
          aria-label={`Approve ${request.email}`} onClick={() => void approve(request)}>
          {approving === request.uid ? 'Approving…' : 'Approve'}
        </button>
      </li>)}
    </ul>}
    {error && <p className="error-text" role="alert">{error}</p>}
    <Link to="/inbox">Back to Todo</Link>
  </AccessCard>;
}
