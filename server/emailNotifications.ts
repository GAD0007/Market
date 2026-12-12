import { randomUUID } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { getFirebaseAdminApp } from './firebaseAdmin.js';

const SENDING_LEASE_MS = 60_000;

export interface AuthenticatedCaller {
  decoded: DecodedIdToken;
  isAdmin: boolean;
  marketIds: string[];
  canManageProducts: boolean;
  canManageOrders: boolean;
  canManageCameras: boolean;
}

export interface EmailMessage {
  recipients: string[];
  subject: string;
  text: string;
  html: string;
}

export type NotificationResult =
  | 'sent'
  | 'already_sent'
  | 'in_progress'
  | 'rate_limited'
  | 'failed';

interface NotificationOptions {
  db: Firestore;
  resourceType: 'order' | 'video_request';
  resourceId: string;
  event: string;
  recipientType: 'customer' | 'admin';
  prepareMessage: () => Promise<EmailMessage>;
  rateLimit?: { uid: string; cooldownMs: number; bypass: boolean };
}

class NotificationError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export class CallerAuthenticationError extends Error {}

export function addCorsHeaders(response: VercelResponse) {
  response.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
}

export function sendJson(
  response: VercelResponse,
  statusCode: number,
  body: Record<string, unknown>
) {
  addCorsHeaders(response);
  return response.status(statusCode).json(body);
}

export async function authenticateCaller(
  request: VercelRequest,
  db: Firestore
): Promise<AuthenticatedCaller> {
  const authorization = request.headers.authorization;
  const idToken = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!idToken) throw new CallerAuthenticationError('authentication_required');

  let decoded: DecodedIdToken;
  try {
    decoded = await getAuth(getFirebaseAdminApp()).verifyIdToken(idToken);
  } catch {
    throw new CallerAuthenticationError('invalid_authentication');
  }

  const grant = await db.collection('adminGrants').doc(decoded.uid).get();
  const isBootstrapAdmin =
    decoded.email_verified === true &&
    decoded.email?.toLowerCase() === 'ojimbaejike@gmail.com';

  const grantData = grant.data() || {};
  const isMarketAdmin = grant.exists && grantData.role === 'market_admin';
  return {
    decoded,
    isAdmin: isBootstrapAdmin || isMarketAdmin,
    marketIds: isBootstrapAdmin ? [] : (Array.isArray(grantData.marketIds) ? grantData.marketIds.filter((id): id is string => typeof id === 'string') : []),
    canManageProducts: isBootstrapAdmin || grantData.canManageProducts === true,
    canManageOrders: isBootstrapAdmin || grantData.canManageOrders === true,
    canManageCameras: isBootstrapAdmin || grantData.canManageCameras === true,
  };
}

function notificationDocumentId(
  resourceType: string,
  resourceId: string,
  event: string,
  recipientType: string
) {
  return [resourceType, resourceId, event, recipientType]
    .map((value) => value.replace(/[^A-Za-z0-9_-]/g, '_'))
    .join('_');
}

async function reserveNotification(options: NotificationOptions) {
  const { db, resourceType, resourceId, event, recipientType, rateLimit } = options;
  const notificationRef = db
    .collection('emailNotifications')
    .doc(notificationDocumentId(resourceType, resourceId, event, recipientType));
  const rateLimitRef = rateLimit
    ? db.collection('emailNotificationRateLimits').doc(rateLimit.uid)
    : null;
  const now = Timestamp.now();

  return db.runTransaction(async (transaction) => {
    const notificationSnapshot = await transaction.get(notificationRef);
    const current = notificationSnapshot.data();

    if (current?.status === 'sent') return { result: 'already_sent' as const };
    if (current?.status === 'sending') {
      const lastAttempt = current.updatedAt as Timestamp | undefined;
      if (lastAttempt && now.toMillis() - lastAttempt.toMillis() < SENDING_LEASE_MS) {
        return { result: 'in_progress' as const };
      }
    }

    if (rateLimit && rateLimitRef && !rateLimit.bypass) {
      const rateLimitSnapshot = await transaction.get(rateLimitRef);
      const lastAttempt = rateLimitSnapshot.data()?.lastAttemptAt as Timestamp | undefined;
      if (lastAttempt && now.toMillis() - lastAttempt.toMillis() < rateLimit.cooldownMs) {
        if (!notificationSnapshot.exists) {
          transaction.set(notificationRef, {
            resourceType,
            resourceId,
            event,
            recipientType,
            status: 'suppressed',
            attempts: 0,
            createdAt: now,
            updatedAt: now,
          });
        }
        return { result: 'rate_limited' as const };
      }
      transaction.set(rateLimitRef, { lastAttemptAt: now, updatedAt: now });
    }

    const attemptId = randomUUID();
    transaction.set(notificationRef, {
      resourceType,
      resourceId,
      event,
      recipientType,
      status: 'sending',
      attemptId,
      attempts: (typeof current?.attempts === 'number' ? current.attempts : 0) + 1,
      createdAt: current?.createdAt || now,
      updatedAt: now,
    });
    return { result: 'claimed' as const, attemptId, notificationRef };
  });
}

