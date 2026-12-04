import { auth } from './firebase';

async function postEmailNotification(path: string, idField: 'orderId' | 'requestId', id: string) {
  const firebaseUser = auth.currentUser;
  if (!firebaseUser) throw new Error('Sign in before requesting an email notification.');

  const idToken = await firebaseUser.getIdToken();
  const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
  const response = await fetch(`${apiBase}/api/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ [idField]: id }),
  });
  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    status?: string;
  };
  if (!response.ok || body.status === 'failed') {
    throw new Error(body.error || 'Email notification could not be delivered.');
  }
}

export function sendOrderEmailNotification(orderId: string) {
  return postEmailNotification('send-order-email', 'orderId', orderId);
}

export function sendLiveVideoRequestEmailNotification(requestId: string) {
  return postEmailNotification(
    'send-live-video-request-email',
    'requestId',
    requestId
  );
}

export function notifyOrderEmailBestEffort(orderId: string, context: string) {
  void sendOrderEmailNotification(orderId).catch((error) => {
    console.error(`${context}; the saved order was not affected.`, error);
  });
}

export function notifyVideoRequestEmailBestEffort(requestId: string) {
  void sendLiveVideoRequestEmailNotification(requestId).catch((error) => {
    console.error('Video request saved, but its admin email notification failed.', error);
  });
}
