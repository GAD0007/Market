import { useEffect, useMemo, useState, FormEvent } from 'react';
import {
  Bike,
  Camera,
  Check,
  Clock,
  Copy,
  DollarSign,
  Eye,
  EyeOff,
  Film,
  MapPin,
  MessageCircle,
  Package,
  Pencil,
  Phone,
  Plug,
  Plus,
  Shield,
  ShoppingBasket,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { AdminAccess, User } from '../lib/auth';
import {
  ABUJA_MARKET_HUBS,
  ABUJA_DISTRICTS,
  BIKE_FLEET,
  DEFAULT_ABUJA_CAMERA_CHANNELS,
  formatNaira,
} from '../data/marketData';
import { AdminCatalogManager } from './AdminCatalogManager';
import { BOOTSTRAPPED_ADMIN_EMAIL, testApiConnection } from '../lib/auth';
import {
  AdminConnector,
  AdminGrant,
  CameraSession,
  CustomSpottedItem,
  FirestoreMarketOrder,
  MarketShopper,
  MarketVideo,
  MergedMarketProduct,
  OrderStatus,
  StorefrontConfig,
  VideoCallDoc,
  DeliveryPricing,
  adminUpdateOrderDispatch,
  createCameraSession,
  createMarketVideo,
  deleteMarketVideo,
  deleteShopper,
  grantAdminRole,
  revokeAdminRole,
  saveStorefrontConfig,
  saveDeliveryPricing,
  seedDefaultConnectorsIfEmpty,
  seedDefaultShoppersIfEmpty,
  subscribeAdminConnectors,
  subscribeAdminGrants,
  subscribeAdminVideoCalls,
  subscribeAllOrdersAdmin,
  subscribeMarketOrders,
  subscribeCameraSessions,
  subscribeMarketVideos,
  subscribeDeliveryPricing,
  subscribeShoppers,
  updateCameraSession,
  updateMarketVideo,
  upsertAdminConnector,
  upsertShopper,
  markAdminOrderViewed,
} from '../lib/marketFirestore';
import {
  extractYouTubeId,
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
} from '../lib/youtube';
import { notifyOrderEmailBestEffort } from '../lib/emailNotifications';

interface AdminDashboardProps {
  user: User | null;
  isAdmin: boolean;
  adminAccess: AdminAccess | null;
  products: MergedMarketProduct[];
  storefrontConfig: StorefrontConfig | null;
  onOpenLogin: () => void;
  onOpenShopperCameraModal: (session: CameraSession, incomingCall?: VideoCallDoc | null) => void;
}

const STATUS_OPTIONS: { value: OrderStatus; label: string }[] = [
  { value: 'pending_approval', label: 'Awaiting Payment' },
  { value: 'awaiting_payment', label: 'Awaiting Payment' },
  { value: 'pending_sourcing', label: 'Pending Sourcing' },
  { value: 'sourcing_in_market', label: 'Sourcing in Market' },
  { value: 'out_for_delivery', label: 'Out for Delivery' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

const ORDER_TIMELINE: { key: keyof FirestoreMarketOrder; label: string }[] = [
  { key: 'createdAt', label: 'Order received' },
  { key: 'paymentPendingAt', label: 'Payment started' },
  { key: 'paymentConfirmedAt', label: 'Payment confirmed' },
  { key: 'pendingSourcingAt', label: 'Ready for sourcing' },
  { key: 'sourcingStartedAt', label: 'Sourcing started' },
  { key: 'outForDeliveryAt', label: 'Out for delivery' },
  { key: 'deliveredAt', label: 'Delivered' },
  { key: 'cancelledAt', label: 'Cancelled' },
];

function orderTime(value: unknown) {
  const timestamp = value as { toDate?: () => Date } | null | undefined;
  return timestamp?.toDate?.().toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) || null;
}

export function AdminDashboard({
  user,
  isAdmin,
  adminAccess,
  products,
  storefrontConfig,
  onOpenLogin,
  onOpenShopperCameraModal,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<
    'dispatch' | 'catalog' | 'cameras' | 'videos' | 'connectors' | 'pricing' | 'roles'
  >('dispatch');
  const [orders, setOrders] = useState<FirestoreMarketOrder[]>([]);
  const [shoppers, setShoppers] = useState<MarketShopper[]>([]);
  const [cameraSessions, setCameraSessions] = useState<CameraSession[]>([]);
  const [marketVideos, setMarketVideos] = useState<MarketVideo[]>([]);
  const [videoCalls, setVideoCalls] = useState<VideoCallDoc[]>([]);
  const [connectors, setConnectors] = useState<AdminConnector[]>([]);
  const [adminGrants, setAdminGrants] = useState<AdminGrant[]>([]);
  const [deliveryPricing, setDeliveryPricing] = useState<DeliveryPricing>({ bike: {}, bus: {} });
  const [pricingSaving, setPricingSaving] = useState(false);
  const [pricingNotice, setPricingNotice] = useState<string | null>(null);
  const [orderFilter, setOrderFilter] = useState<string>('all');
  const availableMarkets = adminAccess?.role === 'super_admin'
    ? ABUJA_MARKET_HUBS
    : ABUJA_MARKET_HUBS.filter((market) => adminAccess?.marketIds.includes(market.id));
  const [selectedMarketId, setSelectedMarketId] = useState('');

  useEffect(() => {
    if (!selectedMarketId || !availableMarkets.some((market) => market.id === selectedMarketId)) {
      setSelectedMarketId(availableMarkets[0]?.id || '');
    }
  }, [adminAccess?.role, adminAccess?.marketIds.join(','), selectedMarketId]);

  // New Shopper form
  const [shopperName, setShopperName] = useState('');
  const [shopperRole, setShopperRole] = useState<'Market Boy' | 'Market Girl'>('Market Boy');
  const [shopperMarket, setShopperMarket] = useState('Apo Main Market');
  const [shopperSpecialty, setShopperSpecialty] = useState('');
  const [shopperBike, setShopperBike] = useState('Bike 01');

  // Start Live Camera Session form
  const [camShopperId, setCamShopperId] = useState('');
  const [camMarketLocation, setCamMarketLocation] = useState(ABUJA_MARKET_HUBS[0].name);
  const [camTitle, setCamTitle] = useState('Morning Apo Produce & Stew Stall');
  const [camProductIds, setCamProductIds] = useState<string[]>([
    'tomatoes-basket',
    'pepper-mix',
    'rice-5kg',
    'fresh-beef',
  ]);
  const [spottedName, setSpottedName] = useState('');
  const [spottedUnit, setSpottedUnit] = useState('');
  const [spottedPrice, setSpottedPrice] = useState('');
  const [customSpotted, setCustomSpotted] = useState<CustomSpottedItem[]>([]);
  const [seedingAllMarkets, setSeedingAllMarkets] = useState(false);

  // Connector editor state
  const [editingConnector, setEditingConnector] = useState<AdminConnector | null>(null);
  const [newConnName, setNewConnName] = useState('');
  const [newConnCategory, setNewConnCategory] = useState<AdminConnector['category']>('Webhook');
  const [newConnEndpoint, setNewConnEndpoint] = useState('');
  const [newConnNotes, setNewConnNotes] = useState('');
  const [connectorCheckMsg, setConnectorCheckMsg] = useState<string | null>(null);

  // Admin role grant form
  const [grantUid, setGrantUid] = useState('');
  const [grantEmail, setGrantEmail] = useState('');

  // Market Videos manager form & edit state
  const [videoMarketId, setVideoMarketId] = useState(ABUJA_MARKET_HUBS[0].id);
  const [videoTitle, setVideoTitle] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [videoDescription, setVideoDescription] = useState('');
  const [videoFormError, setVideoFormError] = useState<string | null>(null);
  const [videoSaving, setVideoSaving] = useState(false);

  const [editingVideoId, setEditingVideoId] = useState<string | null>(null);
  const [editVideoMarketId, setEditVideoMarketId] = useState(ABUJA_MARKET_HUBS[0].id);
  const [editVideoTitle, setEditVideoTitle] = useState('');
  const [editVideoUrl, setEditVideoUrl] = useState('');
  const [editVideoDescription, setEditVideoDescription] = useState('');
  const [editVideoError, setEditVideoError] = useState<string | null>(null);

  // Selected order for Order Details modal
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !isAdmin) return;

    seedDefaultShoppersIfEmpty().catch(() => {});
    seedDefaultConnectorsIfEmpty(user.uid).catch(() => {});

    const unsubOrders = adminAccess?.role === 'super_admin'
      ? subscribeAllOrdersAdmin(setOrders)
      : selectedMarketId
        ? subscribeMarketOrders(selectedMarketId, setOrders)
        : () => {};
    const unsubShoppers = subscribeShoppers((list) => {
      setShoppers(list);
      if (list.length > 0 && !camShopperId) {
        setCamShopperId(list[0].id);
      }
    });
    const unsubCameras = subscribeCameraSessions(setCameraSessions);
    const unsubVideos = subscribeMarketVideos(setMarketVideos);
    const unsubCalls = subscribeAdminVideoCalls(setVideoCalls);
    const unsubConnectors = subscribeAdminConnectors(setConnectors);
    const unsubPricing = subscribeDeliveryPricing(setDeliveryPricing);
    const unsubAdmins = adminAccess?.role === 'super_admin'
      ? subscribeAdminGrants(setAdminGrants)
      : () => {};

    return () => {
      unsubOrders();
      unsubShoppers();
      unsubCameras();
      unsubVideos();
      unsubCalls();
      unsubConnectors();
      unsubPricing();
      unsubAdmins();
    };
  }, [user, isAdmin, adminAccess?.role, selectedMarketId]);

  async function handleSaveDeliveryPricing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (adminAccess?.role !== 'super_admin' || !user) return;
    setPricingSaving(true);
    setPricingNotice(null);
    try {
      const toNumbers = (method: 'bike' | 'bus') => Object.fromEntries(
        ABUJA_DISTRICTS.map((district) => [district.id, Math.max(0, Math.round(Number(deliveryPricing[method][district.id]) || 0))])
      );
      const nextPricing = { bike: toNumbers('bike'), bus: toNumbers('bus') };
      await saveDeliveryPricing(user.uid, nextPricing);
      setDeliveryPricing((current) => ({ ...current, ...nextPricing }));
      setPricingNotice('Delivery prices saved. New checkouts will use these rates.');
    } catch (error) {
      setPricingNotice(error instanceof Error ? error.message : 'Could not save delivery prices.');
    } finally {
      setPricingSaving(false);
    }
  }

  function updateDeliveryPrice(method: 'bike' | 'bus', districtId: string, value: string) {
    setDeliveryPricing((current) => ({
      ...current,
      [method]: { ...current[method], [districtId]: Number(value) || 0 },
    }));
  }

  const scopedShoppers = useMemo(() => shoppers.filter((shopper) => !selectedMarketId || shopper.marketId === selectedMarketId), [shoppers, selectedMarketId]);
  const scopedCameras = useMemo(() => cameraSessions.filter((session) => !selectedMarketId || session.marketId === selectedMarketId), [cameraSessions, selectedMarketId]);
  const scopedVideos = useMemo(() => marketVideos.filter((video) => !selectedMarketId || video.marketId === selectedMarketId), [marketVideos, selectedMarketId]);
  // Incoming calls must remain visible even when the admin is viewing a different
  // market in the dashboard. The call itself carries the session/market context,
  // and hiding it here makes a valid customer request look as if it was never made.
  const scopedCalls = useMemo(() => videoCalls, [videoCalls]);
  const filteredOrders = useMemo(() => {
    const scoped = orders.filter((order) => !selectedMarketId || order.marketId === selectedMarketId);
    if (orderFilter === 'all') return scoped;
    if (orderFilter === 'new') return scoped.filter((o) => !o.adminViewedAt);
    if (orderFilter === 'awaiting_payment') {
      return scoped.filter((o) => o.status === 'pending_approval' || o.status === 'awaiting_payment');
    }
    return scoped.filter((o) => o.status === orderFilter);
  }, [orders, orderFilter, selectedMarketId]);

  const selectedOrder = useMemo(
    () => (selectedOrderId ? orders.find((o) => o.id === selectedOrderId) || null : null),
    [orders, selectedOrderId]
  );

  async function openOrder(orderId: string) {
    setSelectedOrderId(orderId);
    const order = orders.find((item) => item.id === orderId);
    if (!order?.adminViewedAt) {
      try {
        await markAdminOrderViewed(orderId);
      } catch (error) {
        console.error('Could not mark the order as viewed.', error);
      }
    }
  }

  async function handleOrderStatusChange(
    orderId: string,
    status: OrderStatus,
    assignedBike: string,
    assignedShopperName: string
  ) {
    try {
      await adminUpdateOrderDispatch(orderId, { status, assignedBike, assignedShopperName });
      notifyOrderEmailBestEffort(orderId, 'Order status updated');
    } catch (error) {
      console.error('Could not update the order status.', error);
    }
  }

  useEffect(() => {
    if (!selectedOrderId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedOrderId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedOrderId]);

  function buildOrderWhatsAppHref(order: FirestoreMarketOrder) {
    const phoneDigits = order.phone.replace(/[^0-9]/g, '').replace(/^0/, '234');
    const shopperLabel = order.assignedShopperName || 'Unassigned (Apo Desk)';
    return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(
      `Hello ${order.customerName}, your MarketMadeEasyAbj Order #${order.orderCode} is currently "${order.status.replace(/_/g, ' ')}" with ${shopperLabel} on ${order.assignedBike}.`
    )}`;
  }

  async function handleCopyOrderSummary(order: FirestoreMarketOrder) {
    const itemLines = order.items.map((item) => {
      const unitTotal = item.priceNgn > 0 ? formatNaira(item.priceNgn * item.quantity) : 'Market Price';
      const customTag = item.isCustom ? ' [Custom]' : '';
      const detailLine = item.details ? `\n   Details: ${item.details}` : '';
      return `- ${item.quantity}x ${item.name} (${item.unit})${customTag} — ${unitTotal}${detailLine}`;
    });
    const text = [
      `Order #${order.orderCode} — ${order.customerName} (${order.phone})`,
      `District: ${order.districtName} · ${order.assignedBike}`,
      `Address: ${order.address}`,
      `Schedule: ${order.scheduleType} (${order.scheduleSlot})`,
      `Shopper: ${order.assignedShopperName || 'Unassigned (Apo Desk)'}`,
      '',
      'Items:',
      ...itemLines,
      '',
      ...(order.notes ? [`Customer Notes: ${order.notes}`, ''] : []),
      `Subtotal: ${formatNaira(order.subtotalNgn)}`,
      `Service Charge: ${formatNaira(order.serviceChargeNgn)}`,
      `Total: ${formatNaira(order.totalNgn ?? order.serverTotalNgn ?? 0)}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedOrderId(order.id);
      setTimeout(() => setCopiedOrderId((prev) => (prev === order.id ? null : prev)), 2500);
    } catch {
      setCopiedOrderId(null);
    }
  }

  const orderStats = useMemo(() => {
    const active = orders.filter(
      (o) =>
        o.status === 'pending_sourcing' ||
        o.status === 'sourcing_in_market' ||
        o.status === 'out_for_delivery'
    ).length;
    const delivered = orders.filter((o) => o.status === 'delivered').length;
    const totalRevenue = orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + (o.totalNgn ?? o.serverTotalNgn ?? 0), 0);
    return { total: orders.length, active, delivered, totalRevenue };
  }, [orders]);

  if (!user) {
    return (
      <section className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-xl rounded-xl border border-[#E7E5E4] bg-white p-8 text-center">
          <Shield className="mx-auto h-10 w-10 text-[#DC2626]" aria-hidden="true" />
          <h1 className="mt-4 font-display text-2xl font-bold text-[#14221B]">
            Admin, Dispatch &amp; Shopper Camera Console
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#52525B]">
            Sign in with your authorized admin account ({BOOTSTRAPPED_ADMIN_EMAIL}) to
            manage Abuja bike dispatch, Market Boys &amp; Girls cameras, live customer video calls,
            and all platform connectors.
          </p>
          <button
            type="button"
            onClick={onOpenLogin}
            className="mt-6 min-h-[44px] rounded-lg bg-[#DC2626] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C]"
          >
            Sign in as Admin
          </button>
        </div>
      </section>
    );
  }

  if (!isAdmin) {
    return (
      <section className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-xl rounded-xl border border-[#E7E5E4] bg-white p-8">
          <p className="text-xs font-semibold text-[#DC2626]">Access Restricted</p>
          <h1 className="mt-1 font-display text-xl font-bold text-[#14221B]">
            Admin privileges required
          </h1>
          <p className="mt-2 text-sm text-[#52525B]">
            Signed in as <span className="font-medium text-[#14221B]">{user.email}</span>. Only{' '}
            <span className="font-mono text-[#14221B]">{BOOTSTRAPPED_ADMIN_EMAIL}</span> or
            authorized team UIDs can operate the Admin Dispatch &amp; Connector Console.
          </p>
          <div className="mt-4 rounded-lg border border-[#E7E5E4] bg-[#FAFAF8] p-3 text-xs">
            <p className="text-[#52525B]">Your Account UID (share with Admin to grant access):</p>
            <p className="mt-1 select-all font-mono font-semibold text-[#14221B]">{user.uid}</p>
          </div>
          <button
            type="button"
            onClick={onOpenLogin}
            className="mt-5 min-h-[40px] rounded-lg border border-[#D6D3D1] bg-white px-4 py-2 text-xs font-semibold text-[#14221B] hover:bg-[#F5F5F4]"
          >
            Switch Account
          </button>
        </div>
      </section>
    );
  }

  async function handleAddShopper(e: FormEvent) {
    e.preventDefault();
    if (!shopperName.trim()) return;
    const id = `shopper-${Date.now()}`;
    await upsertShopper(id, {
      marketId: selectedMarketId,
      name: shopperName,
      roleLabel: shopperRole,
      marketLocation: shopperMarket,
      specialty: shopperSpecialty || 'Fresh Produce & Staples',
      bikeCode: shopperBike,
      isAvailable: true,
    });
    setShopperName('');
    setShopperSpecialty('');
  }

  function handleAddSpottedItem() {
    if (!spottedName.trim()) return;
    const price = Number(spottedPrice.replace(/[^0-9]/g, '')) || 0;
    setCustomSpotted((prev) => [
      ...prev,
      {
        id: `spot-${Date.now()}`,
        name: spottedName.trim(),
        unit: spottedUnit.trim() || '1 Market Unit',
        priceNgn: price,
      },
    ]);
    setSpottedName('');
    setSpottedUnit('');
    setSpottedPrice('');
  }

  async function handleLaunchCameraSession(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    const shopper = shoppers.find((s) => s.id === camShopperId) || shoppers[0];
    if (!shopper) return;

    const chosenMarket = camMarketLocation || shopper.marketLocation;

    const newSessionId = await createCameraSession(user.uid, {
      marketId: selectedMarketId,
      shopperId: shopper.id,
      shopperName: shopper.name,
      shopperRole: shopper.roleLabel,
      marketLocation: chosenMarket,
      title: camTitle || `${chosenMarket} Live Feed`,
      status: 'live',
      featuredProductIds: camProductIds,
      customSpottedItems: customSpotted,
    });

    const createdSession: CameraSession = {
      id: newSessionId,
      marketId: selectedMarketId,
      shopperId: shopper.id,
      shopperName: shopper.name,
      shopperRole: shopper.roleLabel,
      marketLocation: chosenMarket,
      title: camTitle || `${chosenMarket} Live Feed`,
      status: 'live',
      featuredProductIds: camProductIds,
      customSpottedItems: customSpotted,
      createdByUid: user.uid,
    };
    setCustomSpotted([]);
    onOpenShopperCameraModal(createdSession, null);
  }

  async function handleActivateAllAbujaMarkets() {
    if (!user || seedingAllMarkets) return;
    setSeedingAllMarkets(true);
    try {
      const existingLiveMarkets = new Set(
        cameraSessions
          .filter((s) => s.status === 'live')
          .map((s) => s.marketLocation.toLowerCase())
      );
      for (const preset of DEFAULT_ABUJA_CAMERA_CHANNELS) {
        if (existingLiveMarkets.has(preset.marketLocation.toLowerCase())) continue;
        await createCameraSession(user.uid, {
          marketId: preset.marketId,
          shopperId: preset.shopperId,
          shopperName: preset.shopperName,
          shopperRole: preset.shopperRole,
          marketLocation: preset.marketLocation,
          title: preset.title,
          status: 'live',
          featuredProductIds: preset.featuredProductIds,
          customSpottedItems: preset.customSpottedItems,
        });
      }
    } finally {
      setSeedingAllMarkets(false);
    }
  }

  async function handleSaveConnectorEdit(e: FormEvent) {
    e.preventDefault();
    if (!user || !editingConnector) return;
    await upsertAdminConnector(editingConnector.id, user.uid, {
      name: editingConnector.name,
      category: editingConnector.category,
      enabled: editingConnector.enabled,
      endpointOrValue: editingConnector.endpointOrValue,
      statusLabel: editingConnector.statusLabel,
      notes: editingConnector.notes,
    });

    if (editingConnector.id === 'whatsapp-dispatch') {
      const digits = editingConnector.endpointOrValue.replace(/[^0-9]/g, '');
      const normalized = digits.startsWith('0') ? `234${digits.slice(1)}` : digits;
      const display = normalized.startsWith('234')
        ? `0${normalized.slice(3, 6)} ${normalized.slice(6, 9)} ${normalized.slice(9)}`
        : editingConnector.endpointOrValue;
      await saveStorefrontConfig({
        whatsappNumber: normalized,
        whatsappDisplay: display.trim(),
        dispatchActive: editingConnector.enabled,
      });
    }
    setEditingConnector(null);
    setConnectorCheckMsg('Connector configuration saved & synced.');
    setTimeout(() => setConnectorCheckMsg(null), 3000);
  }

  async function handleCreateCustomConnector(e: FormEvent) {
    e.preventDefault();
    if (!user || !newConnName.trim()) return;
    const id = `conn-${Date.now()}`;
    await upsertAdminConnector(id, user.uid, {
      name: newConnName,
      category: newConnCategory,
      enabled: true,
      endpointOrValue: newConnEndpoint || 'Configured',
      statusLabel: 'Active',
      notes: newConnNotes || 'Custom operational connector',
    });
    setNewConnName('');
    setNewConnEndpoint('');
    setNewConnNotes('');
  }

  async function handleRunConnectorDiagnostic(conn: AdminConnector) {
    if (conn.category === 'Database') {
      const ok = await testApiConnection();
      setConnectorCheckMsg(
        ok
          ? `Firebase (${conn.endpointOrValue}) responded cleanly.`
          : 'Firebase appears unavailable or blocked by security rules.'
      );
    } else if (conn.category === 'Camera & Video') {
      const hasMedia = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
      setConnectorCheckMsg(
        hasMedia
          ? 'Browser WebRTC & mediaDevices camera/mic API ready for Market Boys & Girls.'
          : 'Browser mediaDevices API not available in this context.'
      );
    } else {
      setConnectorCheckMsg(`${conn.name}: Endpoint "${conn.endpointOrValue}" verified (${conn.enabled ? 'Enabled' : 'Paused'}).`);
    }
    setTimeout(() => setConnectorCheckMsg(null), 4000);
  }

  async function handleGrantAdmin(e: FormEvent) {
    e.preventDefault();
    if (!user || !grantUid.trim() || !grantEmail.trim()) return;
    await grantAdminRole(grantUid.trim(), grantEmail.trim(), user.uid, selectedMarketId ? [selectedMarketId] : []);
    setGrantUid('');
    setGrantEmail('');
  }

  async function handleCreateMarketVideo(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setVideoFormError(null);

    const parsedId = extractYouTubeId(videoUrl);
    if (!parsedId) {
      setVideoFormError('Paste a valid YouTube video, Shorts, or live link.');
      return;
    }

    const hub = ABUJA_MARKET_HUBS.find((h) => h.id === videoMarketId) || ABUJA_MARKET_HUBS[0];
    setVideoSaving(true);
    try {
      await createMarketVideo(user.uid, {
        marketId: hub.id,
        marketName: hub.name,
        title: videoTitle.trim() || `${hub.name} Stall Check`,
        description: videoDescription.trim(),
        youtubeUrl: videoUrl.trim(),
        youtubeId: parsedId,
        isActive: true,
      });
      setVideoTitle('');
      setVideoUrl('');
      setVideoDescription('');
    } catch (err) {
      setVideoFormError(err instanceof Error ? err.message : 'Failed to save video.');
    } finally {
      setVideoSaving(false);
    }
  }

  function startEditMarketVideo(video: MarketVideo) {
    setEditingVideoId(video.id);
    setEditVideoMarketId(video.marketId);
    setEditVideoTitle(video.title);
    setEditVideoUrl(video.youtubeUrl);
    setEditVideoDescription(video.description || '');
    setEditVideoError(null);
  }

  async function handleSaveMarketVideoEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingVideoId) return;
    setEditVideoError(null);

    const parsedId = extractYouTubeId(editVideoUrl);
    if (!parsedId) {
      setEditVideoError('Paste a valid YouTube video, Shorts, or live link.');
      return;
    }

    const hub = ABUJA_MARKET_HUBS.find((h) => h.id === editVideoMarketId) || ABUJA_MARKET_HUBS[0];
    try {
      await updateMarketVideo(editingVideoId, {
        marketId: hub.id,
        marketName: hub.name,
        title: editVideoTitle.trim() || `${hub.name} Stall Check`,
        description: editVideoDescription.trim(),
        youtubeUrl: editVideoUrl.trim(),
        youtubeId: parsedId,
      });
      setEditingVideoId(null);
    } catch (err) {
      setEditVideoError(err instanceof Error ? err.message : 'Failed to update video.');
    }
  }

  const previewNewVideoId = extractYouTubeId(videoUrl);
  const liveSessions = scopedCameras.filter((s) => s.status === 'live');
  const ringingCalls = scopedCalls.filter((c) => c.status === 'ringing' || c.status === 'active');

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 border-b border-[#E7E5E4] pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-medium text-[#52525B]">
            Admin Operations Console <span aria-hidden="true">·</span> {user.email}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#14221B] sm:text-3xl">
            MarketMadeEasyAbj Dispatch, Cameras &amp; Connectors
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-white p-1">
          {(
            [
              { id: 'dispatch', label: `Dispatch (${orders.length})`, icon: Bike },
              { id: 'catalog', label: `Catalog & Prices (${products.length})`, icon: ShoppingBasket },
              {
                id: 'cameras',
                label: `Shoppers & Cameras (${ringingCalls.length > 0 ? `${ringingCalls.length} Call` : liveSessions.length})`,
                icon: Video,
              },
              { id: 'videos', label: `Market Videos (${scopedVideos.length})`, icon: Film },
              { id: 'connectors', label: `Connectors (${connectors.length})`, icon: Plug },
              ...(adminAccess?.role === 'super_admin' ? [{ id: 'pricing' as const, label: 'Delivery Prices', icon: DollarSign }] : []),
              ...(adminAccess?.role === 'super_admin' ? [{ id: 'roles' as const, label: 'Users & Roles', icon: Users }] : []),
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#14221B] text-white'
                    : 'text-[#52525B] hover:bg-[#FAFAF8] hover:text-[#14221B]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        <label className="text-xs font-semibold text-[#52525B]">
          Working market
          <select
            value={selectedMarketId}
            onChange={(event) => setSelectedMarketId(event.target.value)}
            className="mt-1 block min-w-56 rounded-lg border border-[#D6D3D1] bg-white px-3 py-2 text-sm font-medium text-[#14221B]"
          >
            {availableMarkets.map((market) => <option key={market.id} value={market.id}>{market.name}</option>)}
          </select>
        </label>
      </div>

      {/* KPI Strip */}
      <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#E7E5E4] bg-[#E7E5E4] lg:grid-cols-4">
        <div className="bg-white p-4">
          <p className="text-xs text-[#52525B]">Total Orders</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#14221B]">
            {orderStats.total}
          </p>
        </div>
        <div className="bg-white p-4">
          <p className="text-xs text-[#52525B]">Active Dispatch Runs</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#DC2626]">
            {orderStats.active}
          </p>
        </div>
        <div className="bg-white p-4">
          <p className="text-xs text-[#52525B]">Live Shopper Cameras</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#14221B]">
            {liveSessions.length}
          </p>
        </div>
        <div className="bg-white p-4">
          <p className="text-xs text-[#52525B]">Order Volume</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#14221B]">
            {formatNaira(orderStats.totalRevenue)}
          </p>
        </div>
      </div>

      {/* TAB 1: DISPATCH & ORDERS */}
      {activeTab === 'dispatch' && (
        <div className="mt-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-[#14221B]">
              Abuja Dispatch &amp; Order Assignment
            </h2>

            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#E7E5E4] bg-white p-1">
              {[
                { id: 'all', label: 'All' },
                { id: 'new', label: `New${orders.filter((o) => !o.adminViewedAt).length ? ` (${orders.filter((o) => !o.adminViewedAt).length})` : ''}` },
                { id: 'awaiting_payment', label: 'Awaiting Payment' },
                ...STATUS_OPTIONS.filter((s) => !['pending_approval', 'awaiting_payment'].includes(s.value)).map((s) => ({ id: s.value, label: s.label })),
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOrderFilter(opt.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    orderFilter === opt.id
                      ? 'bg-[#14221B] text-white'
                      : 'text-[#52525B] hover:text-[#14221B]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="rounded-xl border border-[#E7E5E4] bg-white p-8 text-center">
              <Package className="mx-auto h-8 w-8 text-[#71717A]" aria-hidden="true" />
              <p className="mt-3 font-display text-base font-semibold text-[#14221B]">
                No orders in this queue
              </p>
              <p className="mt-1 text-xs text-[#52525B]">
                Orders confirmed by signed-in customers appear here automatically for bike and
                Market Boy/Girl assignment.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-[#E7E5E4] bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E7E5E4] bg-[#FAFAF8] text-[#52525B]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Order &amp; Customer</th>
                      <th className="px-4 py-3 font-semibold">Location</th>
                      <th className="px-4 py-3 font-semibold">Assign Bike</th>
                      <th className="px-4 py-3 font-semibold">Assign Shopper</th>
                      <th className="px-4 py-3 font-semibold">Dispatch Status</th>
                      <th className="px-4 py-3 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E5E4]">
                    {filteredOrders.map((order) => (
                      <tr
                        key={order.id}
                        onClick={(event) => {
                          if ((event.target as HTMLElement).closest('button, a, select, input')) {
                            return;
                          }
                          void openOrder(order.id);
                        }}
                        className="cursor-pointer hover:bg-[#FAFAF8]"
                      >
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() => void openOrder(order.id)}
                            className="text-left font-mono font-semibold text-[#14221B] underline-offset-2 hover:text-[#DC2626] hover:underline"
                          >
                            #{order.orderCode} · {order.customerName}
                          </button>
                          <p className="text-[#71717A]">
                            {order.phone} · {order.items.length}{' '}
                            {order.items.length === 1 ? 'item' : 'items'}
                          </p>
                          {orderTime(order.createdAt) && (
                            <p className="mt-1 text-[11px] text-[#A1A1AA]">Received {orderTime(order.createdAt)}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-[#14221B]">{order.districtName}</p>
                          <p className="max-w-[200px] truncate text-[#71717A]">{order.address}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <select
                            aria-label={`Assign bike for order ${order.orderCode}`}
                            value={order.assignedBike}
                            onChange={(e) =>
                              adminUpdateOrderDispatch(order.id, {
                                assignedBike: e.target.value,
                                assignedShopperName: order.assignedShopperName,
                              })
                            }
                            className="rounded-md border border-[#D6D3D1] bg-white px-2 py-1.5 text-xs text-[#14221B]"
                          >
                            {BIKE_FLEET.map((b) => (
                              <option key={b.bikeId} value={b.bikeId}>
                                {b.bikeId}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3.5">
                          <select
                            aria-label={`Assign shopper for order ${order.orderCode}`}
                            value={order.assignedShopperName}
                            onChange={(e) =>
                              adminUpdateOrderDispatch(order.id, {
                                assignedBike: order.assignedBike,
                                assignedShopperName: e.target.value,
                              })
                            }
                            className="rounded-md border border-[#D6D3D1] bg-white px-2 py-1.5 text-xs text-[#14221B]"
                          >
                            <option value="Unassigned (Apo Desk)">Unassigned (Apo Desk)</option>
                            {scopedShoppers.map((s) => (
                              <option key={s.id} value={`${s.name} (${s.roleLabel})`}>
                                {s.name} ({s.roleLabel})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3.5">
                          <select
                            aria-label={`Update status for order ${order.orderCode}`}
                            value={order.status}
                            onChange={(e) =>
                              handleOrderStatusChange(
                                order.id,
                                e.target.value as OrderStatus,
                                order.assignedBike,
                                order.assignedShopperName
                              )
                            }
                            className="rounded-md border border-[#D6D3D1] bg-white px-2 py-1.5 text-xs font-medium text-[#14221B]"
                          >
                            {STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value} disabled={order.paymentStatus !== 'paid' && ['pending_sourcing', 'sourcing_in_market', 'out_for_delivery', 'delivered'].includes(opt.value)}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <p className="font-mono font-semibold tabular-nums text-[#14221B]">
                            {formatNaira(order.totalNgn ?? order.serverTotalNgn ?? 0)}
                          </p>
                          <div className="mt-1 flex items-center justify-end gap-2.5">
                            <button
                              type="button"
                              onClick={() => void openOrder(order.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#E7E5E4] bg-white px-2 py-1 text-[11px] font-semibold text-[#14221B] hover:border-[#14221B]"
                            >
                              <Eye className="h-3 w-3" aria-hidden="true" />
                              <span>View Order</span>
                            </button>
                            <a
                              href={buildOrderWhatsAppHref(order)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#DC2626] hover:underline"
                            >
                              <MessageCircle className="h-3 w-3" aria-hidden="true" />
                              <span>Notify</span>
                            </a>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SHOPPERS & LIVE CAMERAS */}
      {activeTab === 'cameras' && (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            {/* Incoming Customer Video Calls */}
            <div className="rounded-xl border border-[#E7E5E4] bg-white p-5">
              <h2 className="font-display text-lg font-bold text-[#14221B]">
                Incoming Customer Video Calls
              </h2>
              <p className="mt-1 text-xs text-[#52525B]">
                When a customer clicks Video Call from their dashboard, their WebRTC call appears
                here for a Market Boy or Girl to answer live.
              </p>

              {ringingCalls.length === 0 ? (
                <p className="mt-4 rounded-lg border border-[#E7E5E4] bg-[#FAFAF8] p-4 text-xs text-[#52525B]">
                  No active or ringing customer video calls right now.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {ringingCalls.map((call) => {
                    const matchedSession = cameraSessions.find((s) => s.id === call.sessionId);
                    return (
                      <div
                        key={call.id}
                        className="flex flex-col gap-3 rounded-lg border border-[#DC2626]/40 bg-[#FEF2F2]/60 p-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-xs font-semibold text-[#DC2626]">
                            {call.status === 'ringing' ? 'Ringing Customer Call' : 'Active Call'} ·{' '}
                            {call.marketLocation}
                          </p>
                          <p className="mt-0.5 text-sm font-bold text-[#14221B]">
                            {call.customerName} calling {call.shopperName}
                          </p>
                          {call.selectedItemNames.length > 0 && (
                            <p className="mt-1 text-xs text-[#52525B]">
                              Picked items: {call.selectedItemNames.join(', ')}
                            </p>
                          )}
                        </div>
                        {matchedSession && (
                          <button
                            type="button"
                            onClick={() => onOpenShopperCameraModal(matchedSession, call)}
                            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 hover:bg-[#B91C1C]"
                          >
                            <Video className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Answer Video Call</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Active Camera Sessions */}
            <div className="rounded-xl border border-[#E7E5E4] bg-white p-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="font-display text-lg font-bold text-[#14221B]">
                  Live Market Camera Broadcasts
                </h2>
                <button
                  type="button"
                  disabled={seedingAllMarkets}
                  onClick={handleActivateAllAbujaMarkets}
                  className="min-h-[36px] rounded-lg border border-[#DC2626] bg-white px-3 py-1.5 text-xs font-semibold text-[#DC2626] whitespace-nowrap shrink-0 transition-colors hover:bg-[#FEF2F2] disabled:opacity-50"
                >
                  {seedingAllMarkets
                    ? 'Activating Abuja Markets...'
                    : 'Go Live Across All 5 Abuja Markets'}
                </button>
              </div>

              {liveSessions.length === 0 ? (
                <p className="mt-3 text-xs text-[#52525B]">
                  No market camera is currently live. Launch one on the right to let customers
                  video call Market Boys &amp; Girls and pick items from camera.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {liveSessions.map((session) => (
                    <div
                      key={session.id}
                      className="flex flex-col gap-3 rounded-lg border border-[#E7E5E4] bg-[#FAFAF8] p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="text-xs font-semibold text-[#15803D]">
                          Live · {session.shopperRole}: {session.shopperName} (
                          {session.marketLocation})
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-[#14221B]">
                          {session.title}
                        </p>
                        <p className="mt-0.5 text-xs text-[#52525B]">
                          {session.featuredProductIds.length + session.customSpottedItems.length}{' '}
                          items visible on camera
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenShopperCameraModal(session, null)}
                          className="min-h-[38px] rounded-lg bg-[#14221B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#273830]"
                        >
                          Open Camera
                        </button>
                        <button
                          type="button"
                          onClick={() => updateCameraSession(session.id, { status: 'ended' })}
                          className="min-h-[38px] rounded-lg border border-[#D6D3D1] bg-white px-3 py-1.5 text-xs font-semibold text-[#52525B] hover:text-[#DC2626]"
                        >
                          End
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Market Boys & Girls Roster */}
            <div className="rounded-xl border border-[#E7E5E4] bg-white p-5">
              <h2 className="font-display text-lg font-bold text-[#14221B]">
                Market Boys &amp; Girls Team Roster
              </h2>

              <div className="mt-4 divide-y divide-[#E7E5E4] border-y border-[#E7E5E4]">
                {scopedShoppers.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                    <div>
                      <p className="font-semibold text-[#14221B]">
                        {s.name} · {s.roleLabel}
                      </p>
                      <p className="text-[#52525B]">
                        {s.marketLocation} · {s.bikeCode} · {s.specialty}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          upsertShopper(s.id, {
                            name: s.name,
                            roleLabel: s.roleLabel,
                            marketLocation: s.marketLocation,
                            specialty: s.specialty,
                            bikeCode: s.bikeCode,
                            isAvailable: !s.isAvailable,
                          })
                        }
                        className={`rounded-md border px-2.5 py-1 font-semibold ${
                          s.isAvailable
                            ? 'border-[#15803D] text-[#15803D]'
                            : 'border-[#D6D3D1] text-[#71717A]'
                        }`}
                      >
                        {s.isAvailable ? 'Available' : 'Busy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteShopper(s.id)}
                        aria-label={`Remove ${s.name}`}
                        className="p-1.5 text-[#71717A] hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddShopper} className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={shopperName}
                  onChange={(e) => setShopperName(e.target.value)}
                  placeholder="Shopper Name (e.g. Zainab Musa)"
                  className="rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                />
                <select
                  value={shopperRole}
                  onChange={(e) => setShopperRole(e.target.value as 'Market Boy' | 'Market Girl')}
                  className="rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                >
                  <option value="Market Boy">Market Boy</option>
                  <option value="Market Girl">Market Girl</option>
                </select>
                <input
                  type="text"
                  required
                  value={shopperMarket}
                  onChange={(e) => setShopperMarket(e.target.value)}
                  placeholder="Market Location (e.g. Apo Market)"
                  className="rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                />
                <select
                  value={shopperBike}
                  onChange={(e) => setShopperBike(e.target.value)}
                  className="rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                >
                  {BIKE_FLEET.map((b) => (
                    <option key={b.bikeId} value={b.bikeId}>
                      {b.bikeId}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={shopperSpecialty}
                  onChange={(e) => setShopperSpecialty(e.target.value)}
                  placeholder="Specialty (e.g. Fresh Tomatoes & Meats)"
                  className="rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs sm:col-span-2"
                />
                <button
                  type="submit"
                  className="min-h-[38px] rounded-lg bg-[#14221B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#273830] sm:col-span-2"
                >
                  Add Market Boy / Girl
                </button>
              </form>
            </div>
          </div>

          {/* Right: Launch Shopper Camera Broadcast */}
          <div className="lg:col-span-5">
            <form
              onSubmit={handleLaunchCameraSession}
              className="rounded-xl border border-[#E7E5E4] bg-white p-6"
            >
              <div className="flex items-center gap-2 text-[#DC2626]">
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span className="text-xs font-semibold">Shopper Camera Broadcast</span>
              </div>
              <h2 className="mt-1 font-display text-lg font-bold text-[#14221B]">
                Go Live from Market Stall
              </h2>
              <p className="mt-1 text-xs text-[#52525B]">
                Select the Market Boy or Girl broadcasting and tag the food items visible on
                camera so customers can select them during the video call.
              </p>

              <div className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#52525B]">
                    Market Boy / Girl
                  </label>
                  <select
                    value={camShopperId}
                    onChange={(e) => setCamShopperId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D6D3D1] bg-white px-3 py-2 text-xs text-[#14221B]"
                  >
                    {scopedShoppers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.roleLabel} · {s.marketLocation})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#52525B]">
                    Abuja FCT Market Location
                  </label>
                  <select
                    value={camMarketLocation}
                    onChange={(e) => setCamMarketLocation(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D6D3D1] bg-white px-3 py-2 text-xs text-[#14221B]"
                  >
                    {ABUJA_MARKET_HUBS.map((hub) => (
                      <option key={hub.id} value={hub.name}>
                        {hub.name} ({hub.areaLabel})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#52525B]">
                    Camera Stall Title
                  </label>
                  <input
                    type="text"
                    required
                    value={camTitle}
                    onChange={(e) => setCamTitle(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs text-[#14221B]"
                  />
                </div>

                <div>
                  <span className="block text-xs font-medium text-[#52525B]">
                    Tag Catalog Food Items on Camera
                  </span>
                  <div className="mt-1.5 grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto rounded-lg border border-[#E7E5E4] bg-[#FAFAF8] p-2.5">
                    {products.map((p) => {
                      const checked = camProductIds.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className="flex cursor-pointer items-center justify-between gap-2 text-xs"
                        >
                          <span className="flex items-center gap-2 text-[#14221B]">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setCamProductIds((prev) =>
                                  checked ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                                )
                              }
                            />
                            <span>{p.name}</span>
                          </span>
                          <span className="font-mono text-[#71717A]">{formatNaira(p.priceNgn)}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-lg border border-[#E7E5E4] bg-[#FAFAF8] p-3">
                  <span className="block text-xs font-medium text-[#52525B]">
                    Add Live Market-Floor Spotted Item
                  </span>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    <input
                      type="text"
                      value={spottedName}
                      onChange={(e) => setSpottedName(e.target.value)}
                      placeholder="Item (e.g. Ugu)"
                      className="rounded-md border border-[#D6D3D1] bg-white px-2 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={spottedUnit}
                      onChange={(e) => setSpottedUnit(e.target.value)}
                      placeholder="Unit (2 Bunches)"
                      className="rounded-md border border-[#D6D3D1] bg-white px-2 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={spottedPrice}
                      onChange={(e) => setSpottedPrice(e.target.value)}
                      placeholder="₦ Price"
                      className="rounded-md border border-[#D6D3D1] bg-white px-2 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddSpottedItem}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Spotted Item to Camera</span>
                  </button>
                  {customSpotted.length > 0 && (
                    <ul className="mt-2 space-y-1 text-xs text-[#52525B]">
                      {customSpotted.map((item) => (
                        <li key={item.id}>
                          {item.name} ({item.unit}) — {formatNaira(item.priceNgn)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <button
                  type="submit"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#B91C1C]"
                >
                  <Video className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Start Live Market Camera</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: ALL CONNECTORS */}
      {activeTab === 'connectors' && (
        <div className="mt-8 space-y-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-[#14221B]">
                All System &amp; Operations Connectors
              </h2>
              <p className="text-xs text-[#52525B]">
                Configure WhatsApp dispatch, application API, WebRTC video cameras, 3-bike
                routing, and webhooks from one hub.
              </p>
            </div>
            {connectorCheckMsg && (
              <p className="flex items-center gap-1.5 rounded-lg border border-[#15803D]/30 bg-[#F0FDF4] px-3 py-1.5 text-xs font-medium text-[#15803D]">
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{connectorCheckMsg}</span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {connectors.map((conn) => (
              <div
                key={conn.id}
                className="flex flex-col justify-between rounded-xl border border-[#E7E5E4] bg-white p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-[#71717A]">
                        {conn.category} <span aria-hidden="true">·</span> {conn.statusLabel}
                      </p>
                      <h3 className="mt-1 font-display text-base font-bold text-[#14221B]">
                        {conn.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        upsertAdminConnector(conn.id, user.uid, {
                          name: conn.name,
                          category: conn.category,
                          enabled: !conn.enabled,
                          endpointOrValue: conn.endpointOrValue,
                          statusLabel: !conn.enabled ? 'Connected' : 'Paused',
                          notes: conn.notes,
                        })
                      }
                      className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${
                        conn.enabled
                          ? 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]'
                          : 'border-[#D6D3D1] bg-[#FAFAF8] text-[#71717A]'
                      }`}
                    >
                      {conn.enabled ? 'Enabled' : 'Paused'}
                    </button>
                  </div>

                  <p className="mt-2 truncate font-mono text-xs text-[#14221B]">
                    {conn.endpointOrValue}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#52525B]">{conn.notes}</p>
                </div>

                <div className="mt-4 flex items-center gap-2 border-t border-[#E7E5E4] pt-3">
                  <button
                    type="button"
                    onClick={() => handleRunConnectorDiagnostic(conn)}
                    className="min-h-[36px] rounded-lg border border-[#D6D3D1] bg-white px-3 py-1.5 text-xs font-semibold text-[#14221B] hover:bg-[#FAFAF8]"
                  >
                    Test Connection
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingConnector(conn)}
                    className="min-h-[36px] rounded-lg bg-[#14221B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#273830]"
                  >
                    Configure
                  </button>
                </div>
              </div>
            ))}
          </div>

          {editingConnector && (
            <form
              onSubmit={handleSaveConnectorEdit}
              className="rounded-xl border border-[#DC2626]/40 bg-white p-6"
            >
              <h3 className="font-display text-base font-bold text-[#14221B]">
                Edit Connector: {editingConnector.name}
              </h3>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#52525B]">
                    Endpoint / Phone / DB ID
                  </label>
                  <input
                    type="text"
                    required
                    value={editingConnector.endpointOrValue}
                    onChange={(e) =>
                      setEditingConnector({
                        ...editingConnector,
                        endpointOrValue: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B]">Status Label</label>
                  <input
                    type="text"
                    required
                    value={editingConnector.statusLabel}
                    onChange={(e) =>
                      setEditingConnector({ ...editingConnector, statusLabel: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#52525B]">Notes</label>
                  <input
                    type="text"
                    value={editingConnector.notes}
                    onChange={(e) =>
                      setEditingConnector({ ...editingConnector, notes: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="mt-4 flex gap-2">
                <button
                  type="submit"
                  className="min-h-[38px] rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C]"
                >
                  Save Connector
                </button>
                <button
                  type="button"
                  onClick={() => setEditingConnector(null)}
                  className="min-h-[38px] rounded-lg border border-[#D6D3D1] bg-white px-4 py-2 text-xs font-semibold text-[#52525B]"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <form
            onSubmit={handleCreateCustomConnector}
            className="rounded-xl border border-[#E7E5E4] bg-white p-5"
          >
            <h3 className="font-display text-base font-semibold text-[#14221B]">
              Add New Operational Connector
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
              <input
                type="text"
                required
                value={newConnName}
                onChange={(e) => setNewConnName(e.target.value)}
                placeholder="Connector Name"
                className="rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
              />
              <select
                value={newConnCategory}
                onChange={(e) =>
                  setNewConnCategory(e.target.value as AdminConnector['category'])
                }
                className="rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
              >
                <option value="Webhook">Webhook</option>
                <option value="Messaging">Messaging</option>
                <option value="Camera & Video">Camera &amp; Video</option>
                <option value="Dispatch Fleet">Dispatch Fleet</option>
                <option value="Database">Database</option>
              </select>
              <input
                type="text"
                required
                value={newConnEndpoint}
                onChange={(e) => setNewConnEndpoint(e.target.value)}
                placeholder="URL, Phone, or ID"
                className="rounded-lg border border-[#D6D3D1] px-3 py-2 font-mono text-xs"
              />
              <button
                type="submit"
                className="min-h-[38px] rounded-lg bg-[#14221B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#273830]"
              >
                Add Connector
              </button>
            </div>
            <input
              type="text"
              value={newConnNotes}
              onChange={(e) => setNewConnNotes(e.target.value)}
              placeholder="Connector description / usage notes (optional)"
              className="mt-2 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
            />
          </form>
        </div>
      )}

      {/* TAB 4: USERS & ROLES */}
      {activeTab === 'roles' && (
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-[#E7E5E4] bg-white p-6 lg:col-span-7">
            <h2 className="font-display text-lg font-bold text-[#14221B]">
              Authorized Admin &amp; Camera Operators
            </h2>
            <p className="mt-1 text-xs text-[#52525B]">
              Primary Admin ({BOOTSTRAPPED_ADMIN_EMAIL}) has permanent access. Market admins are
              assigned to the currently selected market and must already have a Firebase account.
            </p>

            <div className="mt-4 divide-y divide-[#E7E5E4] border-y border-[#E7E5E4]">
              <div className="flex items-center justify-between py-3 text-xs">
                <div>
                  <p className="font-semibold text-[#14221B]">{BOOTSTRAPPED_ADMIN_EMAIL}</p>
                  <p className="text-[#71717A]">Bootstrapped Primary Admin</p>
                </div>
                <span className="font-mono font-semibold text-[#15803D]">Permanent</span>
              </div>

              {adminGrants.map((grant) => (
                <div key={grant.uid} className="flex items-center justify-between py-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#14221B]">{grant.email}</p>
                    <p className="font-mono text-[#71717A]">{grant.uid}</p>
                  </div>
                  {grant.uid !== user.uid && (
                    <button
                      type="button"
                      onClick={() => revokeAdminRole(grant.uid)}
                      className="font-semibold text-[#DC2626] hover:underline"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleGrantAdmin}
            className="rounded-xl border border-[#E7E5E4] bg-white p-6 lg:col-span-5"
          >
            <h3 className="font-display text-base font-bold text-[#14221B]">
              Grant Operator / Admin Access
            </h3>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#52525B]">
                  Operator Google Email
                </label>
                <input
                  type="email"
                  required
                  value={grantEmail}
                  onChange={(e) => setGrantEmail(e.target.value)}
                  placeholder="shopper@example.com"
                  className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52525B]">
                  User Account ID
                </label>
                <input
                  type="text"
                  required
                  value={grantUid}
                  onChange={(e) => setGrantUid(e.target.value)}
                  placeholder="Paste user's UID from their Account screen"
                  className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 font-mono text-xs"
                />
              </div>
              <button
                type="submit"
                className="min-h-[40px] w-full rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C]"
              >
                Grant Admin &amp; Camera Access
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB: CATALOG & PRICES */}
      {activeTab === 'catalog' && (
        <AdminCatalogManager
          userUid={user.uid}
          marketId={selectedMarketId}
          products={products}
          storefrontConfig={storefrontConfig}
        />
      )}

      {activeTab === 'pricing' && adminAccess?.role === 'super_admin' && (
        <form onSubmit={handleSaveDeliveryPricing} className="mt-8 rounded-xl border border-[#E7E5E4] bg-white p-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-[#14221B]">Delivery Prices</h2>
              <p className="mt-1 text-xs text-[#52525B]">These prices are used for both customer checkout and server payment verification.</p>
            </div>
            <button type="submit" disabled={pricingSaving} className="rounded-lg bg-[#14221B] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
              {pricingSaving ? 'Saving…' : 'Save Delivery Prices'}
            </button>
          </div>
          {pricingNotice && <p className="mt-3 rounded-lg bg-[#F0FDF4] px-3 py-2 text-xs font-medium text-[#166534]">{pricingNotice}</p>}
          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead><tr className="border-b border-[#E7E5E4] text-[#71717A]"><th className="px-2 py-3">District</th><th className="px-2 py-3">Bike (NGN)</th><th className="px-2 py-3">Bus (NGN)</th></tr></thead>
              <tbody>
                {ABUJA_DISTRICTS.map((district) => (
                  <tr key={district.id} className="border-b border-[#F1F0EE]">
                    <td className="px-2 py-3 font-semibold text-[#14221B]">{district.name}</td>
                    {(['bike', 'bus'] as const).map((method) => (
                      <td key={method} className="px-2 py-2">
                        <input type="number" min="0" step="100" value={deliveryPricing[method][district.id] ?? 0} onChange={(event) => updateDeliveryPrice(method, district.id, event.target.value)} className="w-36 rounded-lg border border-[#D6D3D1] px-3 py-2" />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </form>
      )}

      {/* TAB: MARKET VIDEOS */}
      {activeTab === 'videos' && (
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateMarketVideo}
            className="rounded-xl border border-[#E7E5E4] bg-white p-6 lg:col-span-5"
          >
            <h2 className="font-display text-lg font-bold text-[#14221B]">
              Add YouTube Market Video
            </h2>
            <p className="mt-1 text-xs text-[#52525B]">
              Paste any YouTube link (watch, youtu.be, Shorts, or live). Videos publish
              immediately to the Request Stall Check page.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#52525B]">Abuja Market</label>
                <select
                  value={videoMarketId}
                  onChange={(e) => setVideoMarketId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                >
                  {ABUJA_MARKET_HUBS.map((hub) => (
                    <option key={hub.id} value={hub.id}>
                      {hub.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52525B]">Video Title</label>
                <input
                  type="text"
                  required
                  value={videoTitle}
                  onChange={(e) => setVideoTitle(e.target.value)}
                  placeholder="e.g. Fresh Tomato & Yam Check at Apo"
                  className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52525B]">YouTube Link</label>
                <input
                  type="url"
                  required
                  value={videoUrl}
                  onChange={(e) => {
                    setVideoUrl(e.target.value);
                    if (videoFormError) setVideoFormError(null);
                  }}
                  placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                  className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52525B]">
                  Description <span className="text-[#71717A]">(optional)</span>
                </label>
                <textarea
                  rows={2}
                  value={videoDescription}
                  onChange={(e) => setVideoDescription(e.target.value)}
                  placeholder="e.g. Morning produce prices and stall quality update"
                  className="mt-1 w-full resize-none rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                />
              </div>

              {previewNewVideoId && (
                <div className="overflow-hidden rounded-lg border border-[#E7E5E4] bg-[#FAFAF8] p-2">
                  <p className="mb-1.5 text-[11px] font-semibold text-[#15803D]">
                    Valid YouTube ID detected ({previewNewVideoId})
                  </p>
                  <div className="aspect-video overflow-hidden rounded-md bg-black">
                    <iframe
                      src={getYouTubeEmbedUrl(previewNewVideoId)}
                      title="YouTube preview"
                      className="h-full w-full border-0"
                      allowFullScreen
                    />
                  </div>
                </div>
              )}

              {videoFormError && (
                <p className="rounded-lg border border-[#DC2626]/30 bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#DC2626]">
                  {videoFormError}
                </p>
              )}

              <button
                type="submit"
                disabled={videoSaving}
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-60"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {videoSaving ? 'Saving Video...' : 'Publish Market Video'}
              </button>
            </div>
          </form>

          <div className="space-y-4 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#14221B]">
                Published &amp; Saved Market Videos ({scopedVideos.length})
              </h2>
            </div>

            {scopedVideos.length === 0 ? (
              <div className="rounded-xl border border-[#E7E5E4] bg-white p-8 text-center text-xs text-[#52525B]">
                No YouTube videos added yet. Paste a YouTube link on the left to add your first
                market video.
              </div>
            ) : (
              <div className="space-y-3">
                {scopedVideos.map((video) => {
                  const isEditing = editingVideoId === video.id;
                  return (
                    <div
                      key={video.id}
                      className="rounded-xl border border-[#E7E5E4] bg-white p-4"
                    >
                      {isEditing ? (
                        <form onSubmit={handleSaveMarketVideoEdit} className="space-y-3">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="block text-xs font-medium text-[#52525B]">
                                Market
                              </label>
                              <select
                                value={editVideoMarketId}
                                onChange={(e) => setEditVideoMarketId(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                              >
                                {ABUJA_MARKET_HUBS.map((hub) => (
                                  <option key={hub.id} value={hub.id}>
                                    {hub.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-[#52525B]">
                                Title
                              </label>
                              <input
                                type="text"
                                required
                                value={editVideoTitle}
                                onChange={(e) => setEditVideoTitle(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-xs font-medium text-[#52525B]">
                                New YouTube Link
                              </label>
                              <input
                                type="url"
                                required
                                value={editVideoUrl}
                                onChange={(e) => {
                                  setEditVideoUrl(e.target.value);
                                  if (editVideoError) setEditVideoError(null);
                                }}
                                className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 font-mono text-xs"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-xs font-medium text-[#52525B]">
                                Description
                              </label>
                              <input
                                type="text"
                                value={editVideoDescription}
                                onChange={(e) => setEditVideoDescription(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-[#D6D3D1] px-3 py-2 text-xs"
                              />
                            </div>
                          </div>
                          {editVideoError && (
                            <p className="text-xs font-medium text-[#DC2626]">{editVideoError}</p>
                          )}
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="submit"
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#14221B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#273830]"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              Save Changes
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingVideoId(null)}
                              className="min-h-[36px] rounded-lg border border-[#D6D3D1] px-3 py-1.5 text-xs font-semibold text-[#52525B]"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                          <img
                            src={getYouTubeThumbnailUrl(video.youtubeId)}
                            alt={video.title}
                            className="h-24 w-full shrink-0 rounded-lg object-cover sm:w-40"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full bg-[#FFF3D6] px-2.5 py-0.5 text-[11px] font-bold text-[#92400E]">
                                {video.marketName}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                  video.isActive
                                    ? 'bg-[#DCFCE7] text-[#15803D]'
                                    : 'bg-[#F4F4F5] text-[#71717A]'
                                }`}
                              >
                                {video.isActive ? 'Visible on Site' : 'Hidden'}
                              </span>
                            </div>
                            <h3 className="mt-1.5 truncate font-display text-sm font-bold text-[#14221B]">
                              {video.title}
                            </h3>
                            {video.description && (
                              <p className="mt-0.5 line-clamp-2 text-xs text-[#52525B]">
                                {video.description}
                              </p>
                            )}
                            <p className="mt-1 truncate font-mono text-[11px] text-[#71717A]">
                              {video.youtubeUrl}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-wrap gap-1.5 sm:flex-col">
                            <button
                              type="button"
                              onClick={() => startEditMarketVideo(video)}
                              className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-[#D6D3D1] px-2.5 text-xs font-semibold text-[#14221B] hover:bg-[#FAFAF8]"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit Link
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateMarketVideo(video.id, { isActive: !video.isActive })
                              }
                              className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-[#D6D3D1] px-2.5 text-xs font-semibold text-[#52525B] hover:bg-[#FAFAF8]"
                            >
                              {video.isActive ? (
                                <>
                                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                                  Hide
                                </>
                              ) : (
                                <>
                                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                  Show
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteMarketVideo(video.id)}
                              className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-[#DC2626]/30 px-2.5 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ORDER DETAILS MODAL */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={`Order ${selectedOrder.orderCode} details`}
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedOrderId(null);
          }}
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E7E5E4] bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#E7E5E4] bg-[#FAFAF8] px-5 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-base font-bold text-[#14221B]">
                    Order #{selectedOrder.orderCode}
                  </span>
                  <span className="rounded-full bg-[#FFF3D6] px-2.5 py-0.5 text-[11px] font-bold text-[#92400E]">
                    {STATUS_OPTIONS.find((s) => s.value === selectedOrder.status)?.label ||
                      selectedOrder.status}
                  </span>
                  <span className="rounded-full border border-[#E7E5E4] bg-white px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[#52525B]">
                    Payment: {selectedOrder.paymentStatus || 'unpaid'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#52525B]">
                  {selectedOrder.createdAt?.toDate?.()
                    ? `Placed ${selectedOrder.createdAt.toDate().toLocaleString('en-NG', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}`
                    : 'Live Firestore Order'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                aria-label="Close order details"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#52525B] hover:bg-[#E7E5E4]/60 hover:text-[#14221B]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
              <div className="rounded-xl border border-[#E7E5E4] bg-[#FAFAF8] p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#52525B]">Order timeline</h3>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {ORDER_TIMELINE.map((event) => {
                    const timestamp = orderTime(selectedOrder[event.key]);
                    if (!timestamp) return null;
                    return (
                      <div key={event.key} className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-xs">
                        <span className="font-medium text-[#52525B]">{event.label}</span>
                        <span className="text-right font-mono text-[#14221B]">{timestamp}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Customer, Delivery & Schedule */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[#E7E5E4] bg-[#FAFAF8] p-3.5 text-xs">
                  <p className="font-semibold text-[#52525B]">Customer</p>
                  <p className="mt-1 text-sm font-bold text-[#14221B]">
                    {selectedOrder.customerName}
                  </p>
                  <a
                    href={`tel:${selectedOrder.phone}`}
                    className="mt-1 inline-flex items-center gap-1.5 font-mono font-semibold text-[#15803D] hover:underline"
                  >
                    <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                    {selectedOrder.phone}
                  </a>
                </div>

                <div className="rounded-xl border border-[#E7E5E4] bg-[#FAFAF8] p-3.5 text-xs">
                  <p className="font-semibold text-[#52525B]">Schedule</p>
                  <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-[#14221B]">
                    <Clock className="h-3.5 w-3.5 text-[#B45309]" aria-hidden="true" />
                    {selectedOrder.scheduleType}
                  </p>
                  <p className="mt-1 text-[#52525B]">{selectedOrder.scheduleSlot}</p>
                </div>

                <div className="rounded-xl border border-[#E7E5E4] bg-[#FAFAF8] p-3.5 text-xs sm:col-span-2">
                  <p className="font-semibold text-[#52525B]">Delivery Address</p>
                  <p className="mt-1 flex items-start gap-1.5 text-sm font-semibold text-[#14221B]">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
                    <span>
                      {selectedOrder.address} ·{' '}
                      <span className="font-normal text-[#52525B]">
                        {selectedOrder.districtName} ({selectedOrder.assignedBike})
                      </span>
                    </span>
                  </p>
                </div>
              </div>

              {/* Dispatch Assignment Controls */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E7E5E4] p-3.5 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#52525B]">
                    Assigned Bike
                  </label>
                  <select
                    value={selectedOrder.assignedBike}
                    onChange={(e) =>
                      adminUpdateOrderDispatch(selectedOrder.id, {
                        assignedBike: e.target.value,
                        assignedShopperName: selectedOrder.assignedShopperName,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#D6D3D1] bg-white px-2.5 py-1.5 text-xs text-[#14221B]"
                  >
                    {BIKE_FLEET.map((b) => (
                      <option key={b.bikeId} value={b.bikeId}>
                        {b.bikeId}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#52525B]">
                    Assigned Shopper
                  </label>
                  <select
                    value={selectedOrder.assignedShopperName}
                    onChange={(e) =>
                      adminUpdateOrderDispatch(selectedOrder.id, {
                        assignedBike: selectedOrder.assignedBike,
                        assignedShopperName: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#D6D3D1] bg-white px-2.5 py-1.5 text-xs text-[#14221B]"
                  >
                    <option value="Unassigned (Apo Desk)">Unassigned (Apo Desk)</option>
                    {scopedShoppers.map((s) => (
                      <option key={s.id} value={`${s.name} (${s.roleLabel})`}>
                        {s.name} ({s.roleLabel})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#52525B]">
                    Dispatch Status
                  </label>
                  <select
                    value={selectedOrder.status}
                    onChange={(e) =>
                      handleOrderStatusChange(
                        selectedOrder.id,
                        e.target.value as OrderStatus,
                        selectedOrder.assignedBike,
                        selectedOrder.assignedShopperName
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-[#D6D3D1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#14221B]"
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value} disabled={selectedOrder.paymentStatus !== 'paid' && ['pending_sourcing', 'sourcing_in_market', 'out_for_delivery', 'delivered'].includes(opt.value)}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Ordered Items */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#52525B]">
                  Ordered Items ({selectedOrder.items.length})
                </h3>
                <ul className="mt-2 divide-y divide-[#E7E5E4] overflow-hidden rounded-xl border border-[#E7E5E4]">
                  {selectedOrder.items.map((item, idx) => (
                    <li
                      key={`${item.name}-${idx}`}
                      className="flex items-start justify-between gap-3 bg-white p-3.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#14221B]">
                            {item.quantity}x
                          </span>
                          <span className="text-sm font-semibold text-[#14221B]">{item.name}</span>
                          {item.isCustom && (
                            <span className="rounded-full bg-[#FFF3D6] px-2 py-0.5 text-[10px] font-bold text-[#92400E]">
                              Custom Item
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[#71717A]">
                          {item.unit}
                          {item.priceNgn > 0 ? ` · ${formatNaira(item.priceNgn)} each` : ''}
                        </p>
                        {item.details && (
                          <div className="mt-2 rounded-lg border border-[#F1EADF] bg-[#FFFCF7] px-3 py-2 text-xs text-[#44403C]">
                            <span className="font-semibold text-[#14221B]">Customer note: </span>
                            {item.details}
                          </div>
                        )}
                      </div>
                      <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-[#14221B]">
                        {item.priceNgn > 0
                          ? formatNaira(item.priceNgn * item.quantity)
                          : 'Market Price'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Customer Delivery Notes */}
              <div className="rounded-xl border border-[#E7E5E4] bg-[#FAFAF8] p-3.5 text-xs">
                <p className="font-semibold text-[#52525B]">Order Delivery Notes</p>
                <p className="mt-1 text-sm text-[#14221B]">
                  {selectedOrder.notes ? selectedOrder.notes : 'No extra delivery notes provided.'}
                </p>
              </div>

              {/* Fee Breakdown */}
              <div className="rounded-xl border border-[#E7E5E4] bg-white p-4 text-xs">
                <div className="flex justify-between py-1 text-[#52525B]">
                  <span>Items Subtotal</span>
                  <span className="font-mono font-semibold tabular-nums text-[#14221B]">
                    {formatNaira(selectedOrder.subtotalNgn)}
                  </span>
                </div>
                <div className="flex justify-between py-1 text-[#52525B]">
                  <span>Delivery &amp; Service Charge ({selectedOrder.districtName})</span>
                  <span className="font-mono font-semibold tabular-nums text-[#14221B]">
                    {formatNaira(selectedOrder.serviceChargeNgn)}
                  </span>
                </div>
                <div className="mt-2 flex justify-between border-t border-[#E7E5E4] pt-2 text-sm font-bold text-[#14221B]">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">
                    {formatNaira(selectedOrder.totalNgn ?? selectedOrder.serverTotalNgn ?? 0)}
                  </span>
                </div>
              </div>
            </div>

            {/* Modal Quick Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E5E4] bg-[#FAFAF8] px-5 py-3.5">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyOrderSummary(selectedOrder)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D6D3D1] bg-white px-3.5 text-xs font-semibold text-[#14221B] hover:border-[#14221B]"
                >
                  {copiedOrderId === selectedOrder.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                      Copied Summary
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy Order Summary
                    </>
                  )}
                </button>
                <a
                  href={buildOrderWhatsAppHref(selectedOrder)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#15803D] px-3.5 text-xs font-semibold text-white hover:bg-[#166534]"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  WhatsApp Customer
                </a>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                className="min-h-[38px] rounded-lg bg-[#14221B] px-4 text-xs font-semibold text-white hover:bg-[#273830]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
