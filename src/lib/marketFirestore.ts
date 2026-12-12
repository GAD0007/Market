import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, query,
  serverTimestamp, setDoc, updateDoc, where, type DocumentData, type QueryConstraint,
  type Timestamp,
} from 'firebase/firestore';
import { db } from './firebase';
import { resolveProductImage, type MarketProduct } from '../data/marketData';
import { DELIVERY_CHARGES } from '../data/marketPricing';

export type OrderStatus = 'pending_approval' | 'awaiting_payment' | 'pending_sourcing' | 'sourcing_in_market' | 'out_for_delivery' | 'delivered' | 'cancelled';
export type ApiTimestamp = Timestamp;
export interface ShoppingListLineItem { productId?: string; name: string; unit: string; quantity: number; priceNgn: number; isCustom?: boolean; details?: string }
export interface SavedShoppingList { id: string; ownerId: string; title: string; districtId: string; items: ShoppingListLineItem[]; createdAt?: ApiTimestamp | null; updatedAt?: ApiTimestamp | null }
export interface UserPrivateProfile { ownerId: string; fullName: string; phone: string; defaultDistrictId: string; defaultAddress: string; updatedAt?: ApiTimestamp | null }
export interface FirestoreMarketOrder { id: string; marketId?: string; deliveryMethod: 'bike' | 'bus'; orderCode: string; ownerId: string; customerName: string; phone: string; districtId: string; districtName: string; assignedBike: string; assignedShopperName: string; address: string; scheduleType: 'Same-Day Dispatch' | 'Scheduled Delivery'; scheduleSlot: string; items: ShoppingListLineItem[]; subtotalNgn: number; serviceChargeNgn: number; totalNgn?: number; estimatedTotalNgn?: number; serverTotalNgn?: number; notes: string; status: OrderStatus; paymentStatus?: 'unpaid' | 'pending' | 'paid' | 'failed'; paymentReference?: string; cancelledByUid?: string; adminViewedAt?: ApiTimestamp | null; paymentPendingAt?: ApiTimestamp | null; paymentConfirmedAt?: ApiTimestamp | null; paymentFailedAt?: ApiTimestamp | null; pendingSourcingAt?: ApiTimestamp | null; sourcingStartedAt?: ApiTimestamp | null; outForDeliveryAt?: ApiTimestamp | null; deliveredAt?: ApiTimestamp | null; cancelledAt?: ApiTimestamp | null; statusChangedAt?: ApiTimestamp | null; createdAt?: ApiTimestamp | null; updatedAt?: ApiTimestamp | null }
export interface MarketShopper { id: string; marketId?: string; name: string; roleLabel: 'Market Boy' | 'Market Girl'; marketLocation: string; specialty: string; bikeCode: string; isAvailable: boolean; updatedAt?: ApiTimestamp | null }
export interface CustomSpottedItem { id: string; name: string; unit: string; priceNgn: number }
export interface CameraSession { id: string; marketId?: string; shopperId: string; shopperName: string; shopperRole: 'Market Boy' | 'Market Girl'; marketLocation: string; title: string; status: 'live' | 'ended'; featuredProductIds: string[]; customSpottedItems: CustomSpottedItem[]; createdByUid: string; createdAt?: ApiTimestamp | null; updatedAt?: ApiTimestamp | null }
export interface MarketVideo { id: string; marketId: string; marketName: string; title: string; description?: string; youtubeUrl: string; youtubeId: string; isActive: boolean; createdByUid: string; createdAt?: ApiTimestamp | null; updatedAt?: ApiTimestamp | null }
export interface VideoCallDoc { id: string; sessionId: string; shopperName: string; marketLocation: string; customerId: string; customerName: string; status: 'ringing' | 'active' | 'ended'; offerSdp: string; answerSdp: string; selectedItemNames: string[]; createdAt?: ApiTimestamp | null; updatedAt?: ApiTimestamp | null }
export interface AdminConnector { id: string; name: string; category: 'Messaging' | 'Camera & Video' | 'Dispatch Fleet' | 'Database' | 'Webhook'; enabled: boolean; endpointOrValue: string; statusLabel: string; notes: string; updatedByUid: string; updatedAt?: ApiTimestamp | null }
export interface StorefrontConfig { whatsappNumber: string; whatsappDisplay: string; dispatchActive: boolean; cloudinaryCloudName?: string; cloudinaryUploadPreset?: string; updatedAt?: ApiTimestamp | null }
export interface DeliveryPricing { bike: Record<string, number>; bus: Record<string, number>; updatedByUid?: string; updatedAt?: ApiTimestamp | null }
export interface FirestoreProductDoc { id: string; marketId?: string; name: string; category: MarketProduct['category']; unit: string; priceNgn: number; marketSource: string; note: string; image: string; isAvailable: boolean; isCustomProduct?: boolean; isDeleted?: boolean; updatedByUid?: string; createdAt?: ApiTimestamp | null; updatedAt?: ApiTimestamp | null }
export interface MergedMarketProduct extends MarketProduct { isAvailable: boolean; isOverridden: boolean; isCustomProduct: boolean }
export interface AdminGrant { uid: string; email: string; role: 'super_admin' | 'market_admin'; marketIds: string[]; canManageProducts: boolean; canManageOrders: boolean; canManageCameras: boolean; grantedAt?: ApiTimestamp | null; grantedBy: string; createdAt?: ApiTimestamp | null; updatedAt?: ApiTimestamp | null }

