import { useMemo, useState } from 'react';
import { ArrowRight, Camera, ChevronDown, MapPin, Minus, Plus, Video } from 'lucide-react';
import { User } from '../lib/auth';
import { ABUJA_MARKET_HUBS, DEFAULT_ABUJA_CAMERA_CHANNELS, MARKET_PRODUCTS, MarketProduct, formatNaira } from '../data/marketData';
import { CameraSession, CustomSpottedItem } from '../lib/marketFirestore';
import { CustomMarketItem } from './MarketCatalog';

interface Props {
  user: User | null; products?: MarketProduct[]; liveFirestoreSessions: CameraSession[]; quantities: Record<string, number>;
  customItems: CustomMarketItem[]; onUpdateQuantity: (id: string, delta: number) => void;
  onPickCustomCameraItem: (item: CustomSpottedItem) => void; onUpdateCustomQty: (id: string, delta: number) => void;
  onOpenCameraSession: (session: CameraSession) => void; onOpenLogin: () => void;
  onOpenMarketVideos: () => void;
  onOpenBag?: () => void; whatsappNumber: string; whatsappDisplay: string; variant?: 'storefront' | 'dashboard';
}
interface CameraFeed { session: CameraSession; stallSection: string; stallImage: string }

interface CameraItemCardProps {
  image: string;
  name: string;
  unit: string;
  priceLabel: string;
  qty: number;
  inBagLabel: string;
  onAdd: () => void;
  onDecrement: () => void;
  onIncrement: () => void;
}

