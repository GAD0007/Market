import { FormEvent, useEffect, useMemo, useState } from 'react';
import { LayoutGrid, Minus, Plus, Search, ShoppingBasket, X, ArrowRight } from 'lucide-react';
import grainsImg from '../assets/images/cat_grains_staples_1794668232030.jpg';
import produceImg from '../assets/images/cat_fresh_produce_1794668232819.jpg';
import meatImg from '../assets/images/cat_proteins_meat_1794668233726.jpg';
import oilsImg from '../assets/images/cat_oils_spices_1794668234252.jpg';
import {
  MARKET_CATEGORIES,
  MARKET_PRODUCTS,
  MarketCategory,
  MarketProduct,
  formatNaira,
} from '../data/marketData';

export interface CustomMarketItem {
  id: string;
  name: string;
  unit: string;
  estimatedPriceNgn: number;
  quantity: number;
  details?: string;
}

interface MarketCatalogProps {
  products?: MarketProduct[];
  quantities: Record<string, number>;
  onUpdateQuantity: (productId: string, delta: number) => void;
  onAddCustomItem: (item: Omit<CustomMarketItem, 'id' | 'quantity'>) => void;
  customItemsCount: number;
  onOpenBag: () => void;
}

const CATEGORY_IMAGES: Partial<Record<MarketCategory, string>> = {
  'Grains & Staples': grainsImg,
  'Fresh Produce': produceImg,
  'Proteins & Meat': meatImg,
  'Oils & Spices': oilsImg,
};

const FOCUS =
  'focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#1C1917]';