function row<T>(snapshot: { id: string; data(): DocumentData }): T { return { id: snapshot.id, ...snapshot.data() } as T; }
function newestFirst<T extends { createdAt?: ApiTimestamp | null; updatedAt?: ApiTimestamp | null }>(items: T[]) {
  return items.sort((a, b) => (b.updatedAt?.toMillis?.() || b.createdAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || a.createdAt?.toMillis?.() || 0));
}
function subscribe<T extends { createdAt?: ApiTimestamp | null; updatedAt?: ApiTimestamp | null }>(collectionName: string, callback: (items: T[]) => void, ...constraints: QueryConstraint[]) {
  const source = constraints.length ? query(collection(db, collectionName), ...constraints) : collection(db, collectionName);
  return onSnapshot(source, (snapshot) => callback(newestFirst(snapshot.docs.map((item) => row<T>(item)))), (error) => console.error(`Firestore ${collectionName} subscription failed`, error));
}

export function subscribeStorefrontConfig(onData: (config: StorefrontConfig | null) => void) { return onSnapshot(doc(db, 'storefront', 'config'), (snapshot) => onData(snapshot.exists() ? row<StorefrontConfig>(snapshot) : null), (error) => console.error('Storefront subscription failed', error)); }
export async function saveStorefrontConfig(config: Partial<Omit<StorefrontConfig, 'updatedAt'>>) { await setDoc(doc(db, 'storefront', 'config'), { ...config, updatedAt: serverTimestamp() }, { merge: true }); }
export function subscribeDeliveryPricing(onData: (pricing: DeliveryPricing) => void) {
  return onSnapshot(doc(db, 'settings', 'deliveryPricing'), (snapshot) => {
    const data = snapshot.exists() ? snapshot.data() : {};
    onData({
      bike: { ...DELIVERY_CHARGES.bike, ...(data.bike as Record<string, number> | undefined) },
      bus: { ...DELIVERY_CHARGES.bus, ...(data.bus as Record<string, number> | undefined) },
      updatedByUid: data.updatedByUid as string | undefined,
      updatedAt: data.updatedAt as ApiTimestamp | null | undefined,
    });
  }, (error) => console.error('Delivery pricing subscription failed', error));
}
export async function saveDeliveryPricing(uid: string, pricing: Pick<DeliveryPricing, 'bike' | 'bus'>) {
  await setDoc(doc(db, 'settings', 'deliveryPricing'), { ...pricing, updatedByUid: uid, updatedAt: serverTimestamp() });
}
export function subscribeProductCatalog(onData: (items: FirestoreProductDoc[]) => void) { return subscribe<FirestoreProductDoc>('products', onData); }
export async function upsertProductCatalogItem(id: string, uid: string, data: Omit<FirestoreProductDoc, 'id' | 'updatedByUid' | 'createdAt' | 'updatedAt'>) { await setDoc(doc(db, 'products', id), { ...data, updatedByUid: uid, updatedAt: serverTimestamp() }, { merge: true }); }
export async function deleteProductCatalogItem(id: string) { await deleteDoc(doc(db, 'products', id)); }
export function mergeMarketProducts(defaults: MarketProduct[], firestoreDocs: FirestoreProductDoc[], includeHidden = false): MergedMarketProduct[] {
  const docMap = new Map(firestoreDocs.map((item) => [item.id, item]));
  const defaultIds = new Set(defaults.map((item) => item.id));
    const mergedDefaults: MergedMarketProduct[] = defaults.flatMap<MergedMarketProduct>((base) => {
      const override = docMap.get(base.id);
        if(!override) return [{ ...base, isAvailable: true, isOverridden: false, isCustomProduct: false }];
        if(override.isDeleted) return [];
    return [{
      ...base,
      name: override.name || base.name,
      category: override.category || base.category,
      unit: override.unit || base.unit,
      priceNgn: typeof override.priceNgn === 'number' ? override.priceNgn : base.priceNgn,
      marketSource: override.marketSource || base.marketSource,
      note: override.note ?? base.note,
      image: resolveProductImage(override.image, override.category || base.category, base.image),
      isAvailable: override.isAvailable !== false,
      isOverridden: true,
      isCustomProduct: false,
  }];
});
const addedProducts: MergedMarketProduct[] = firestoreDocs
  .filter((item) => !defaultIds.has(item.id) && !item.isDeleted)
  .map((item) => ({
    id: item.id,
    name: item.name,
    category: item.category,
    unit: item.unit,
    priceNgn: item.priceNgn,
    marketSource: item.marketSource || 'Abuja Market',
    note: item.note || '',
    image: resolveProductImage(item.image, item.category),
    isAvailable: item.isAvailable !== false,
    isOverridden: true,
    isCustomProduct: true,
  }));
const combined = [...mergedDefaults, ...addedProducts];
return includeHidden ? combined : combined.filter((item) => item.isAvailable);
}
export async function getUserPrivateProfile(uid: string) { const snapshot = await getDoc(doc(db, 'profiles', uid)); return snapshot.exists() ? row<UserPrivateProfile>(snapshot) : null; }
export async function saveUserPrivateProfile(uid: string, profile: Omit<UserPrivateProfile, 'ownerId' | 'updatedAt'>) { await setDoc(doc(db, 'profiles', uid), { ...profile, ownerId: uid, updatedAt: serverTimestamp() }, { merge: true }); }
export function subscribeUserShoppingLists(uid: string, onData: (items: SavedShoppingList[]) => void) { return subscribe<SavedShoppingList>('shoppingLists', onData, where('ownerId', '==', uid)); }
export async function createShoppingList(uid: string, title: string, districtId: string, items: ShoppingListLineItem[]) { const result = await addDoc(collection(db, 'shoppingLists'), { ownerId: uid, title, districtId, items, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }); return result.id; }
export async function deleteShoppingList(id: string) { await deleteDoc(doc(db, 'shoppingLists', id)); }
export function subscribeCustomerOrders(uid: string, onData: (items: FirestoreMarketOrder[]) => void) { return subscribe<FirestoreMarketOrder>('orders', onData, where('ownerId', '==', uid)); }
export function subscribeAllOrdersAdmin(onData: (items: FirestoreMarketOrder[]) => void) { return subscribe<FirestoreMarketOrder>('orders', onData); }
export function subscribeMarketOrders(marketId: string, onData: (items: FirestoreMarketOrder[]) => void) { return subscribe<FirestoreMarketOrder>('orders', onData, where('marketId', '==', marketId)); }
export async function createMarketOrder(uid: string, order: Omit<FirestoreMarketOrder, 'id' | 'ownerId' | 'status' | 'assignedShopperName' | 'createdAt' | 'updatedAt' | 'totalNgn'>) { const result = await addDoc(collection(db, 'orders'), { ...order, ownerId: uid, status: 'pending_approval', assignedShopperName: '', paymentStatus: 'unpaid', totalNgn: 0, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }); return result.id; }
export async function cancelCustomerOrder(id: string, uid: string) { const now = serverTimestamp(); await updateDoc(doc(db, 'orders', id), { status: 'cancelled', cancelledByUid: uid, cancelledAt: now, statusChangedAt: now, updatedAt: now }); }
export async function adminUpdateOrderDispatch(id: string, update: Partial<Pick<FirestoreMarketOrder, 'status' | 'assignedBike' | 'assignedShopperName'>>) {
  const now = serverTimestamp();
  const statusTimestamps: Record<string, unknown> = {};
  if (update.status === 'pending_sourcing') statusTimestamps.pendingSourcingAt = now;
  if (update.status === 'sourcing_in_market') statusTimestamps.sourcingStartedAt = now;
  if (update.status === 'out_for_delivery') statusTimestamps.outForDeliveryAt = now;
  if (update.status === 'delivered') statusTimestamps.deliveredAt = now;
  await updateDoc(doc(db, 'orders', id), { ...update, ...(update.status ? { statusChangedAt: now, ...statusTimestamps } : {}), updatedAt: now });
}
export async function markAdminOrderViewed(id: string) {
  await updateDoc(doc(db, 'orders', id), { adminViewedAt: serverTimestamp() });
}
export function subscribeShoppers(onData: (items: MarketShopper[]) => void) { return subscribe<MarketShopper>('shoppers', onData); }
export async function upsertShopper(id: string, shopper: Omit<MarketShopper, 'id' | 'updatedAt'>) { await setDoc(doc(db, 'shoppers', id), { ...shopper, updatedAt: serverTimestamp() }, { merge: true }); }
export async function deleteShopper(id: string) { await deleteDoc(doc(db, 'shoppers', id)); }
export async function seedDefaultShoppersIfEmpty() {
  if (!(await getDocs(query(collection(db, 'shoppers'), limit(1)))).empty) return;
  await Promise.all([
    upsertShopper('shopper-apo-01', { name: 'Chinedu Okafor', roleLabel: 'Market Boy', marketLocation: 'Apo Main Market', specialty: 'Fresh Produce & Staples', bikeCode: 'Bike 01', isAvailable: true }),
    upsertShopper('shopper-wuse-01', { name: 'Zainab Musa', roleLabel: 'Market Girl', marketLocation: 'Wuse Market', specialty: 'Proteins & Spices', bikeCode: 'Bike 02', isAvailable: true }),
  ]);
}
export function subscribeLiveCameraSessions(onData: (items: CameraSession[]) => void) { return subscribe<CameraSession>('cameraSessions', onData, where('status', '==', 'live')); }
export function subscribeCameraSessions(onData: (items: CameraSession[]) => void) { return subscribe<CameraSession>('cameraSessions', onData); }
export function subscribeCameraSession(id: string, onData: (item: CameraSession | null) => void) {
  return onSnapshot(doc(db, 'cameraSessions', id), (snapshot) => onData(snapshot.exists() ? row<CameraSession>(snapshot) : null), (error) => console.error('Camera session subscription failed', error));
}
export async function createCameraSession(uid: string, data: Omit<CameraSession, 'id' | 'createdAt' | 'updatedAt' | 'createdByUid'>) { const result = await addDoc(collection(db, 'cameraSessions'), { ...data, createdByUid: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }); return result.id; }
export async function updateCameraSession(id: string, update: Partial<Pick<CameraSession, 'status' | 'featuredProductIds' | 'customSpottedItems' | 'title'>>) { await updateDoc(doc(db, 'cameraSessions', id), { ...update, updatedAt: serverTimestamp() }); }
export function subscribeMarketVideos(onData: (items: MarketVideo[]) => void) { return subscribe<MarketVideo>('marketVideos', onData); }
export function subscribeActiveMarketVideos(onData: (items: MarketVideo[]) => void) { return subscribe<MarketVideo>('marketVideos', onData, where('isActive', '==', true)); }
export async function createMarketVideo(uid: string, data: Omit<MarketVideo, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>) { const result = await addDoc(collection(db, 'marketVideos'), { ...data, createdByUid: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }); return result.id; }
export async function updateMarketVideo(id: string, update: Partial<Pick<MarketVideo, 'marketId' | 'marketName' | 'title' | 'description' | 'youtubeUrl' | 'youtubeId' | 'isActive'>>) { await updateDoc(doc(db, 'marketVideos', id), { ...update, updatedAt: serverTimestamp() }); }
export async function deleteMarketVideo(id: string) { await deleteDoc(doc(db, 'marketVideos', id)); }
export function subscribeAdminVideoCalls(onData: (items: VideoCallDoc[]) => void) { return subscribe<VideoCallDoc>('videoCalls', onData); }
export function subscribeCustomerVideoCalls(uid: string, onData: (items: VideoCallDoc[]) => void) { return subscribe<VideoCallDoc>('videoCalls', onData, where('customerId', '==', uid)); }
export function subscribeAdminConnectors(onData: (items: AdminConnector[]) => void) { return subscribe<AdminConnector>('connectors', onData); }
export async function upsertAdminConnector(id: string, uid: string, connector: Omit<AdminConnector, 'id' | 'updatedByUid' | 'updatedAt'>) { await setDoc(doc(db, 'connectors', id), { ...connector, updatedByUid: uid, updatedAt: serverTimestamp() }, { merge: true }); }
export async function seedDefaultConnectorsIfEmpty(uid: string) { if ((await getDocs(query(collection(db, 'connectors'), limit(1)))).empty) await upsertAdminConnector('firebase-database', uid, { name: 'Firebase Firestore', category: 'Database', enabled: true, endpointOrValue: 'Cloud Firestore', statusLabel: 'Active', notes: 'Realtime application database' }); }
export function subscribeAdminGrants(onData: (items: AdminGrant[]) => void) { return subscribe<AdminGrant>('adminGrants', onData); }
export async function grantAdminRole(uid: string, email: string, grantedBy: string, marketIds: string[], permissions = { canManageProducts: true, canManageOrders: true, canManageCameras: true }) { await setDoc(doc(db, 'adminGrants', uid), { uid, email: email.toLowerCase(), role: 'market_admin', marketIds, ...permissions, grantedAt: serverTimestamp(), grantedBy }); }
export async function revokeAdminRole(uid: string) { await deleteDoc(doc(db, 'adminGrants', uid)); }
export async function createVideoCall(data: Omit<VideoCallDoc, 'id' | 'createdAt' | 'updatedAt'>) { const result = await addDoc(collection(db, 'videoCalls'), { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }); return result.id; }
export async function updateVideoCall(id: string, data: Partial<VideoCallDoc>) { const { id: _id, ...safeData } = data; await updateDoc(doc(db, 'videoCalls', id), { ...safeData, updatedAt: serverTimestamp() }); }
export async function getVideoCall(id: string) { const snapshot = await getDoc(doc(db, 'videoCalls', id)); if (!snapshot.exists()) throw new Error('Video call not found.'); return row<VideoCallDoc>(snapshot); }
export async function addIceCandidate(callId: string, side: 'offer' | 'answer', candidate: RTCIceCandidateInit) { await addDoc(collection(db, 'videoCalls', callId, `${side}Candidates`), { ...candidate, createdAt: serverTimestamp() }); }
export async function getIceCandidates(callId: string, side: 'offer' | 'answer') { const snapshot = await getDocs(collection(db, 'videoCalls', callId, `${side}Candidates`)); return snapshot.docs.map((item) => { const { createdAt: _createdAt, ...candidate } = item.data(); return candidate as RTCIceCandidateInit; }); }
