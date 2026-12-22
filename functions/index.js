import { initializeApp } from 'firebase-admin/app';
import { FieldValue } from 'firebase-admin/firestore';
import { defineSecret, defineString } from 'firebase-functions/params';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';

initializeApp();

const resendApiKey = defineSecret('RESEND_API_KEY');
const defaultSender = 'Todo <onboarding@resend.dev>';
const sender = defineString('ACCESS_MAIL_FROM', { default: defaultSender });

export const sendAccessMail = onDocumentWritten({
  document: 'accessMail/{uid}',
  secrets: [resendApiKey],
  retry: true,
}, async (event) => {
  const { before, after } = event.data ?? {};
  if (!after?.exists) return;

  const queuedState = after.get('delivery.state');
  const firstAttempt = !before.exists && queuedState === undefined;
  const manualRetry = before.exists && queuedState === 'RETRY'
    && [undefined, 'ERROR'].includes(before.get('delivery.state'));
  if (!firstAttempt && !manualRetry) return;

  // Ignore older events once the queue entry has been updated or removed.
  const current = await after.ref.get();
  if (!current.exists || !current.updateTime.isEqual(after.updateTime)) return;

  const owner = await current.ref.firestore.doc('accessRecipients/owner').get();
  const email = owner.get('email');
  const { subject, text } = current.get('message') ?? {};
  let delivery;

  if (typeof email !== 'string' || !email.trim()) {
    delivery = { state: 'ERROR', error: 'Set the owner email in accessRecipients/owner.' };
  } else if (typeof subject !== 'string' || !subject || typeof text !== 'string' || !text) {
    delivery = { state: 'ERROR', error: 'The queued message is missing its subject or text.' };
  } else {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey.value()}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `todo-access/${event.id}`,
      },
      body: JSON.stringify({ from: sender.value().trim() || defaultSender, to: [email.trim()], subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    const result = await response.json();

    if (response.ok && typeof result.id === 'string') {
      delivery = { state: 'ACCEPTED', messageId: result.id };
    } else {
      const error = `Resend HTTP ${response.status}${result.name ? ` (${result.name})` : ''}`;
      if (response.ok || response.status >= 500 || result.name === 'rate_limit_exceeded'
        || result.name === 'concurrent_idempotent_requests') {
        throw new Error(error);
      }
      delivery = { state: 'ERROR', error };
    }
  }

  // A concurrent invocation uses the same Resend idempotency key and cannot overwrite a newer state.
  await current.ref.update({ delivery: { ...delivery, updatedAt: FieldValue.serverTimestamp() } }, {
    lastUpdateTime: current.updateTime,
  });
});
