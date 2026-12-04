import type { VercelRequest, VercelResponse } from '@vercel/node';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { AccessToken } from 'livekit-server-sdk';

function getFirebaseAdmin() {
  if (getApps().length) return getApps()[0];
  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccount) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not configured.');
  return initializeApp({ credential: cert(JSON.parse(serviceAccount)) });
}

function sendJson(response: VercelResponse, statusCode: number, body: Record<string, unknown>) {
  response.status(statusCode).setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  return response.json(body);
}

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method === 'OPTIONS') return sendJson(response, 204, {});
  if (request.method !== 'POST') return sendJson(response, 405, { error: 'POST required.' });

  try {
    const authorization = request.headers.authorization;
    const idToken = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!idToken) return sendJson(response, 401, { error: 'Sign in before joining the live camera.' });

    const body = (request.body || {}) as { sessionId?: string; mode?: 'customer' | 'shopper' };
    const sessionId = body.sessionId?.trim();
    const mode = body.mode;
    if (!sessionId || (mode !== 'customer' && mode !== 'shopper')) return sendJson(response, 400, { error: 'Invalid camera session.' });

    const adminApp = getFirebaseAdmin();
    const decoded = await getAuth(adminApp).verifyIdToken(idToken);
    const db = getFirestore(adminApp);
    const sessionSnapshot = await db.collection('cameraSessions').doc(sessionId).get();
    if (!sessionSnapshot.exists || sessionSnapshot.data()?.status !== 'live') return sendJson(response, 404, { error: 'This market camera is no longer live.' });

    const isBootstrapAdmin = decoded.email_verified === true && decoded.email?.toLowerCase() === 'ojimbaejike@gmail.com';
    const grant = await db.collection('adminGrants').doc(decoded.uid).get();
    const isAdmin = isBootstrapAdmin || grant.exists;
    if (mode === 'shopper' && !isAdmin) return sendJson(response, 403, { error: 'Only an authorized camera operator can broadcast.' });

    const livekitUrl = process.env.LIVEKIT_URL;
    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    if (!livekitUrl || !apiKey || !apiSecret) throw new Error('LiveKit environment variables are not configured.');

    const token = new AccessToken(apiKey, apiSecret, {
      identity: `firebase-${decoded.uid}`,
      name: decoded.name || decoded.email || decoded.uid,
      ttl: '10m',
    });
    token.addGrant({ roomJoin: true, room: `camera-${sessionId}`, canPublish: mode === 'shopper', canSubscribe: true });
    return sendJson(response, 200, { serverUrl: livekitUrl, participantToken: await token.toJwt() });
  } catch (error) {
    console.error('LiveKit token request failed', error);
    return sendJson(response, 500, { error: 'Unable to start the live camera right now.' });
  }
}
