import type { VercelRequest, VercelResponse } from '@vercel/node';
import { randomBytes } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { authenticateCaller, CallerAuthenticationError, sendJson } from '../server/emailNotifications.js';
import { getDb, calculateOrderTotal } from '../server/orderPricing.js';
import { createCashierPayment } from '../server/opay.js';

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== 'POST') return sendJson(response, 405, { error: 'POST required.' });
  const body = request.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1 || typeof (body as any).orderId !== 'string') return sendJson(response, 400, { error: 'A valid orderId is required.' });
  try {
    const db = getDb();
    let caller;
    try { caller = await authenticateCaller(request, db); } catch (error) { if (error instanceof CallerAuthenticationError) return sendJson(response, 401, { error: 'A valid Firebase sign-in is required.' }); throw error; }
    const orderId = (body as any).orderId;
    const orderRef = db.collection('orders').doc(orderId);
    const snapshot = await orderRef.get();
    if (!snapshot.exists) return sendJson(response, 404, { error: 'Order not found.' });
    const order = snapshot.data() as any;
    if (order.ownerId !== caller.decoded.uid) return sendJson(response, 403, { error: 'Not allowed.' });
    if (order.paymentStatus === 'paid') return sendJson(response, 409, { error: 'This order is already paid.', code: 'already_paid' });
    if (order.paymentStatus === 'pending') return sendJson(response, 409, { error: 'A payment is already pending for this order.', code: 'payment_pending' });
    const priced = await calculateOrderTotal(db, order);
    await orderRef.set({ ...priced, serverTotalNgn: priced.totalNgn, estimatedTotalNgn: priced.totalNgn, updatedAt: Timestamp.now() }, { merge: true });
    // OPay accepts references from 1 to 50 characters. Keep the order ID for
    // traceability, but use a compact timestamp/random suffix for retries.
    const reference = `MME-${orderId}-${Date.now().toString(36)}-${randomBytes(6).toString('hex')}`;
    const attemptRef = orderRef.collection('paymentAttempts').doc();
    await db.runTransaction(async (transaction) => {
      const fresh = await transaction.get(orderRef);
      const current = fresh.data() as any;
      if (current.paymentStatus === 'paid' || current.paymentStatus === 'pending') throw new Error('PAYMENT_STATE_CHANGED');
      transaction.set(attemptRef, { reference, amountKobo: priced.amountKobo, amountNgn: priced.totalNgn, currency: 'NGN', status: 'pending', createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
      transaction.update(orderRef, { status: 'awaiting_payment', paymentStatus: 'pending', paymentReference: reference, paymentPendingAt: Timestamp.now(), statusChangedAt: Timestamp.now(), updatedAt: Timestamp.now() });
    });
    let opay: any;
    try {
      opay = await createCashierPayment({ reference, amountKobo: priced.amountKobo, returnUrl: `${process.env.SITE_URL}/payment-return?orderId=${encodeURIComponent(orderId)}`, cancelUrl: `${process.env.SITE_URL}/payment-return?orderId=${encodeURIComponent(orderId)}&cancelled=1`, callbackUrl: `${process.env.SITE_URL}/api/opay-callback`, customerName: order.customerName, customerEmail: caller.decoded.email, customerPhone: order.phone, productName: `MarketMadeEasyAbj order ${order.orderCode || orderId}` });
    } catch (error) {
      await attemptRef.set({ status: 'failed', failureReason: 'OPay checkout creation failed', updatedAt: Timestamp.now() }, { merge: true });
      await orderRef.update({ paymentStatus: 'failed', updatedAt: Timestamp.now() });
      throw error;
    }
    const cashierUrl = opay?.data?.cashierUrl;
    if (typeof cashierUrl !== 'string') throw new Error('OPay did not return a cashier URL.');
    await attemptRef.set({ cashierUrl, opayOrderNo: opay.data.orderNo || null, updatedAt: Timestamp.now() }, { merge: true });
    return sendJson(response, 200, { cashierUrl, reference, totalNgn: priced.totalNgn });
  } catch (error) {
    console.error('OPay create failed', error);
    const message = error instanceof Error ? error.message : 'Unknown payment error';
    return sendJson(response, 500, { error: 'Unable to start OPay checkout.', code: 'opay_create_failed', details: message.slice(0, 240) });
  }
}