export function MarketCatalog({
  products = MARKET_PRODUCTS,
  quantities,
  onUpdateQuantity,
  onAddCustomItem,
  customItemsCount,
  onOpenBag,
}: MarketCatalogProps) {
  const [selectedProduct, setSelectedProduct] = useState<MarketProduct | null>(null);
  useEffect(() => {
    if (!selectedProduct) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelectedProduct(null); };
    window.addEventListener('keydown', onKey);
    document.querySelector<HTMLElement>('.mm-detail-close')?.focus();
    return () => { window.removeEventListener('keydown', onKey); previous?.focus(); };
  }, [selectedProduct]);
  const [selectedCategory, setSelectedCategory] = useState<MarketCategory>('All Items');
  const [searchQuery, setSearchQuery] = useState('');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [customName, setCustomName] = useState('');
  const [customUnit, setCustomUnit] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customDetails, setCustomDetails] = useState('');
  const [customAddedFeedback, setCustomAddedFeedback] = useState(false);

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return products.filter((item) => {
      const matchesCategory =
        selectedCategory === 'All Items' || item.category === selectedCategory;
      const matchesSearch =
        !query ||
        item.name.toLowerCase().includes(query) ||
        item.note.toLowerCase().includes(query) ||
        item.marketSource.toLowerCase().includes(query);
      return matchesCategory && matchesSearch;
    });
  }, [products, selectedCategory, searchQuery]);

  function handleCustomSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedName = customName.trim();
    if (!trimmedName) return;

    onAddCustomItem({
      name: trimmedName,
      unit: customUnit.trim() || '1 Market Unit',
      estimatedPriceNgn: Number(customPrice.replace(/[^0-9]/g, '')) || 0,
      details: customDetails.trim() || undefined,
    });
    setCustomName('');
    setCustomUnit('');
    setCustomPrice('');
    setCustomDetails('');
    setCustomAddedFeedback(true);
    setTimeout(() => setCustomAddedFeedback(false), 2500);
  }

  const field =
    'mt-1 w-full rounded-xl border border-[#E7E0D3] bg-white px-3.5 py-2.5 text-sm text-[#19251C] placeholder:text-[#A8A29E] focus:border-[#075C25] focus:outline-none';

  return (
    <section id="catalog" className="mm-catalog border-b border-[#F1EADF] bg-white text-[#19251C]">
      <div className="mm-shell mm-catalog-inner">
        <div className="mm-section-head">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#075C25]">
            THE MARKET CATALOGUE
          </p>
          <h2 className="mt-2 font-display text-[clamp(1.9rem,4.5vw,2.75rem)] font-extrabold leading-[1.08] tracking-tight [text-wrap:balance]">
            Market essentials
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-[#57534E]">
            Fresh finds from Abuja’s local markets. Shop by category or search for what you need.
          </p>
        </div>

        <div className="mm-catalog-search relative w-full">
          <label htmlFor="catalog-search" className="sr-only">
            Search foodstuffs
          </label>
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]"
            aria-hidden="true"
          />
          <input
            id="catalog-search"
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search rice, beans, tomatoes…"
            className="w-full rounded-full border border-[#E7E0D3] bg-[#F9F8F3] py-3 pl-11 pr-4 text-sm placeholder:text-[#78716C] focus:border-[#075C25] focus:bg-white focus:outline-none"
          />
        </div>

        <div
          role="group"
          aria-label="Filter by category"
          className="mm-categories"
        >
          {MARKET_CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            const categoryImage = CATEGORY_IMAGES[category];
            return (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                aria-pressed={active}
                className={`mm-category ${FOCUS} ${
                  active
                    ? 'is-active'
                    : ''
                }`}
              >
                {categoryImage ? (
                  <img src={categoryImage} alt="" className="mm-category-photo" />
                ) : (
                  <span className="mm-category-all">
                    <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                  </span>
                )}
                {category}
              </button>
            );
          })}
        </div>

        {filteredProducts.length > 0 ? (
          <ul className="mm-products">
            {filteredProducts.map((product: MarketProduct) => {
              const quantity = quantities[product.id] || 0;
              const inBag = quantity > 0;


              return (
                <li
                  key={product.id}
                  className={`mm-product ${
                    inBag
                      ? 'in-list'
                      : ''
                  }`}
                >
                  <button type="button" className="mm-product-image" onClick={()=>setSelectedProduct(product)} aria-label={`View ${product.name} details`}>
                    {!failedImages[product.id] ? (
                      <img
                        src={product.image}
                        alt={`${product.name}, ${product.unit}`}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() => {
                          setFailedImages((current) => ({ ...current, [product.id]: true }));
                        }}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-[#78716C]">
                        <ShoppingBasket className="h-6 w-6" aria-hidden="true" />
                        <span>Photo coming soon</span>
                      </div>
                    )}
                  </button>
                  <div className="mm-product-body">
                    <button type="button" className="mm-product-title" onClick={()=>setSelectedProduct(product)}>{product.name}</button>
                    <p className="mm-unit">{product.unit}</p>
                    <p className="mm-source">{product.marketSource}</p>
                    <div className="mm-product-bottom">
                      <span className="mm-price">
                        {formatNaira(product.priceNgn)}
                      </span>
                      {inBag ? (
                        <div className="mm-stepper">
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(product.id, -1)}
                            aria-label={`Remove one ${product.name}`}
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 transition hover:bg-white/25 active:scale-95 sm:h-10 sm:w-10 ${FOCUS}`}
                          >
                            <Minus className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={2.5} aria-hidden="true" />
                          </button>
                          <span
                            className="min-w-[24px] text-center font-sans text-xs font-bold tabular-nums sm:min-w-[28px] sm:text-sm"
                            aria-live="polite"
                          >
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(product.id, 1)}
                            aria-label={`Add one more ${product.name}`}
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#075C25] text-[#19251C] transition hover:brightness-95 active:scale-95 sm:h-10 sm:w-10 ${FOCUS}`}
                          >
                            <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={2.5} aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(product.id, 1)}
                          aria-label={`Add ${product.name} to Market Bag`}
                          className={`mm-add ${FOCUS}`}
                        >
                          <Plus className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />

                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="mt-8 rounded-2xl border border-dashed border-[#E7E0D3] bg-[#F9F8F3] px-6 py-12 text-center">
            <p className="font-display text-lg font-bold">Nothing matches “{searchQuery}”</p>
            <p className="mt-1 text-sm text-[#57534E]">
              Try another word, or add it as a custom item below.
            </p>
          </div>
        )}

        <form
          onSubmit={handleCustomSubmit}
          className="mm-custom-list"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="font-display text-xl font-extrabold">Your list. We’ll handle the market.</h3>
              <p className="mt-1 text-sm text-[#57534E]">
                Add any specific foodstuff, vegetable, or bulk vendor item (e.g. Ugu leaves, Egusi,
                stockfish) to your basket.
              </p>
            </div>
            {customItemsCount > 0 && (
              <button
                type="button"
                onClick={onOpenBag}
                className="shrink-0 text-xs font-bold text-[#075C25] underline underline-offset-4"
              >
                View {customItemsCount} custom item{customItemsCount > 1 ? 's' : ''} in bag
              </button>
            )}
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label htmlFor="custom-item-name" className="block text-xs font-bold text-[#57534E]">
                Item Name
              </label>
              <input
                id="custom-item-name"
                required
                type="text"
                value={customName}
                onChange={(event) => setCustomName(event.target.value)}
                placeholder="e.g. Ground Egusi or Fresh Ugu Leaves"
                className={field}
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="custom-item-unit" className="block text-xs font-bold text-[#57534E]">
                Quantity / Measure
              </label>
              <input
                id="custom-item-unit"
                type="text"
                value={customUnit}
                onChange={(event) => setCustomUnit(event.target.value)}
                placeholder="e.g. 2 Mudus / 3 Bunches"
                className={field}
              />
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="custom-item-price" className="block text-xs font-bold text-[#57534E]">
                Est. Budget (₦)
              </label>
              <input
                id="custom-item-price"
                type="text"
                inputMode="numeric"
                value={customPrice}
                onChange={(event) => setCustomPrice(event.target.value)}
                placeholder="e.g. 3500"
                className={`${field} font-sans tabular-nums`}
              />
            </div>
            {/* Details / description — full width row */}
            <div className="sm:col-span-12">
              <label htmlFor="custom-item-details" className="block text-xs font-bold text-[#57534E]">
                Describe what you want{' '}
                <span className="font-medium text-[#A8A29E]">(optional)</span>
              </label>
              <textarea
                id="custom-item-details"
                rows={3}
                maxLength={300}
                value={customDetails}
                onChange={(event) => setCustomDetails(event.target.value)}
                placeholder="e.g. 2 big bunches of fresh Ugu, not wilted. Ground Egusi, coarse not fine, about 3 Mudus. Stockfish: medium head pieces, well dried."
                className="mt-1 w-full resize-none rounded-xl border border-[#E7E0D3] bg-white px-3.5 py-2.5 text-sm text-[#19251C] placeholder:text-[#A8A29E] focus:border-[#075C25] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-[#A8A29E]">
                Size, quality, brand, quantity or anything else the vendor should know.
              </p>
            </div>

            <div className="sm:col-span-12">
              <button
                type="submit"
                className={`inline-flex min-h-[46px] w-full items-center justify-center rounded-full bg-[#075C25] px-4 text-sm font-extrabold text-white transition hover:bg-[#03421C] active:scale-[0.97] sm:w-auto sm:px-8 ${FOCUS}`}
              >
                Add Custom Item
              </button>
            </div>
          </div>
          {customAddedFeedback && (
            <p role="status" className="mt-3 text-sm font-bold text-[#15803D]">
              Added to your list.
            </p>
          )}
        </form>
      </div>
    {selectedProduct && <div className="mm-detail-overlay" onClick={()=>setSelectedProduct(null)}><section className="mm-detail" role="dialog" aria-modal="true" aria-label={selectedProduct.name} onClick={e=>e.stopPropagation()}><button className="mm-detail-close" onClick={()=>setSelectedProduct(null)} aria-label="Close product details"><X size={23}/></button><img src={selectedProduct.image} alt={selectedProduct.name}/><div className="mm-detail-content"><p className="mm-unit">{selectedProduct.category} · {selectedProduct.marketSource}</p><h2>{selectedProduct.name}</h2><p>{selectedProduct.unit}</p><strong className="mm-price">{formatNaira(selectedProduct.priceNgn)}</strong><p>{selectedProduct.note}</p><button className="mm-primary" onClick={()=>{onUpdateQuantity(selectedProduct.id,1);setSelectedProduct(null);}}>Add to my list <ArrowRight size={18}/></button></div></section></div>}
    </section>
  );
}
