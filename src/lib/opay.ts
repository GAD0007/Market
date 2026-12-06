import { auth } from './firebase';

async function call(path: string, orderId: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in before paying for an order.');
  const token = await user.getIdToken();
  const response = await fetch(`${(import.meta.env.VITE_API_URL || '').replace(/\/$/, '')}/api/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ orderId }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body.details ? `${body.error || 'Payment request failed.'} (${body.details})` : (body.error || 'Payment request failed.');
    const error = new Error(message) as Error & { code?: string; totalNgn?: number };
    error.code = body.code;
    error.totalNgn = body.totalNgn;
    throw error;
  }
  return body as { cashierUrl?: string; status?: string; totalNgn?: number };
}

export function createOpayCheckout(orderId: string) { return call('opay-create', orderId); }
export function checkOpayStatus(orderId: string) { return call('opay-status', orderId); }
