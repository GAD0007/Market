import { ArrowRight, Bike, MapPin, MessageCircle, Search, ShoppingBasket, Video } from 'lucide-react';
import heroImg from '../assets/images/hero_abuja_market_1794668231758.jpg';
import { BUSINESS_PHONE_DISPLAY, WHATSAPP_BUSINESS_NUMBER } from '../data/marketData';

interface Props {
  onOpenBag: () => void;
  onJumpToCatalog: () => void;
  onJumpToCameras: () => void;
  whatsappNumber?: string;
  whatsappDisplay?: string;
}

export function MarketHero({ onJumpToCatalog, onJumpToCameras, whatsappNumber = WHATSAPP_BUSINESS_NUMBER, whatsappDisplay = BUSINESS_PHONE_DISPLAY }: Props) {
  return <section id="top" className="mm-hero-section"><div className="mm-shell">
    <button className="mm-hero-search" onClick={()=>{onJumpToCatalog();setTimeout(()=>document.getElementById('catalog-search')?.focus(),450);}}><Search size={19}/><span>What are you shopping for today?</span><ArrowRight size={18}/></button>
    <div className="mm-hero"><div className="mm-hero-photo" style={{backgroundImage:`url(${heroImg})`}}/><div className="mm-hero-copy">
      <span className="mm-kicker"><span/> ABUJA'S LOCAL MARKET, ONLINE</span><h1>Your market.<br/>Your doorstep.</h1><p>See the market on video, choose your foodstuff and get it delivered to your kitchen.</p>
      <div className="mm-hero-actions"><button className="mm-hero-cta" onClick={onJumpToCatalog}>Start shopping <ArrowRight size={19}/></button><button className="mm-hero-video-cta" onClick={onJumpToCameras}><Video size={19}/> Explore live markets</button></div>
      <a href={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={16}/> Order via WhatsApp</a>
    </div></div>
    <div className="mm-service-strip"><div><ShoppingBasket/><span><strong>Freshly sourced</strong><small>From local markets</small></span></div><div><MapPin/><span><strong>Across Abuja</strong><small>Doorstep delivery</small></span></div><div><Bike/><span><strong>Flexible delivery</strong><small>Same-day or scheduled</small></span></div><button type="button" onClick={onJumpToCameras}><Video/><span><strong>Live shopping</strong><small>Shop with a shopper</small></span></button></div>
    <a className="sr-only" href={`tel:+${whatsappNumber}`}>Call {whatsappDisplay}</a>
  </div></section>;
}
