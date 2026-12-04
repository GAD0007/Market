import { useEffect, useRef, useState } from 'react';
import { CameraOff, Check, LoaderCircle, MessageCircle, Plus, ShoppingBag, X } from 'lucide-react';
import { Room, RoomEvent } from 'livekit-client';
import { User } from '../lib/auth';
import { BUSINESS_PHONE_DISPLAY, MARKET_PRODUCTS, MarketProduct, WHATSAPP_BUSINESS_NUMBER, formatNaira } from '../data/marketData';
import { CameraSession, CustomSpottedItem, VideoCallDoc, createVideoCall, updateVideoCall } from '../lib/marketFirestore';
import { requestLiveKitToken } from '../lib/livekit';
import { notifyVideoRequestEmailBestEffort } from '../lib/emailNotifications';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  user: User;
  mode: 'customer' | 'shopper';
  session: CameraSession;
  products?: MarketProduct[];
  incomingCall?: VideoCallDoc | null;
  onPickCatalogItem: (productId: string) => void;
  onPickCustomCameraItem: (item: CustomSpottedItem) => void;
  onOpenBag: () => void;
  bagCount: number;
  whatsappNumber?: string;
  whatsappDisplay?: string;
}

export function LiveCameraCallModal({
  isOpen, onClose, user, mode, session, products = MARKET_PRODUCTS, incomingCall,
  onPickCatalogItem, onPickCustomCameraItem, onOpenBag, bagCount,
  whatsappNumber = WHATSAPP_BUSINESS_NUMBER, whatsappDisplay = BUSINESS_PHONE_DISPLAY,
}: Props) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteMediaRef = useRef<HTMLDivElement | null>(null);
  const roomRef = useRef<Room | null>(null);
  const [connection, setConnection] = useState<'connecting' | 'connected' | 'failed'>('connecting');
  const [notice, setNotice] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const callIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let disposed = false;
    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;

    const attachRemoteTrack = (track: any) => {
      if (!remoteMediaRef.current) return;
      const attached = track.attach();
      const elements = Array.isArray(attached) ? attached : [attached];
      elements.forEach((element: HTMLMediaElement) => {
        element.className = 'h-full w-full object-cover';
        remoteMediaRef.current?.appendChild(element);
      });
    };
    const handleTrackSubscribed = (track: any) => attachRemoteTrack(track);
    room.on(RoomEvent.TrackSubscribed, handleTrackSubscribed);
    room.on(RoomEvent.TrackUnsubscribed, (track: any) => track.detach());

    (async () => {
      try {
        const { serverUrl, participantToken } = await requestLiveKitToken(session.id, mode);
        await room.connect(serverUrl, participantToken);
        if (disposed) return;
        room.remoteParticipants.forEach((participant) => participant.trackPublications.forEach((publication) => {
          if (publication.isSubscribed && publication.track) attachRemoteTrack(publication.track);
        }));
        if (mode === 'shopper') {
          await room.localParticipant.setCameraEnabled(true, { facingMode: 'environment' });
          await room.localParticipant.setMicrophoneEnabled(true);
          room.localParticipant.videoTrackPublications.forEach((publication) => {
            if (publication.track && localVideoRef.current) publication.track.attach(localVideoRef.current);
          });
          if (incomingCall) await updateVideoCall(incomingCall.id, { status: 'active' });
        } else {
          callIdRef.current = await createVideoCall({
            sessionId: session.id,
            shopperName: session.shopperName,
            marketLocation: session.marketLocation,
            customerId: user.uid,
            customerName: user.displayName || user.email,
            status: 'ringing',
            offerSdp: '',
            answerSdp: '',
            selectedItemNames: [],
          });
          notifyVideoRequestEmailBestEffort(callIdRef.current);
        }
        setConnection('connected');
        setNotice(mode === 'shopper' ? 'You are live. Customers can now join this market camera.' : 'Connected to the live market camera.');
      } catch (error) {
        if (disposed) return;
        setConnection('failed');
        setNotice(error instanceof Error ? error.message : 'Live camera connection failed. Use WhatsApp as a backup.');
      }
    })();

    return () => {
      disposed = true;
      if (callIdRef.current) updateVideoCall(callIdRef.current, { status: 'ended' }).catch(() => {});
      if (incomingCall && mode === 'shopper') updateVideoCall(incomingCall.id, { status: 'ended' }).catch(() => {});
      room.off(RoomEvent.TrackSubscribed, handleTrackSubscribed);
      room.disconnect();
      roomRef.current = null;
    };
  }, [incomingCall?.id, isOpen, mode, session.id, user.uid]);

  if (!isOpen) return null;
  function pick(label: string, action: () => void) { action(); setPicked((items) => [...items, label]); }
  const featured = products.filter((product) => session.featuredProductIds.includes(product.id));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[1px]" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-xl bg-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-[#E7E5E4] p-4">
          <div><p className="text-xs font-semibold text-[#DC2626]">{session.marketLocation}</p><h2 className="font-display text-xl font-bold text-[#14221B]">{session.title}</h2><p className="text-xs text-[#52525B]">Hosted by {session.shopperName}</p></div>
          <button onClick={onClose} className="rounded-lg p-2 hover:bg-[#F4F4F0]" aria-label="Close"><X className="h-5 w-5" /></button>
        </header>
        <div className="grid gap-5 p-5 lg:grid-cols-[1.35fr_1fr]">
          <section>
            <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-[#14221B] text-white">
              {mode === 'shopper' ? <video ref={localVideoRef} autoPlay playsInline muted className="h-full w-full object-cover" /> : <div ref={remoteMediaRef} className="h-full w-full" />}
              {connection !== 'connected' && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#14221B]/85 text-center text-sm"><CameraOff className="h-12 w-12 text-white/60" />{connection === 'connecting' ? <><LoaderCircle className="h-5 w-5 animate-spin" />Connecting to LiveKit…</> : 'Live video is unavailable'}</div>}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3"><span className={`inline-flex items-center gap-2 text-xs font-semibold ${connection === 'connected' ? 'text-[#15803D]' : 'text-[#71717A]'}`}><span className={`h-2 w-2 rounded-full ${connection === 'connected' ? 'bg-[#15803D]' : 'bg-[#A8A29E]'}`} />{connection === 'connected' ? (mode === 'shopper' ? 'Live now' : 'Live camera connected') : 'Not connected'}</span><a href={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-xs font-semibold text-[#15803D] hover:underline"><MessageCircle className="h-4 w-4" /> WhatsApp backup ({whatsappDisplay})</a></div>
            {notice && <p className="mt-3 rounded-lg bg-[#F4F4F0] p-3 text-xs text-[#52525B]">{notice}</p>}
          </section>
          <section>
            <div className="flex items-center justify-between"><h3 className="font-display font-bold text-[#14221B]">Items on this session</h3><button onClick={onOpenBag} className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626]"><ShoppingBag className="h-4 w-4" /> Bag ({bagCount})</button></div>
            <div className="mt-3 space-y-2">
              {featured.map((product) => <div key={product.id} className="flex items-center justify-between gap-3 rounded-lg border border-[#E7E5E4] p-3"><div><p className="text-sm font-semibold">{product.name}</p><p className="text-xs text-[#52525B]">{formatNaira(product.priceNgn)} · {product.unit}</p></div>{mode === 'customer' && <button onClick={() => pick(product.name, () => onPickCatalogItem(product.id))} className="rounded-lg bg-[#DC2626] px-3 py-2 text-xs font-semibold text-white"><Plus className="inline h-3.5 w-3.5" /> Add</button>}</div>)}
              {session.customSpottedItems.map((item) => <div key={item.id} className="flex items-center justify-between gap-3 rounded-lg border border-[#E7E5E4] p-3"><div><p className="text-sm font-semibold">{item.name}</p><p className="text-xs text-[#52525B]">{item.priceNgn ? formatNaira(item.priceNgn) : 'Market price'} · {item.unit}</p></div>{mode === 'customer' && <button onClick={() => pick(item.name, () => onPickCustomCameraItem(item))} className="rounded-lg bg-[#DC2626] px-3 py-2 text-xs font-semibold text-white"><Plus className="inline h-3.5 w-3.5" /> Add</button>}</div>)}
              {!featured.length && !session.customSpottedItems.length && <p className="rounded-lg bg-[#F4F4F0] p-4 text-xs text-[#52525B]">No items have been tagged yet.</p>}
            </div>
            {picked.length > 0 && <p className="mt-3 text-xs text-[#52525B]"><Check className="mr-1 inline h-4 w-4 text-[#15803D]" /> Added: {picked.join(', ')}</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
