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
  deliveryMethod?: 'bike' | 'bus';
  address: string;
  totalNgn: number;
  subtotalNgn?: number;
  serviceChargeNgn?: number;
  serverTotalNgn?: number;
  items?: Array<{
    name?: string;
    unit?: string;
    quantity?: number;
    priceNgn?: number;
    details?: string;
  }>;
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

function naira(value: unknown) {
  return `NGN ${typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('en-NG') : '0'}`;
}

function orderItemLines(order: OrderEmailRecord) {
  if (!Array.isArray(order.items) || order.items.length === 0) return ['No item details were recorded.'];
  return order.items.map((item) => {
    const quantity = typeof item.quantity === 'number' ? item.quantity : 0;
    const unit = item.unit || 'unit';
    const lineTotal = (item.priceNgn || 0) * quantity;
    return `- ${quantity}x ${item.name || 'Unnamed item'} (${unit}) — ${naira(lineTotal)}${item.details ? ` — Note: ${item.details}` : ''}`;
  });
}

function orderSummaryLines(order: OrderEmailRecord) {
  return [
    'ITEMS:',
    ...orderItemLines(order),
    '',
    `Subtotal: ${naira(order.subtotalNgn)}`,
    `Delivery / service charge: ${naira(order.serviceChargeNgn)}`,
    `Total: ${naira(order.totalNgn ?? order.serverTotalNgn)}`,
  ];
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
              `Delivery method: ${order.deliveryMethod === 'bus' ? 'Bus' : 'Bike'}.`,
              `Delivery address: ${order.address}.`,
              '',
              ...orderSummaryLines(order),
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

    const shouldNotifyAdmin = Boolean(currentEvent) || (order.status === 'cancelled' && customerInitiatedCancellation);
    if (shouldNotifyAdmin) {
      const event = order.status === 'cancelled' ? 'customer_cancelled' : `admin_${currentEvent?.event || 'order_update'}`;
      const orderCode =
        typeof order.orderCode === 'string' ? order.orderCode : orderId;
      const subject = order.status === 'cancelled'
        ? `Customer cancelled order ${orderCode}`
        : `Order ${orderCode} ${currentEvent?.subject || 'updated'}`;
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
              order.status === 'cancelled'
                ? `${order.customerName} cancelled their order.`
                : `Order ${orderCode} has been updated.`,
              `Order: ${orderCode}`,
              `Customer: ${order.customerName}`,
              `Phone: ${order.phone}`,
              `Area: ${order.districtName}`,
              `Address: ${order.address}`,
              `Bike: ${order.assignedBike}`,
              `Delivery method: ${order.deliveryMethod === 'bus' ? 'Bus' : 'Bike'}`,
              `Total: ${total}`,
              '',
              ...orderSummaryLines(order),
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
