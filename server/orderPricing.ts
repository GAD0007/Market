import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getFirebaseAdminApp } from './firebaseAdmin.js';
import { DISTRICT_SERVICE_CHARGES, MARKET_PRODUCT_PRICES } from '../src/data/marketPricing.js';

export interface PriceableItem { productId?: unknown; name?: unknown; quantity?: unknown; }
export interface PricedOrder { subtotalNgn: number; serviceChargeNgn: number; totalNgn: number; amountKobo: number; }

export async function calculateOrderTotal(db: Firestore, order: { items?: unknown; districtId?: unknown }): Promise<PricedOrder> {
  if (!Array.isArray(order.items) || order.items.length === 0) throw new Error('Order has no items.');
  const products = await db.collection('products').get();
  const overrides = new Map<string, { priceNgn: number; isAvailable?: boolean; isDeleted?: boolean }>();
  products.forEach((snapshot) => {
    const data = snapshot.data();
    if (typeof data.priceNgn === 'number') overrides.set(snapshot.id, data as { priceNgn: number; isAvailable?: boolean; isDeleted?: boolean });
  });

  let subtotalNgn = 0;
  for (const raw of order.items as PriceableItem[]) {
    const productId = typeof raw.productId === 'string' ? raw.productId : '';
    const quantity = raw.quantity as number;
    if (!productId || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100) {
      throw new Error('Every item must have a valid catalog product and quantity.');
    }
    const override = overrides.get(productId);
    if (override?.isAvailable === false || override?.isDeleted === true) throw new Error('An item is no longer available.');
    const priceNgn = override?.priceNgn ?? MARKET_PRODUCT_PRICES[productId];
    if (!Number.isSafeInteger(priceNgn) || priceNgn < 0) throw new Error('An item price is unavailable.');
    subtotalNgn += priceNgn * quantity;
  }
  const serviceChargeNgn = DISTRICT_SERVICE_CHARGES[String(order.districtId || '')] ?? 0;
  if (!serviceChargeNgn) throw new Error('The delivery district is invalid.');
  const totalNgn = subtotalNgn + serviceChargeNgn;
  return { subtotalNgn, serviceChargeNgn, totalNgn, amountKobo: totalNgn * 100 };
}

export function getDb() { return getFirestore(getFirebaseAdminApp()); }
