import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import {
  addCorsHeaders,
  adminConsoleUrl,
  adminRecipients,
  authenticateCaller,
  CallerAuthenticationError,
  deliverNotification,
  escapeHtml,
  sendJson,
  textToHtml,
} from '../server/emailNotifications.js';
import { getFirebaseAdminApp } from '../server/firebaseAdmin.js';

const CUSTOMER_EMAIL_COOLDOWN_MS = 3 * 60 * 1000;

interface VideoRequestRecord {
  customerId: string;
  sessionId: string;
  status: string;
  createdAt?: Timestamp;
}

interface CameraSessionRecord {
  title?: string;
  marketLocation?: string;
}

function isRequestId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method === 'OPTIONS') {
    addCorsHeaders(response);
    return response.status(204).end();
  }
  if (request.method !== 'POST') return sendJson(response, 405, { error: 'POST required.' });

  const body = request.body;
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !isRequestId((body as { requestId?: unknown }).requestId)
  ) {
    return sendJson(response, 400, { error: 'A valid requestId is required.' });
  }
  const requestId = (body as { requestId: string }).requestId;

  try {
    const app = getFirebaseAdminApp();
    const db = getFirestore(app);
    let caller;
    try {
      caller = await authenticateCaller(request, db);
    } catch (error) {
      if (error instanceof CallerAuthenticationError) {
        return sendJson(response, 401, { error: 'A valid Firebase sign-in is required.' });
      }
      throw error;
    }

    const requestSnapshot = await db.collection('videoCalls').doc(requestId).get();
    if (!requestSnapshot.exists) return sendJson(response, 404, { error: 'Video request not found.' });
    const videoRequest = requestSnapshot.data() as VideoRequestRecord;
    if (!caller.isAdmin && caller.decoded.uid !== videoRequest.customerId) {
      return sendJson(response, 403, { error: 'Not allowed.' });
    }

    const requestedAt = videoRequest.createdAt
      ? videoRequest.createdAt.toDate().toLocaleString('en-NG', {
          timeZone: 'Africa/Lagos',
          dateStyle: 'medium',
          timeStyle: 'short',
        })
      : 'Time unavailable';
    const result = await deliverNotification({
      db,
      resourceType: 'video_request',
      resourceId: requestId,
      event: 'new_live_video_request',
      recipientType: 'admin',
      rateLimit: {
        uid: videoRequest.customerId,
        cooldownMs: CUSTOMER_EMAIL_COOLDOWN_MS,
        bypass: caller.isAdmin,
      },
      prepareMessage: async () => {
        const customer = await getAuth(app).getUser(videoRequest.customerId);
        const customerName =
          customer.displayName || customer.email?.split('@')[0] || 'Customer';
        const sessionSnapshot = await db
          .collection('cameraSessions')
          .doc(videoRequest.sessionId)
          .get();
        const session = sessionSnapshot.exists
          ? (sessionSnapshot.data() as CameraSessionRecord)
          : null;
        const marketLabel = session
          ? [session.title, session.marketLocation].filter(Boolean).join(' · ')
          : 'Market camera';
        const text = [
          'A customer has requested a live market video call.',
          `Customer: ${customerName}`,
          `Requested: ${requestedAt} (WAT)`,
          `Market: ${marketLabel}`,
          `Request ID: ${requestId}`,
        ].join('\n');
        const adminUrl = adminConsoleUrl();
        const message = `${text}\n\nOpen the Admin Console: ${adminUrl}`;
        return {
          recipients: adminRecipients(),
          subject: `Live video request from ${customerName}`,
          text: message,
          html: `${textToHtml(text)}<p><a href="${escapeHtml(adminUrl)}">Open Admin Console</a></p>`,
        };
      },
    });

    const failed = result === 'failed';
    return sendJson(response, failed ? 502 : 200, { status: result });
  } catch (error) {
    console.error('Live video request email failed', error);
    return sendJson(response, 500, { error: 'Unable to process the video request email.' });
  }
}
