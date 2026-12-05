import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDb } from '../server/orderPricing.js';
import { queryCashierStatus, verifyCallbackSignature } from '../server/opay.js';
import { settleOpayPayment } from '../server/opaySettlement.js';

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== 'POST') return response.status(405).json({ error: 'POST required.' });
  const body = request.body as any;
  if (!body?.payload?.reference || !verifyCallbackSignature(body.payload, body.sha512)) return response.status(401).json({ error: 'Invalid callback.' });
  try {
    const result = await settleOpayPayment(getDb(), String(body.payload.reference), await queryCashierStatus(String(body.payload.reference)));
    return response.status(200).json({ received: true, result: result.result });
  } catch (error) { console.error('OPay callback failed', error); return response.status(500).json({ error: 'Callback processing failed.' }); }
}
