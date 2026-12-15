import { ArrowRight, Bike, MapPin, MessageCircle, Play, Search, ShoppingBasket, Video } from 'lucide-react';
import heroImg from '../assets/images/hero_abuja_market_1794668231758.jpg';
import { BUSINESS_PHONE_DISPLAY, WHATSAPP_BUSINESS_NUMBER } from '../data/marketData';
import { extractYouTubeId, getYouTubeThumbnailUrl } from '../lib/youtube';
import type { MarketVideo } from '../lib/marketFirestore';

interface Props {
  onOpenBag: () => void;
  onJumpToCatalog: () => void;
  onJumpToCameras: () => void;
  onOpenMarketVideos: () => void;
  availableShoppers: number;
  marketVideos: MarketVideo[];
  isLoadingVideos: boolean;
  whatsappNumber?: string;
  whatsappDisplay?: string;
}

export function MarketHero({ onJumpToCatalog, onJumpToCameras, onOpenMarketVideos, availableShoppers, marketVideos, isLoadingVideos, whatsappNumber = WHATSAPP_BUSINESS_NUMBER, whatsappDisplay = BUSINESS_PHONE_DISPLAY }: Props) {
  const featuredVideo = marketVideos.find(video => extractYouTubeId(video.youtubeId || video.youtubeUrl));
  const videoId = featuredVideo ? extractYouTubeId(featuredVideo.youtubeId || featuredVideo.youtubeUrl) : null;
  return <section id="top" className="mm-hero-section"><div className="mm-shell">
    <button className="mm-hero-search" onClick={()=>{onJumpToCatalog();setTimeout(()=>document.getElementById('catalog-search')?.focus(),450);}}><Search size={19}/><span>What are you shopping for today?</span><ArrowRight size={18}/></button>
    <div className="mm-hero"><div className="mm-hero-photo" style={{backgroundImage:`url(${heroImg})`}}/><div className="mm-hero-copy">
      <span className="mm-kicker"><span/> ABUJA'S LOCAL MARKET, ONLINE</span><h1>Your market.<br/>Your doorstep.</h1><p>See the market on video, choose your foodstuff and get it delivered to your kitchen.</p>
      <div className="mm-hero-actions"><button className="mm-hero-cta" onClick={onJumpToCatalog}>Start shopping <ArrowRight size={19}/></button><button className="mm-hero-video-cta" onClick={onJumpToCameras}><Video size={19}/> Explore live markets</button></div>
      <a href={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={16}/> Order via WhatsApp</a>
    </div></div>
    <section className="mm-video-discovery" aria-labelledby="market-video-discovery-title">
      <div className="mm-video-intro"><span className="mm-video-eyebrow">THE MARKET, WITHOUT THE TRIP</span><h2 id="market-video-discovery-title">See before you shop.</h2><p>Watch real stall checks or connect with a shopper to see what's available.</p></div>
      <div className="mm-video-options">
        <button className="mm-video-option" onClick={onJumpToCameras}><span className="mm-video-option-icon"><Video size={25}/></span><span className="mm-video-option-copy"><strong>Live market calls</strong><small>{availableShoppers > 0 ? `${availableShoppers} active ${availableShoppers === 1 ? 'session' : 'sessions'}` : 'Explore markets & request a check'}</small></span><ArrowRight size={17}/></button>
        <button className="mm-video-option" onClick={onOpenMarketVideos}><span className="mm-video-option-icon mm-video-thumbnail">{videoId && <img src={getYouTubeThumbnailUrl(videoId)} alt="" loading="lazy" onError={event => {event.currentTarget.style.display = 'none';}}/>}<Play size={22}/></span><span className="mm-video-option-copy"><strong>Watch market videos</strong><small>{isLoadingVideos ? 'Explore stall checks' : marketVideos.length ? `${marketVideos.length} recorded ${marketVideos.length === 1 ? 'video' : 'videos'}` : 'Stall walkthroughs & price checks'}</small></span><ArrowRight size={17}/></button>
      </div>
    </section>
    <div className="mm-service-strip mm-service-strip-three"><div><ShoppingBasket/><span><strong>Freshly sourced</strong><small>From local markets</small></span></div><div><MapPin/><span><strong>Across Abuja</strong><small>Doorstep delivery</small></span></div><div><Bike/><span><strong>Flexible delivery</strong><small>Same-day or scheduled</small></span></div></div>
    <a className="sr-only" href={`tel:+${whatsappNumber}`}>Call {whatsappDisplay}</a>
  </div></section>;
}
