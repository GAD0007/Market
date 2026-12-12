import { useEffect, useState } from 'react';
import { User } from '../lib/auth';
import { checkOpayStatus } from '../lib/opay';
import { createOpayCheckout } from '../lib/opay';
import { formatNaira } from '../data/marketData';
import { db } from '../lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import type { OrderReceipt } from './CartDrawer';

const RECEIPTS_STORAGE_KEY = 'market_boys_receipts_v2';

export function PaymentReturn({ user }: { user: User | null }) {
  const orderId = new URLSearchParams(window.location.search).get('orderId') || '';
  const cancelled = new URLSearchParams(window.location.search).get('cancelled') === '1';
  const [status, setStatus] = useState('checking');
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [retrying, setRetrying] = useState(false);
  const [receiptSaved, setReceiptSaved] = useState(false);

  useEffect(() => {
    if (!user || !orderId) return;
    let active = true;
    let timer: number | undefined;
    const check = async () => {
      try {
        const result = await checkOpayStatus(orderId);
        if (!active) return;
        setStatus(result.status || 'unpaid');
        setTotal(result.totalNgn || 0);
        if (result.status === 'paid') {
          const orderSnapshot = await getDoc(doc(db, 'orders', orderId));
          if (orderSnapshot.exists()) {
            const order = orderSnapshot.data() as any;
            const receipt: OrderReceipt = {
              orderId: order.orderCode || orderId,
              createdAt: order.paymentConfirmedAt?.toDate?.().toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) || new Date().toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }),
              customerName: order.customerName || 'Abuja Customer',
              phone: order.phone || 'Not provided',
              districtName: order.districtName || order.districtId || 'Abuja',
              assignedBike: order.assignedBike || 'Dispatch team',
              deliveryMethod: order.deliveryMethod || 'bike',
              address: order.address || '',
              scheduleType: order.scheduleType || 'Same-Day Dispatch',
              scheduleSlot: order.scheduleSlot || '',
              itemsSummary: Array.isArray(order.items) ? order.items.map((item: any) => ({ name: item.name, unit: item.unit, quantity: item.quantity, lineTotalNgn: Number(item.priceNgn || 0) * Number(item.quantity || 0) })) : [],
              subtotalNgn: Number(order.subtotalNgn || order.serverTotalNgn || 0),
              serviceChargeNgn: Number(order.serviceChargeNgn || 0),
              totalNgn: Number(order.totalNgn || order.serverTotalNgn || result.totalNgn || 0),
              notes: order.notes || '',
            };
            const saved = JSON.parse(localStorage.getItem(RECEIPTS_STORAGE_KEY) || '[]') as OrderReceipt[];
            if (!saved.some((item) => item.orderId === receipt.orderId)) {
              localStorage.setItem(RECEIPTS_STORAGE_KEY, JSON.stringify([receipt, ...saved].slice(0, 15)));
            }
            setReceiptSaved(true);
          }
        }
        if (result.status === 'pending') timer = window.setTimeout(check, 3000);
      } catch (value) { if (active) setError(value instanceof Error ? value.message : 'Unable to check payment.'); }
    };
    void check();
    return () => { active = false; if (timer) window.clearTimeout(timer); };
  }, [user, orderId]);

  const title = cancelled ? 'Payment cancelled' : status === 'paid' ? 'Payment confirmed' : status === 'pending' ? 'Payment is still pending' : status === 'failed' ? 'Payment did not complete' : 'Checking payment status';
  async function retryPayment() {
    setRetrying(true); setError('');
    try { const result = await createOpayCheckout(orderId); if (result.cashierUrl) window.location.assign(result.cashierUrl); }
    catch (value) { setError(value instanceof Error ? value.message : 'Unable to retry payment.'); }
    finally { setRetrying(false); }
  }
  return <main className="flex min-h-screen items-center justify-center bg-[#FAFAF8] px-5 py-12 text-[#14221B]"><div className="w-full max-w-md rounded-2xl border border-[#E7E5E4] bg-white p-6 text-center shadow-sm"><p className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">Order payment</p><h1 className="mt-2 font-display text-2xl font-bold">{title}</h1>{orderId && <p className="mt-2 font-mono text-xs text-[#52525B]">Order {orderId}</p>}{total > 0 && <p className="mt-4 text-sm text-[#52525B]">Amount: <strong className="text-[#14221B]">{formatNaira(total)}</strong></p>}{receiptSaved && <p className="mt-4 text-sm font-semibold text-[#15803D]">Your receipt is now available in the cart.</p>}{error && <p className="mt-4 text-sm text-[#DC2626]">{error}</p>}{!user && <p className="mt-4 text-sm text-[#52525B]">Sign in again to check this payment.</p>}{user && orderId && (cancelled || status === 'failed') && <button type="button" onClick={retryPayment} disabled={retrying} className="mt-5 inline-flex min-h-[42px] items-center justify-center rounded-lg bg-[#DC2626] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">{retrying ? 'Opening OPay...' : 'Retry payment'}</button>}<p className="mt-5 text-xs leading-relaxed text-[#52525B]">This page only checks the server payment status. It never marks an order paid in the browser.</p><a href="/" className="mt-6 inline-flex min-h-[42px] items-center justify-center rounded-lg bg-[#14221B] px-5 py-2 text-sm font-semibold text-white">Return to MarketMadeEasyAbj</a></div></main>;
}
