import { createHmac, timingSafeEqual } from 'node:crypto';

const COUNTRY = 'NG';
const CURRENCY = 'NGN';

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured.`);
  return value;
}

function baseUrl() { return (process.env.OPAY_BASE_URL || 'https://testapi.opaycheckout.com').replace(/\/$/, ''); }

function hmac(algorithm: string, secret: string, value: string) {
  return createHmac(algorithm, secret).update(value).digest('hex');
}

export function verifyCallbackSignature(payload: unknown, signature: unknown) {
  if (typeof signature !== 'string') return false;
  const value = payload as Record<string, unknown>;
  const refunded = value.refunded === true ? 't' : 'f';
  const authJson = `{Amount:"${String(value.amount ?? '')}",Currency:"${String(value.currency ?? '')}",Reference:"${String(value.reference ?? '')}",Refunded:${refunded},Status:"${String(value.status ?? '')}",Timestamp:"${String(value.timestamp ?? '')}",Token:"${String(value.token ?? '')}",TransactionID:"${String(value.transactionId ?? '')}"}`;
  const expected = hmac('sha3-512', required('OPAY_SECRET_KEY'), authJson);
  const left = Buffer.from(expected, 'utf8');
  const right = Buffer.from(signature, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

async function opayPost(path: string, body: Record<string, unknown>, bearer: string) {
  const json = JSON.stringify(body);
  const response = await fetch(`${baseUrl()}${path}`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
      MerchantId: required('OPAY_MERCHANT_ID'),
    },
    body: json,
  });
  const result = (await response.json().catch(() => ({}))) as Record<string, any>;
  if (!response.ok) throw new Error(`OPay request failed (${response.status}).`);
  if (!['00000', '00'].includes(String(result.code))) {
    const code = typeof result.code === 'string' ? result.code : 'unknown_code';
    const message = typeof result.message === 'string' ? result.message : 'OPay rejected the request.';
    throw new Error(`OPay rejected the request (${code}): ${message}`);
  }
  return result;
}

export function createCashierPayment(input: {
  reference: string; amountKobo: number; returnUrl: string; callbackUrl: string; cancelUrl: string;
  customerName: string; customerEmail?: string; customerPhone?: string; productName: string;
}) {
  return opayPost('/api/v1/international/cashier/create', {
    country: COUNTRY,
    reference: input.reference,
    amount: { total: input.amountKobo, currency: CURRENCY },
    returnUrl: input.returnUrl,
    callbackUrl: input.callbackUrl,
    cancelUrl: input.cancelUrl,
    expireAt: 30,
    evokeOpay: true,
    product: { name: input.productName, description: 'MarketMadeEasyAbj order' },
    userInfo: {
      userName: input.customerName,
      ...(input.customerEmail ? { userEmail: input.customerEmail } : {}),
      ...(input.customerPhone ? { userMobile: input.customerPhone } : {}),
    },
  }, required('OPAY_PUBLIC_KEY'));
}

export function queryCashierStatus(reference: string) {
  // Keep the serialized field order aligned with OPay's documented Nigeria
  // status examples because the HMAC is calculated over the JSON body.
  const body = { country: COUNTRY, reference };
  // OPay documents SHA-512 HMAC for server API request signatures.
  return opayPost('/api/v1/international/cashier/status', body, hmac('sha512', required('OPAY_SECRET_KEY'), JSON.stringify(body)));
}

export const opayCurrency = CURRENCY;
