import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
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

interface OrderEmailRecord {
  ownerId: string;
  orderCode: string;
  customerName: string;
  phone: string;
  districtName: string;
  assignedBike: string;
  address: string;
  totalNgn: number;
  status: string;
  cancelledByUid?: string;
}

type EmailableOrderStatus =
  | 'pending_sourcing'
  | 'sourcing_in_market'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'pending_approval'
  | 'awaiting_payment';

const CUSTOMER_STATUS_EMAILS: Partial<
  Record<EmailableOrderStatus, { event: string; subject: string; message: string }>
> = {
  pending_sourcing: {
    event: 'received',
    subject: 'received',
    message: 'has been received',
  },
  sourcing_in_market: {
    event: 'sourcing_started',
    subject: 'sourcing started',
    message: 'is now being sourced in the market',
  },
  out_for_delivery: {
    event: 'out_for_delivery',
    subject: 'out for delivery',
    message: 'is out for delivery',
  },
  delivered: {
    event: 'delivered',
    subject: 'delivered',
    message: 'has been delivered',
  },
  cancelled: {
    event: 'cancelled',
    subject: 'cancelled',
    message: 'has been cancelled',
  },
};

function isOrderId(value: unknown): value is string {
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
    !isOrderId((body as { orderId?: unknown }).orderId)
  ) {
    return sendJson(response, 400, { error: 'A valid orderId is required.' });
  }
  const orderId = (body as { orderId: string }).orderId;

  try {
    const app = getFirebaseAdminApp();
    const db = getFirestore(app);
    let caller;
    try {
      caller = await authenticateCaller(request, db);
    } catch (error) {
      if (error instanceof CallerAuthenticationError) {
        return sendJson(response, 401, {
          error: 'A valid Firebase sign-in is required.',
        });
      }
      throw error;
    }

    const orderSnapshot = await db.collection('orders').doc(orderId).get();
    if (!orderSnapshot.exists) return sendJson(response, 404, { error: 'Order not found.' });
    const order = orderSnapshot.data() as OrderEmailRecord;
    const isOwner = caller.decoded.uid === order.ownerId;
    if (!caller.isAdmin && !isOwner) return sendJson(response, 403, { error: 'Not allowed.' });

    const customerInitiatedCancellation =
      order.status === 'cancelled' && order.cancelledByUid === order.ownerId;
    if (
      !caller.isAdmin &&
      (order.status !== 'pending_sourcing' &&
        !(order.status === 'cancelled' && customerInitiatedCancellation))
    ) {
      return sendJson(response, 403, { error: 'Not allowed to notify for this order status.' });
    }

    const results: string[] = [];
    const currentEvent =
      CUSTOMER_STATUS_EMAILS[order.status as EmailableOrderStatus];

    if (currentEvent) {
      results.push(
        await deliverNotification({
          db,
          resourceType: 'order',
          resourceId: orderId,
          event: currentEvent.event,
          recipientType: 'customer',
          prepareMessage: async () => {
            const customer = await getAuth(app).getUser(order.ownerId);
            if (!customer.email) throw new Error('Customer email is unavailable.');
            const name =
              typeof order.customerName === 'string'
                ? order.customerName
                : customer.displayName || 'Customer';
            const orderCode =
              typeof order.orderCode === 'string' ? order.orderCode : orderId;
            const subject = `Order ${orderCode} ${currentEvent.subject}`;
            const text = [
              `Hello ${name},`,
              '',
              `Your MarketMadeEasyAbj order ${orderCode} ${currentEvent.message}.`,
              `Current status: ${order.status.replace(/_/g, ' ')}.`,
              `Delivery area: ${order.districtName}.`,
              '',
              'Thank you for shopping with MarketMadeEasyAbj.',
            ].join('\n');
            return {
              recipients: [customer.email],
              subject,
              text,
              html: textToHtml(text),
            };
          },
        })
      );
    }

    const shouldNotifyAdmin =
      order.status === 'pending_sourcing' ||
      (order.status === 'cancelled' && customerInitiatedCancellation);
    if (shouldNotifyAdmin) {
      const event = order.status === 'pending_sourcing' ? 'new_order' : 'customer_cancelled';
      const orderCode =
        typeof order.orderCode === 'string' ? order.orderCode : orderId;
      const subject =
        order.status === 'pending_sourcing'
          ? `New MarketMadeEasyAbj order ${orderCode}`
          : `Customer cancelled order ${orderCode}`;
      const total =
        typeof order.totalNgn === 'number' && Number.isFinite(order.totalNgn)
          ? `NGN ${order.totalNgn.toLocaleString('en-NG')}`
          : 'Unavailable';
      results.push(
        await deliverNotification({
          db,
          resourceType: 'order',
          resourceId: orderId,
          event,
          recipientType: 'admin',
          prepareMessage: async () => {
            const adminUrl = adminConsoleUrl();
            const text = [
              order.status === 'pending_sourcing'
                ? `A new order was placed by ${order.customerName}.`
                : `${order.customerName} cancelled their order.`,
              `Order: ${orderCode}`,
              `Phone: ${order.phone}`,
              `Area: ${order.districtName}`,
              `Bike: ${order.assignedBike}`,
              `Total: ${total}`,
              '',
              `Open the Admin Console: ${adminUrl}`,
            ].join('\n');
            return {
              recipients: adminRecipients(),
              subject,
              text,
              html: `${textToHtml(text.split('\n').slice(0, -2).join('\n'))}<p><a href="${escapeHtml(adminUrl)}">Open Admin Console</a></p>`,
            };
          },
        })
      );
    }

    if (!results.length) return sendJson(response, 200, { status: 'no_notification' });
    const failed = results.includes('failed');
    return sendJson(response, failed ? 502 : 200, {
      status: failed ? 'failed' : 'complete',
      notifications: results,
    });
  } catch (error) {
    console.error('Order email request failed', error);
    return sendJson(response, 500, { error: 'Unable to process the order email request.' });
  }
}
