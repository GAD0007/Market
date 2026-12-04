import { auth } from './firebase';

interface LiveKitTokenResponse {
  serverUrl: string;
  participantToken: string;
}

export async function requestLiveKitToken(sessionId: string, mode: 'customer' | 'shopper') {
  const firebaseUser = auth.currentUser;
  if (!firebaseUser) throw new Error('Sign in before joining the live camera.');

  const idToken = await firebaseUser.getIdToken();
  const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
  const response = await fetch(`${apiBase}/api/livekit-token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ sessionId, mode }),
  });

  const body = (await response.json().catch(() => ({}))) as Partial<LiveKitTokenResponse> & { error?: string };
  if (!response.ok || !body.serverUrl || !body.participantToken) {
    throw new Error(body.error || 'Live camera is unavailable right now.');
  }
  return body as LiveKitTokenResponse;
}
