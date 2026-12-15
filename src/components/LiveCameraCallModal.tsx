import { useEffect, useRef, useState } from 'react';
import { CameraOff, Check, LoaderCircle, MessageCircle, Mic, MicOff, Plus, Send, ShoppingBag, X } from 'lucide-react';
import { Room, RoomEvent } from 'livekit-client';
import { User } from '../lib/auth';
import { BUSINESS_PHONE_DISPLAY, MARKET_PRODUCTS, MarketProduct, WHATSAPP_BUSINESS_NUMBER, formatNaira } from '../data/marketData';
import { CameraSession, CustomSpottedItem, VideoCallDoc, createVideoCall, subscribeCameraSession, updateCameraSession, updateVideoCall } from '../lib/marketFirestore';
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
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [isMicEnabled, setIsMicEnabled] = useState(mode === 'shopper');
  const [messages, setMessages] = useState<Array<{ id: string; sender: string; text: string; mine: boolean }>>([]);
  const [messageDraft, setMessageDraft] = useState('');
  const [currentSession, setCurrentSession] = useState(session);
  const [isUpdatingItems, setIsUpdatingItems] = useState(false);
  const callIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCurrentSession(session);
    return subscribeCameraSession(session.id, (updated) => {
      if (updated) setCurrentSession(updated);
    });
  }, [isOpen, session.id]);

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
        // Shopper mode mainly needs the customer's audio. Keep audio mounted
        // and playable without covering the shopper's local camera preview.
        element.className = track.kind === 'audio'
          ? 'pointer-events-none absolute h-px w-px opacity-0'
          : 'h-full w-full object-cover';
        element.autoplay = true;
        (element as HTMLVideoElement).playsInline = true;
        remoteMediaRef.current?.appendChild(element);
      });
    };
    const handleTrackSubscribed = (track: any) => {
      attachRemoteTrack(track);
      if (mode === 'customer' && track.kind === 'video') setHasRemoteVideo(true);
    };
    const handleDataReceived = (payload: Uint8Array, participant?: { identity?: string; name?: string }) => {
      try {
        const decoded = JSON.parse(new TextDecoder().decode(payload)) as { type?: string; text?: string; sender?: string };
        if (decoded.type !== 'chat' || !decoded.text) return;
        const text = decoded.text;
        setMessages((current) => [...current, {
          id: `${Date.now()}-${Math.random()}`,
          sender: decoded.sender || participant?.name || 'Participant',
          text,
          mine: false,
        }]);
      } catch {
        // Ignore non-chat LiveKit data packets.
      }
    };
    room.on(RoomEvent.TrackSubscribed, handleTrackSubscribed);
    const handleTrackUnsubscribed = (track: any) => {
      track.detach();
      if (mode === 'customer' && track.kind === 'video') setHasRemoteVideo(false);
    };
    room.on(RoomEvent.TrackUnsubscribed, handleTrackUnsubscribed);
    room.on(RoomEvent.DataReceived, handleDataReceived);

    (async () => {
      try {
        const { serverUrl, participantToken } = await requestLiveKitToken(session.id, mode);
        await room.connect(serverUrl, participantToken);
        if (disposed) return;
        room.remoteParticipants.forEach((participant) => participant.trackPublications.forEach((publication) => {
          if (publication.isSubscribed && publication.track) {
            attachRemoteTrack(publication.track);
            if (mode === 'customer' && publication.kind === 'video') setHasRemoteVideo(true);
          }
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
        setNotice(mode === 'shopper'
          ? 'You are live. Customers can now join this market camera.'
          : 'Connected to the live market room. Waiting for the shopper to answer…');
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
      room.off(RoomEvent.TrackUnsubscribed, handleTrackUnsubscribed);
      room.off(RoomEvent.DataReceived, handleDataReceived);
      room.disconnect();
      roomRef.current = null;
    };
  }, [incomingCall?.id, isOpen, mode, session.id, user.uid]);

  if (!isOpen) return null;
  function pick(label: string, action: () => void) { action(); setPicked((items) => [...items, label]); }
  async function toggleMicrophone() {
    const next = !isMicEnabled;
    try {
      await roomRef.current?.localParticipant.setMicrophoneEnabled(next);
      setIsMicEnabled(next);
      setNotice(next ? 'Your microphone is on. The shopper can hear you.' : 'Your microphone is muted.');
    } catch {
      setNotice('Microphone access was not granted. Check your browser permissions.');
    }
  }
  async function sendChatMessage(event: React.FormEvent) {
    event.preventDefault();
    const text = messageDraft.trim();
    if (!text || !roomRef.current) return;
    await roomRef.current.localParticipant.publishData(
      new TextEncoder().encode(JSON.stringify({ type: 'chat', text, sender: user.displayName || user.email })),
      { reliable: true }
    );
    setMessages((current) => [...current, { id: `${Date.now()}-${Math.random()}`, sender: 'You', text, mine: true }]);
    setMessageDraft('');
  }
  async function addProductToSession(productId: string) {
    if (mode !== 'shopper' || isUpdatingItems || currentSession.featuredProductIds.includes(productId)) return;
    setIsUpdatingItems(true);
    try {
      await updateCameraSession(currentSession.id, {
        featuredProductIds: [...currentSession.featuredProductIds, productId],
      });
      setNotice('Item added to this live session. Customers can now see it.');
    } catch {
      setNotice('Could not add that item to the live session.');
    } finally {
      setIsUpdatingItems(false);
    }
  }
  const featured = products.filter((product) => currentSession.featuredProductIds.includes(product.id));
  const availableToAdd = products.filter((product) => !currentSession.featuredProductIds.includes(product.id));
  const videoReady = mode === 'shopper' || hasRemoteVideo;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[1px]" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-xl bg-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-[#E7E5E4] p-4">
          <div><p className="text-xs font-semibold text-[#DC2626]">{currentSession.marketLocation}</p><h2 className="font-display text-xl font-bold text-[#14221B]">{currentSession.title}</h2><p className="text-xs text-[#52525B]">Hosted by {currentSession.shopperName}</p></div>
          <button onClick={onClose} className="rounded-lg p-2 hover:bg-[#F4F4F0]" aria-label="Close"><X className="h-5 w-5" /></button>
        </header>
        <div className="grid gap-5 p-5 lg:grid-cols-[1.35fr_1fr]">
          <section>
            <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-[#14221B] text-white">
              {mode === 'shopper' && <video ref={localVideoRef} autoPlay playsInline muted className="h-full w-full object-cover" />}
              <div ref={remoteMediaRef} className={mode === 'shopper' ? 'pointer-events-none absolute inset-0' : 'h-full w-full'} />
              {connection !== 'connected' && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#14221B]/85 text-center text-sm"><CameraOff className="h-12 w-12 text-white/60" />{connection === 'connecting' ? <><LoaderCircle className="h-5 w-5 animate-spin" />Connecting to LiveKit…</> : 'Live video is unavailable'}</div>}
              {mode === 'customer' && connection === 'connected' && !hasRemoteVideo && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#14221B]/85 px-6 text-center text-sm"><LoaderCircle className="h-7 w-7 animate-spin text-white/70" />Waiting for the shopper to answer and turn on the camera…</div>}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3"><span className={`inline-flex items-center gap-2 text-xs font-semibold ${videoReady ? 'text-[#15803D]' : 'text-[#A16207]'}`}><span className={`h-2 w-2 rounded-full ${videoReady ? 'bg-[#15803D]' : 'bg-[#D97706]'}`} />{connection !== 'connected' ? 'Not connected' : videoReady ? (mode === 'shopper' ? 'Live now' : 'Live camera connected') : 'Waiting for shopper'}</span>{connection === 'connected' && <button type="button" onClick={toggleMicrophone} className="inline-flex items-center gap-1.5 rounded-full border border-[#D6D3D1] px-3 py-1.5 text-xs font-semibold text-[#14221B]">{isMicEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}{isMicEnabled ? 'Mute microphone' : 'Talk to shopper'}</button>}<a href={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-xs font-semibold text-[#15803D] hover:underline"><MessageCircle className="h-4 w-4" /> WhatsApp backup ({whatsappDisplay})</a></div>
            {notice && <p className="mt-3 rounded-lg bg-[#F4F4F0] p-3 text-xs text-[#52525B]">{notice}</p>}
            <div className="mt-5 rounded-xl border border-[#E7E5E4] bg-[#FAFAF8] p-3">
              <div className="flex items-center justify-between"><h3 className="text-sm font-bold text-[#14221B]">Chat with shopper</h3><span className="text-[11px] text-[#71717A]">Only during this call</span></div>
              <div className="mt-3 max-h-40 space-y-2 overflow-y-auto" aria-live="polite">
                {messages.length === 0 && <p className="text-xs text-[#71717A]">Send a message to ask about an item or price.</p>}
                {messages.map((message) => <div key={message.id} className={`max-w-[90%] rounded-lg px-3 py-2 text-xs ${message.mine ? 'ml-auto bg-[#075C25] text-white' : 'bg-white text-[#14221B]'}`}><p className="font-semibold">{message.sender}</p><p>{message.text}</p></div>)}
              </div>
              <form onSubmit={sendChatMessage} className="mt-3 flex gap-2"><input value={messageDraft} onChange={(event) => setMessageDraft(event.target.value)} placeholder="Type a message" className="min-w-0 flex-1 rounded-lg border border-[#D6D3D1] bg-white px-3 py-2 text-xs" disabled={connection !== 'connected'} /><button type="submit" aria-label="Send chat message" className="rounded-lg bg-[#DC2626] px-3 text-white disabled:opacity-50" disabled={connection !== 'connected' || !messageDraft.trim()}><Send className="h-4 w-4" /></button></form>
            </div>
          </section>
          <section>
            <div className="flex items-center justify-between"><h3 className="font-display font-bold text-[#14221B]">Items on this session</h3><button onClick={onOpenBag} className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626]"><ShoppingBag className="h-4 w-4" /> Bag ({bagCount})</button></div>
            {mode === 'shopper' && <div className="mt-3 rounded-lg border border-[#D6D3D1] bg-[#FAFAF8] p-3"><p className="text-xs font-bold text-[#14221B]">Add products while live</p><div className="mt-2 max-h-36 space-y-1.5 overflow-y-auto">{availableToAdd.map((product) => <button key={product.id} type="button" onClick={() => void addProductToSession(product.id)} disabled={isUpdatingItems} className="flex w-full items-center justify-between rounded-md bg-white px-2.5 py-2 text-left text-xs hover:bg-[#F4F4F0] disabled:opacity-50"><span>{product.name}<span className="ml-1 text-[#71717A]">({formatNaira(product.priceNgn)})</span></span><Plus className="h-3.5 w-3.5 text-[#DC2626]" /></button>)}{availableToAdd.length === 0 && <p className="text-xs text-[#71717A]">All catalog products are already on this session.</p>}</div></div>}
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