function CameraItemCard({
  image,
  name,
  unit,
  priceLabel,
  qty,
  inBagLabel,
  onAdd,
  onDecrement,
  onIncrement,
}: CameraItemCardProps) {
  return (
    <li
      className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-white sm:rounded-3xl ${
        qty ? 'border-[#FFAA0D] shadow-[0_0_0_3px_rgba(255,170,13,0.35)]' : 'border-[#F1EADF]'
      }`}
    >
      <div className="aspect-square overflow-hidden">
        <img src={image} alt={name} loading="lazy" className="h-full w-full object-cover" />
      </div>
      <div className="flex flex-1 flex-col gap-2.5 p-3 sm:gap-3 sm:p-3.5">
        <div className="min-w-0">
          <h4 className="text-[14px] font-bold leading-snug sm:text-[15px]">{name}</h4>
          <p className="text-[12px] text-[#57534E] sm:text-[13px]">{unit}</p>
          {qty > 0 && <p className="mt-0.5 text-[11px] font-bold text-[#15803D] sm:text-xs">{inBagLabel}</p>}
        </div>

        <div className="mt-auto flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <span className="font-sans text-sm font-bold tabular-nums sm:text-[15px]">{priceLabel}</span>
          {qty > 0 ? (
            <div className="flex w-full items-center justify-between rounded-full bg-[#075C25] p-[3px] text-white sm:inline-flex sm:w-auto sm:justify-center">
              <button
                type="button"
                onClick={onDecrement}
                aria-label={`Remove one ${name}`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 transition hover:bg-white/25 active:scale-95 sm:h-9 sm:w-9"
              >
                <Minus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>
              <span className="min-w-[24px] text-center font-sans text-xs font-bold tabular-nums sm:min-w-[28px] sm:text-sm">
                {qty}
              </span>
              <button
                type="button"
                onClick={onIncrement}
                aria-label={`Add one more ${name}`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#075C25] text-white transition hover:brightness-95 active:scale-95 sm:h-9 sm:w-9"
              >
                <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onAdd}
              className="inline-flex min-h-[40px] w-full items-center justify-center rounded-full bg-[#075C25] px-4 text-xs font-extrabold text-white transition hover:brightness-95 active:scale-95 sm:min-h-[44px] sm:w-auto sm:px-[18px] sm:text-sm"
            >
              <Plus className="mr-1 inline h-3.5 w-3.5" />
              Add
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

export function LiveMarketCameras({ user, products = MARKET_PRODUCTS, liveFirestoreSessions, quantities, customItems, onUpdateQuantity, onPickCustomCameraItem, onUpdateCustomQty, onOpenCameraSession, onOpenLogin, onOpenMarketVideos, onOpenBag, whatsappNumber, whatsappDisplay, variant = 'storefront' }: Props) {
  const [filter, setFilter] = useState('all');
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());


  const feeds = useMemo<CameraFeed[]>(() => {
    const active = liveFirestoreSessions.filter(s => s.status === 'live').map(session => {
      const hub = ABUJA_MARKET_HUBS.find(h => session.marketLocation.toLowerCase().includes(h.name.split(' ')[0].toLowerCase())) || ABUJA_MARKET_HUBS[0];
      return { session, stallSection: `Shopper available · ${session.marketLocation}`, stallImage: hub.stallImage };
    });
    const locations = new Set(active.map(feed => feed.session.marketLocation.toLowerCase()));
    const showcases = DEFAULT_ABUJA_CAMERA_CHANNELS.filter(p => !locations.has(p.marketLocation.toLowerCase())).map(preset => ({
      session: { id: preset.id, shopperId: preset.shopperId, shopperName: preset.shopperName, shopperRole: preset.shopperRole, marketLocation: preset.marketLocation, title: preset.title, status: 'live' as const, featuredProductIds: preset.featuredProductIds, customSpottedItems: preset.customSpottedItems, createdByUid: 'system' },
      stallSection: preset.stallSection, stallImage: preset.stallImage,
    }));
    return [...active, ...showcases];
  }, [liveFirestoreSessions]);

  const visible = filter === 'all' ? feeds : feeds.filter(feed => feed.session.marketLocation.toLowerCase().includes(filter));
  const bagCount = Object.values(quantities).reduce((sum, qty) => sum + qty, 0) + customItems.reduce((sum, item) => sum + item.quantity, 0);
  const bagTotal = products.reduce((sum, product) => sum + product.priceNgn * (quantities[product.id] || 0), 0) + customItems.reduce((sum, item) => sum + item.estimatedPriceNgn * item.quantity, 0);
  const toggle = (id: string) => setOpenIds(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  const customInBag = (name: string) => customItems.find(item => item.name.toLowerCase() === name.toLowerCase());
  const wrapper = variant === 'storefront' ? 'border-b border-[#F1EADF] bg-[#F9F8F3]' : 'bg-transparent';
  const container = variant === 'storefront' ? 'mx-auto flex max-w-[1200px] flex-col gap-9 px-4 pb-14 pt-8 sm:px-6 sm:pb-[72px] sm:pt-12 lg:px-8' : 'flex flex-col gap-8';

  return <section id="cameras" className={`mm-markets ${wrapper} text-[#19251C]`}><div className={container}>
    <div className="flex flex-wrap items-end justify-between gap-7">
      <div className="flex min-w-0 flex-1 basis-[420px] flex-col items-start gap-3">
        <span className="inline-flex items-center gap-2.5 rounded-full border border-[#F1EADF] bg-white px-3.5 py-1.5 text-[13px] font-bold"><span className="h-2 w-2 rounded-full bg-[#075C25]"/>{liveFirestoreSessions.filter(s=>s.status === 'live').length} shoppers available <span className="font-medium text-[#57534E]">Abuja FCT</span></span>
        <h2 className="max-w-[760px] font-display text-[clamp(1.625rem,7vw,3rem)] font-extrabold leading-[1.16] tracking-[-0.025em] [text-wrap:balance]">A little closer to the market.</h2>
        <p className="max-w-[600px] text-[15px] leading-relaxed text-[#57534E] sm:text-[17px]">See what&apos;s available at local market stalls, compare prices, and shop with confidence.</p>
      </div>
      <div className="flex flex-col items-start gap-2.5">
        <div className="flex flex-wrap gap-3">
          {!user && <button type="button" onClick={onOpenLogin} className="min-h-[52px] rounded-full border-2 border-[#075C25] px-6 text-[15px] font-bold hover:bg-[#075C25] hover:text-white">Sign In for Live Video Call</button>}
          <button type="button" onClick={onOpenMarketVideos} className="inline-flex min-h-[52px] items-center gap-2.5 rounded-full bg-[#075C25] px-[26px] text-[15px] font-bold text-white transition hover:bg-[#03421C]"><Camera className="h-[18px] w-[18px]" />Request Stall Check</button>
        </div>
        <span className="text-[13px] text-[#57534E]">Or call <span className="font-sans font-semibold text-[#19251C]">{whatsappDisplay}</span> · <a href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent('Hello MarketMadeEasyAbj, I would like to chat on WhatsApp about an Abuja market order.')}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#15803D] underline underline-offset-2 hover:text-[#166534]">WhatsApp</a></span>
      </div>
    </div>

    {bagCount > 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-[#075C25] py-3.5 pl-6 pr-4 text-white"><div className="flex flex-wrap items-baseline gap-x-4"><span className="text-sm text-white/80">{bagCount} {bagCount === 1 ? 'item' : 'items'} in your Market Bag</span><span className="font-sans text-xl font-bold">{formatNaira(bagTotal)}</span></div>{onOpenBag && <button type="button" onClick={onOpenBag} className="min-h-[44px] rounded-full bg-white px-5 text-sm font-extrabold text-[#075C25]">View Market Bag</button>}</div>}

    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-lg font-extrabold">Markets on camera</h3><p className="text-[13px] text-[#57534E]">Pick a market or open panels to compare stalls.</p></div>
      <div role="tablist" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        <button onClick={() => setFilter('all')} className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${filter === 'all' ? 'bg-[#075C25] text-white' : 'border border-[#F1EADF] bg-white'}`}>All Markets ({feeds.length})</button>
        {ABUJA_MARKET_HUBS.map(hub => { const key = hub.name.split(' ')[0].toLowerCase(); return <button key={hub.id} onClick={() => setFilter(key)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${filter === key ? 'bg-[#075C25] text-white' : 'border border-[#F1EADF] bg-white'}`}>{hub.name}</button>; })}
      </div>
    </div>

    <div className="mm-market-grid">{visible.map((feed, index) => {
      const { session } = feed; const open = openIds.has(session.id); const isLive = liveFirestoreSessions.some(s => s.id === session.id && s.status === 'live');
      const sessionProducts = products.filter(product => session.featuredProductIds.includes(product.id));
      const itemCount = sessionProducts.length + session.customSpottedItems.length;
      const inBag = sessionProducts.reduce((sum, p) => sum + (quantities[p.id] || 0), 0) + session.customSpottedItems.reduce((sum, item) => sum + (customInBag(item.name)?.quantity || 0), 0);
      return <article key={session.id} className={`mm-market-card ${open ? 'expanded' : ''} overflow-hidden border bg-white ${open ? 'border-[#075C25] shadow-[0_28px_56px_-36px_rgba(28,25,23,0.45)]' : 'border-[#F1EADF]'}`}>
        <button type="button" onClick={() => toggle(session.id)} aria-expanded={open} className="mm-market-trigger group flex w-full flex-col text-left">
          <span className="mm-market-photo relative block aspect-[16/9] w-full shrink-0 overflow-hidden"><img src={feed.stallImage} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" /><span className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" /><span className="absolute left-3 top-3 rounded-full bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#075C25]">{isLive ? 'Shopper available' : 'Market preview'}</span><span className="absolute bottom-3 left-3 rounded-full bg-black/55 px-2.5 py-1 font-sans text-[11px] font-semibold text-white">PREVIEW {String(index + 1).padStart(2, '0')}</span></span>
          <span className="flex min-w-0 flex-1 flex-col justify-between gap-4 p-5 sm:p-6"><span><span className="font-display text-xl font-extrabold sm:text-2xl">{session.marketLocation}</span><span className="mt-1 flex items-center gap-1.5 text-sm text-[#57534E]"><MapPin className="h-3.5 w-3.5" />{feed.stallSection}</span><span className="mt-1 block truncate text-sm text-[#57534E]">{sessionProducts.slice(0, 3).map(p => p.name).join(', ')}{itemCount > 3 ? ` +${itemCount - 3} more` : ''}</span></span><span className="flex flex-wrap items-center justify-between gap-3"><span className="flex gap-2"><span className="rounded-full bg-[#EAF4E8] px-3 py-1.5 font-sans text-xs font-bold">{itemCount} {itemCount===1?'item':'items'}</span>{inBag > 0 && <span className="rounded-full bg-[#075C25] px-3 py-1.5 text-xs font-extrabold text-white">{inBag} in bag</span>}</span><span className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-sm font-bold ${open ? 'bg-[#075C25] text-white' : 'bg-[#EAF4E8]'}`}>{open ? 'Close' : 'View products'}<ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} /></span></span></span>
        </button>
        <button type="button" className="mm-market-live-link" onClick={(event) => { event.stopPropagation(); isLive ? (user ? onOpenCameraSession(session) : onOpenLogin()) : onOpenMarketVideos(); }}><Video className="h-4 w-4" />{isLive ? 'Explore live market' : 'Explore market'}<ArrowRight className="h-3.5 w-3.5" /></button>
        {open && <div className="border-t border-[#F1EADF] p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-extrabold">{session.title}</h3><p className="mt-1 text-[13px] text-[#57534E]">{session.shopperRole}: {session.shopperName} · {itemCount} products</p></div><button type="button" onClick={() => isLive ? (user ? onOpenCameraSession(session) : onOpenLogin()) : onOpenMarketVideos()} className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#075C25] px-[22px] text-sm font-extrabold text-white"><Video className="h-[18px] w-[18px]" />{isLive ? 'Open market camera' : 'Request stall check'}</button></div>
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(190px,1fr))] sm:gap-4">
            {sessionProducts.map(product => {
              const qty = quantities[product.id] || 0;
              return (
                <CameraItemCard
                  key={product.id}
                  image={product.image}
                  name={product.name}
                  unit={product.unit}
                  priceLabel={formatNaira(product.priceNgn)}
                  qty={qty}
                  inBagLabel={`${qty} in bag · ${formatNaira(qty * product.priceNgn)}`}
                  onAdd={() => onUpdateQuantity(product.id, 1)}
                  onDecrement={() => onUpdateQuantity(product.id, -1)}
                  onIncrement={() => onUpdateQuantity(product.id, 1)}
                />
              );
            })}
            {session.customSpottedItems.map(item => {
              const existing = customInBag(item.name);
              const qty = existing?.quantity || 0;
              return (
                <CameraItemCard
                  key={item.id}
                  image={feed.stallImage}
                  name={item.name}
                  unit={item.unit}
                  priceLabel={item.priceNgn ? formatNaira(item.priceNgn) : 'Market price'}
                  qty={qty}
                  inBagLabel={`${qty} in bag · ${item.priceNgn ? formatNaira(qty * item.priceNgn) : 'Market price'}`}
                  onAdd={() => onPickCustomCameraItem(item)}
                  onDecrement={() => existing && onUpdateCustomQty(existing.id, -1)}
                  onIncrement={() => existing && onUpdateCustomQty(existing.id, 1)}
                />
              );
            })}
          </ul>
        </div>}
      </article>;
    })}</div>
  </div></section>;
}
