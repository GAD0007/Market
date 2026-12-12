import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { adminConsoleUrl, adminRecipients, deliverNotification, escapeHtml, textToHtml } from './emailNotifications.js';
import { opayCurrency } from './opay.js';

function amountOf(value: unknown) { return typeof value === 'number' ? value : Number(value); }

export async function settleOpayPayment(db: Firestore, reference: string, statusData: any) {
  const data = statusData?.data;
  if (!data || data.reference !== reference) return { result: 'ignored' as const };
  const attemptQuery = await db.collectionGroup('paymentAttempts').where('reference', '==', reference).limit(1).get();
  if (attemptQuery.empty) return { result: 'unknown_reference' as const };
  const attemptSnapshot = attemptQuery.docs[0];
  const attempt = attemptSnapshot.data();
  const orderRef = attemptSnapshot.ref.parent.parent;
  if (!orderRef) return { result: 'invalid_attempt' as const };
  const orderSnapshot = await orderRef.get();
  if (!orderSnapshot.exists) return { result: 'missing_order' as const };
  const order = orderSnapshot.data() as any;
  const status = String(data.status || '').toUpperCase();
  const amountMatches = amountOf(data.amount?.total) === attempt.amountKobo;
  const currencyMatches = data.amount?.currency === opayCurrency;
  const referenceMatches = data.reference === attempt.reference;
  const nextAttemptStatus = status === 'SUCCESS' && amountMatches && currencyMatches && referenceMatches
    ? 'success' : status === 'PENDING' || status === 'INITIAL' ? 'pending' : 'failed';

  let becamePaid = false;
  await db.runTransaction(async (transaction) => {
    const freshOrder = await transaction.get(orderRef);
    const freshAttempt = await transaction.get(attemptSnapshot.ref);
    const currentOrder = freshOrder.data() as any;
    const currentAttempt = freshAttempt.data() as any;
    if (currentOrder?.paymentStatus === 'paid') return;
    transaction.set(attemptSnapshot.ref, {
      status: nextAttemptStatus,
      opayStatus: status,
      updatedAt: Timestamp.now(),
    }, { merge: true });
    if (nextAttemptStatus === 'success') {
      becamePaid = true;
      transaction.update(orderRef, {
        paymentStatus: 'paid',
        paymentConfirmedAt: Timestamp.now(),
        status: currentOrder.status === 'awaiting_payment' ? 'pending_sourcing' : currentOrder.status,
        ...(currentOrder.status === 'awaiting_payment' ? { pendingSourcingAt: Timestamp.now(), statusChangedAt: Timestamp.now() } : {}),
        updatedAt: Timestamp.now(),
      });
    } else if (currentOrder.paymentStatus !== 'paid') {
      transaction.update(orderRef, { paymentStatus: nextAttemptStatus === 'pending' ? 'pending' : 'failed', ...(nextAttemptStatus === 'failed' ? { paymentFailedAt: Timestamp.now() } : {}), updatedAt: Timestamp.now() });
    }
    void currentAttempt;
  });

  if (becamePaid) await sendPaymentConfirmationEmails(db, orderRef.id, order);
  return { result: nextAttemptStatus as 'success' | 'pending' | 'failed' };
}

async function sendPaymentConfirmationEmails(db: Firestore, orderId: string, order: any) {
  const code = typeof order.orderCode === 'string' ? order.orderCode : orderId;
  const total = `NGN ${Number(order.totalNgn || order.serverTotalNgn || 0).toLocaleString('en-NG')}`;
  const items = Array.isArray(order.items) && order.items.length
    ? order.items.map((item: any) => `- ${item.quantity || 0}x ${item.name || 'Unnamed item'} (${item.unit || 'unit'}) — NGN ${Number((item.priceNgn || 0) * (item.quantity || 0)).toLocaleString('en-NG')}${item.details ? ` — Note: ${item.details}` : ''}`)
    : ['No item details were recorded.'];
  const itemSummary = ['ITEMS:', ...items, '', `Subtotal: NGN ${Number(order.subtotalNgn || 0).toLocaleString('en-NG')}`, `Delivery / service charge: NGN ${Number(order.serviceChargeNgn || 0).toLocaleString('en-NG')}`, `Total: ${total}`];
  await deliverNotification({
    db, resourceType: 'order', resourceId: orderId, event: 'payment_confirmed', recipientType: 'customer',
    prepareMessage: async () => {
      const { getAuth } = await import('firebase-admin/auth');
      const customer = await getAuth().getUser(order.ownerId);
      const text = [`Hello ${order.customerName || customer.displayName || 'Customer'},`, '', `Your MarketMadeEasyAbj order ${code} has been received and payment confirmed.`, `Delivery method: ${order.deliveryMethod === 'bus' ? 'Bus' : 'Bike'}.`, `Amount paid: ${total}.`, '', ...itemSummary, '', 'We will now begin sourcing your order.'].join('\n');
      return { recipients: customer.email ? [customer.email] : [], subject: `Payment confirmed for order ${code}`, text, html: textToHtml(text) };
    },
  });
  await deliverNotification({
    db, resourceType: 'order', resourceId: orderId, event: 'new_order_payment_confirmed', recipientType: 'admin',
    prepareMessage: async () => {
      const text = [`Payment confirmed for order ${code}.`, `Customer: ${order.customerName}`, `Total: ${total}`, `Area: ${order.districtName}`, `Delivery method: ${order.deliveryMethod === 'bus' ? 'Bus' : 'Bike'}`, `Phone: ${order.phone}`, '', ...itemSummary].join('\n');
      const url = adminConsoleUrl();
      return { recipients: adminRecipients(), subject: `Paid order ${code} ready for sourcing`, text, html: `${textToHtml(text)}<p><a href="${escapeHtml(url)}">Open Admin Console</a></p>` };
    },
  });
}