async function finishNotification(
  options: NotificationOptions,
  attemptId: string,
  status: 'sent' | 'failed',
  failureCode?: string
) {
  const ref = options.db
    .collection('emailNotifications')
    .doc(
      notificationDocumentId(
        options.resourceType,
        options.resourceId,
        options.event,
        options.recipientType
      )
    );

  await options.db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.data()?.attemptId !== attemptId) return;
    transaction.update(ref, {
      status,
      ...(failureCode ? { failureCode } : {}),
      updatedAt: Timestamp.now(),
    });
  });
}

export async function deliverNotification(
  options: NotificationOptions
): Promise<NotificationResult> {
  let claim: Awaited<ReturnType<typeof reserveNotification>>;
  try {
    claim = await reserveNotification(options);
  } catch (error) {
    console.error('Could not reserve email notification', {
      resourceType: options.resourceType,
      resourceId: options.resourceId,
      event: options.event,
      recipientType: options.recipientType,
      error,
    });
    return 'failed';
  }

  if (claim.result !== 'claimed') return claim.result;

  try {
    const message = await options.prepareMessage();
    await sendBrevoMessage(message);
    await finishNotification(options, claim.attemptId, 'sent');
    return 'sent';
  } catch (error) {
    const failureCode = error instanceof NotificationError ? error.code : 'delivery_failed';
    try {
      await finishNotification(options, claim.attemptId, 'failed', failureCode);
    } catch (recordError) {
      console.error('Could not record email notification failure', {
        resourceType: options.resourceType,
        resourceId: options.resourceId,
        event: options.event,
        recipientType: options.recipientType,
        recordError,
      });
    }
    console.error('Email notification delivery failed', {
      resourceType: options.resourceType,
      resourceId: options.resourceId,
      event: options.event,
      recipientType: options.recipientType,
      failureCode,
    });
    return 'failed';
  }
}

export function adminRecipients(): string[] {
  const entries = (process.env.ADMIN_NOTIFY_EMAILS || '')
    .split(',')
    .map((email) => email.trim())
    .filter(Boolean);
  const recipients = [...new Map(entries.map((email) => [email.toLowerCase(), email])).values()];
  if (!recipients.length || recipients.some((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    throw new NotificationError('admin_recipients_not_configured');
  }
  return recipients;
}

export function adminConsoleUrl(): string {
  const deploymentHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  const origin =
    process.env.ALLOWED_ORIGIN && process.env.ALLOWED_ORIGIN !== '*'
      ? process.env.ALLOWED_ORIGIN
      : deploymentHost
        ? `https://${deploymentHost}`
        : 'http://localhost:3000';
  const url = new URL(origin);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new NotificationError('admin_console_url_invalid');
  }
  url.hash = 'admin';
  return url.toString();
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const replacements: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return replacements[character];
  });
}

export function textToHtml(text: string): string {
  return `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
}

async function sendBrevoMessage(message: EmailMessage) {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.ORDER_EMAIL_FROM;
  if (!apiKey || !senderEmail) throw new NotificationError('email_configuration_missing');
  if (!message.recipients.length) throw new NotificationError('recipient_missing');

  const [primaryRecipient, ...bccRecipients] = message.recipients;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: { email: senderEmail },
        to: [{ email: primaryRecipient }],
        ...(bccRecipients.length
          ? { bcc: bccRecipients.map((email) => ({ email })) }
          : {}),
        subject: message.subject.replace(/[\r\n\x00-\x1f\x7f]+/g, ' ').slice(0, 200),
        textContent: message.text,
        htmlContent: message.html,
      }),
      signal: controller.signal,
    });
    await response.text();
    if (!response.ok) throw new NotificationError('provider_rejected');
  } catch (error) {
    if (error instanceof NotificationError) throw error;
    throw new NotificationError('provider_unavailable');
  } finally {
    clearTimeout(timeout);
  }
}
