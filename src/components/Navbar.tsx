import { useEffect, useState } from 'react';
import { House, LayoutGrid, Video, ShoppingBag, UserRound, Menu, X, MapPin, ChevronDown, ShoppingCart, Search } from 'lucide-react';
import type { User } from '../lib/auth';
import { ABUJA_DISTRICTS } from '../data/marketData';

export type AppView = 'storefront' | 'videos' | 'tracking' | 'customer' | 'admin';
interface Props { bagCount: number; onOpenBag: () => void; activeView: AppView; onNavigateView: (view: AppView, sectionId?: string) => void; user: User | null; onOpenLogin: () => void; selectedDistrictId: string; onSelectDistrict: (id: string) => void }
export function Navbar({ bagCount, onOpenBag, activeView, onNavigateView, user, onOpenLogin, selectedDistrictId, onSelectDistrict }: Props) {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState('top');
  useEffect(() => { if (activeView !== 'storefront') return; const observer = new IntersectionObserver(entries => { entries.forEach(e => { if (e.isIntersecting) setSection(e.target.id); }); }, { rootMargin: '-15% 0px -65% 0px' }); ['top','catalog','cameras'].forEach(id => { const el = document.getElementById(id); if(el) observer.observe(el); }); return () => observer.disconnect(); }, [activeView]);
  useEffect(() => { const key = (e: KeyboardEvent) => { if(e.key === 'Escape') setOpen(false); }; window.addEventListener('keydown',key); return () => window.removeEventListener('keydown',key); }, []);
  const go = (view: AppView, id?: string) => { if(id) setSection(id); onNavigateView(view,id); setOpen(false); };
  const account = () => { setOpen(false); if(user) go('customer'); else onOpenLogin(); };
  const nav = [{ label:'Home', icon:House, id:'top' }, { label:'Shop',icon:LayoutGrid,id:'catalog' }, { label:'Markets',icon:Video,id:'cameras' }];
  return <>
    <header className="mm-header">
      <div className="mm-header-inner">
        <button className="mm-brand" onClick={() => go('storefront','top')} aria-label="MarketMadeEasyAbj home"><span className="mm-brand-icon"><ShoppingCart size={22}/></span><span><strong>MarketMade<span>Easy</span>Abj</strong><small>Shop Smart. Buy Easy. Live Better.</small></span></button>
        <label className="mm-location"><MapPin size={18}/><span><small>Deliver to</small><select aria-label="Delivery district" value={selectedDistrictId} onChange={e=>onSelectDistrict(e.target.value)}>{ABUJA_DISTRICTS.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></span><ChevronDown size={14}/></label>
        <nav className="mm-desktop-nav" aria-label="Main navigation">{nav.map(n=><button key={n.id} className={activeView==='storefront'&&section===n.id?'active':''} onClick={()=>go('storefront',n.id)}>{n.label}</button>)}<button onClick={()=>go('storefront','coverage')}>Delivery</button><button onClick={()=>go('tracking')}>Track order</button></nav>
        <div className="mm-header-actions"><button aria-label="Search groceries" className="mm-search-nav" onClick={()=>{go('storefront','catalog');setTimeout(()=>document.getElementById('catalog-search')?.focus(),450);}}><Search size={20}/></button><button aria-label="Account" className="mm-account-nav" onClick={account}><UserRound size={21}/></button><button aria-label={`My list, ${bagCount} items`} className="mm-bag" onClick={onOpenBag}><ShoppingBag size={22}/>{bagCount>0&&<b>{bagCount}</b>}</button><button aria-label="More navigation" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?<X size={22}/>:<Menu size={22}/>}</button></div>
      </div>
      {open&&<nav className="mm-menu" aria-label="More options"><button onClick={()=>go('tracking')}>Track order</button><button onClick={()=>go('videos')}>Market videos & stall checks</button><button onClick={()=>go('storefront','coverage')}>Coverage & fees</button><button onClick={()=>go('customer')}>Customer dashboard</button><button onClick={()=>go('admin')}>Admin dashboard</button><button onClick={account}>{user?'My account':'Sign in'}</button></nav>}
    </header>
    {open&&<div className="mm-menu-backdrop" onClick={()=>setOpen(false)} aria-hidden="true"/>}
    <nav className="mm-bottom-nav" aria-label="Mobile navigation">{nav.map(({id,label,icon:Icon})=><button key={id} className={activeView==='storefront'&&section===id?'active':''} onClick={()=>go('storefront',id)}><Icon size={21}/><span>{label}</span></button>)}<button onClick={onOpenBag}><span className="mm-bottom-bag"><ShoppingBag size={21}/>{bagCount>0&&<b>{bagCount}</b>}</span><span>My list</span></button><button className={activeView==='customer'?'active':''} onClick={account}><UserRound size={21}/><span>Account</span></button></nav>
  </>;
}
