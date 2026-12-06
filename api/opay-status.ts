import type { VercelRequest, VercelResponse } from '@vercel/node';
import { authenticateCaller, CallerAuthenticationError, sendJson } from '../server/emailNotifications.js';
import { getDb } from '../server/orderPricing.js';
import { queryCashierStatus } from '../server/opay.js';
import { settleOpayPayment } from '../server/opaySettlement.js';

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== 'POST') return sendJson(response, 405, { error: 'POST required.' });
  const body = request.body;
  if (!body || typeof body !== 'object' || typeof (body as any).orderId !== 'string') return sendJson(response, 400, { error: 'A valid orderId is required.' });
  try {
    const db = getDb();
    let caller;
    try { caller = await authenticateCaller(request, db); } catch (error) { if (error instanceof CallerAuthenticationError) return sendJson(response, 401, { error: 'A valid Firebase sign-in is required.' }); throw error; }
    const orderRef = db.collection('orders').doc((body as any).orderId);
    const orderSnapshot = await orderRef.get();
    if (!orderSnapshot.exists) return sendJson(response, 404, { error: 'Order not found.' });
    const order = orderSnapshot.data() as any;
    if (order.ownerId !== caller.decoded.uid && !caller.isAdmin) return sendJson(response, 403, { error: 'Not allowed.' });
    let result = null;
    if (order.paymentReference && order.paymentStatus !== 'paid') result = await settleOpayPayment(db, order.paymentReference, await queryCashierStatus(order.paymentReference));
    const fresh = (await orderRef.get()).data() as any;
    return sendJson(response, 200, { status: fresh?.paymentStatus || 'unpaid', orderStatus: fresh?.status, result: result?.result || null, totalNgn: fresh?.totalNgn || fresh?.serverTotalNgn || 0 });
  } catch (error) {
    console.error('OPay status failed', error);
    const message = error instanceof Error ? error.message : 'Unknown payment status error';
    return sendJson(response, 500, { error: 'Unable to check payment status.', details: message.slice(0, 240) });
  }
}
