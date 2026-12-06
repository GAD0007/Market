import { useMemo, useState } from 'react';
import { ArrowLeft, ExternalLink, Film, MapPin, ShoppingBasket } from 'lucide-react';
import { ABUJA_MARKET_HUBS } from '../data/marketData';
import { MarketVideo } from '../lib/marketFirestore';
import { getYouTubeEmbedUrl, isYouTubeShortUrl } from '../lib/youtube';

interface MarketVideosPageProps {
  videos: MarketVideo[];
  isLoading?: boolean;
  onBackToMarkets: () => void;
  onBrowseCatalog: () => void;
}

export function MarketVideosPage({
  videos,
  isLoading = false,
  onBackToMarkets,
  onBrowseCatalog,
}: MarketVideosPageProps) {
  const [selectedMarketId, setSelectedMarketId] = useState<string>('all');

  const countsByMarket = useMemo(() => {
    const map: Record<string, number> = {};
    for (const v of videos) {
      map[v.marketId] = (map[v.marketId] || 0) + 1;
    }
    return map;
  }, [videos]);

  const marketsToDisplay = useMemo(() => {
    if (selectedMarketId !== 'all') {
      return ABUJA_MARKET_HUBS.filter((hub) => hub.id === selectedMarketId);
    }
    const hubsWithVideos = ABUJA_MARKET_HUBS.filter((hub) => (countsByMarket[hub.id] || 0) > 0);
    return hubsWithVideos.length > 0 ? hubsWithVideos : ABUJA_MARKET_HUBS;
  }, [selectedMarketId, countsByMarket]);

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToMarkets}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-[#E7E0D3] bg-white px-4 text-sm font-bold text-[#19251C] transition hover:border-[#075C25]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Live Markets
        </button>

        <button
          type="button"
          onClick={onBrowseCatalog}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#075C25] px-5 text-sm font-extrabold text-white transition hover:bg-[#F59E0B]"
        >
          <ShoppingBasket className="h-4 w-4" aria-hidden="true" />
          Shop Market Catalog
        </button>
      </div>

      <div className="mt-6 border-b border-[#F1EADF] pb-6">
        <span className="inline-flex items-center gap-2 rounded-full border border-[#F1EADF] bg-[#F9F8F3] px-3.5 py-1.5 text-xs font-bold text-[#19251C]">
          <Film className="h-3.5 w-3.5 text-[#DC2626]" aria-hidden="true" />
          Stall Check Videos <span className="font-medium text-[#57534E]">· Abuja FCT</span>
        </span>
        <h1 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-[#19251C] sm:text-4xl">
          Abuja Market &amp; Stall Check Videos
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#57534E] sm:text-base">
          Watch recent stall walkthroughs, produce checks, and price updates recorded across our
          partner Abuja markets before placing your basket.
        </p>
      </div>

      {/* Market filter pills */}
      <div
        role="tablist"
        aria-label="Filter videos by Abuja market"
        className="mt-6 flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedMarketId === 'all'}
          onClick={() => setSelectedMarketId('all')}
          className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold transition ${
            selectedMarketId === 'all'
              ? 'bg-[#075C25] text-white'
              : 'border border-[#E7E0D3] bg-white text-[#19251C] hover:border-[#075C25]'
          }`}
        >
          All Markets ({videos.length})
        </button>
        {ABUJA_MARKET_HUBS.map((hub) => {
          const count = countsByMarket[hub.id] || 0;
          const active = selectedMarketId === hub.id;
          return (
            <button
              key={hub.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedMarketId(hub.id)}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold transition ${
                active
                  ? 'bg-[#075C25] text-white'
                  : 'border border-[#E7E0D3] bg-white text-[#19251C] hover:border-[#075C25]'
              }`}
            >
              {hub.name} ({count})
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="overflow-hidden rounded-3xl border border-[#F1EADF] bg-white p-4"
            >
              <div className="aspect-video w-full animate-pulse rounded-2xl bg-[#F1EADF]" />
              <div className="mt-4 h-5 w-2/3 animate-pulse rounded bg-[#F1EADF]" />
              <div className="mt-2 h-4 w-1/2 animate-pulse rounded bg-[#F1EADF]" />
            </div>
          ))}
        </div>
      ) : videos.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-[#F1EADF] bg-[#F9F8F3] p-8 text-center sm:p-12">
          <Film className="mx-auto h-10 w-10 text-[#075C25]" aria-hidden="true" />
          <h2 className="mt-4 font-display text-xl font-extrabold text-[#19251C]">
            No stall check videos published yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#57534E]">
            Our shoppers will publish fresh market stall walkthroughs here soon. You can still
            browse the catalog or check live shopper camera sessions.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={onBackToMarkets}
              className="min-h-[44px] rounded-full bg-[#075C25] px-6 text-sm font-bold text-white transition hover:bg-[#03421C]"
            >
              Back to Live Markets
            </button>
            <button
              type="button"
              onClick={onBrowseCatalog}
              className="min-h-[44px] rounded-full border border-[#E7E0D3] bg-white px-6 text-sm font-bold text-[#19251C] transition hover:border-[#075C25]"
            >
              Browse Market Catalog
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-8 space-y-10">
          {marketsToDisplay.map((hub) => {
            const marketVideos = videos.filter((v) => v.marketId === hub.id);

            return (
              <div key={hub.id} className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#F1EADF] pb-3">
                  <div>
                    <h2 className="font-display text-xl font-extrabold text-[#19251C] sm:text-2xl">
                      {hub.name}
                    </h2>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#57534E] sm:text-sm">
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {hub.areaLabel} · {hub.specialty}
                      </span>
                    </p>
                  </div>
                  <span className="rounded-full bg-[#EAF4E8] px-3 py-1 font-sans text-xs font-bold text-[#19251C]">
                    {marketVideos.length} {marketVideos.length === 1 ? 'video' : 'videos'}
                  </span>
                </div>

                {marketVideos.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#E7E0D3] bg-[#F9F8F3] p-6 text-sm text-[#57534E]">
                    No videos uploaded for {hub.name} yet. Check another market tab or view All
                    Markets.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    {marketVideos.map((video) => {
                      const isShort = isYouTubeShortUrl(video.youtubeUrl);
                      return (
                        <article
                          key={video.id}
                          className="flex flex-col overflow-hidden rounded-3xl border border-[#F1EADF] bg-white shadow-[0_14px_34px_-24px_rgba(28,25,23,0.35)]"
                        >
                          <div className="bg-[#03421C] p-2 sm:p-3">
                            <div
                              className={
                                isShort
                                  ? 'mx-auto aspect-[9/16] max-h-[420px] w-full max-w-[260px] overflow-hidden rounded-2xl bg-black'
                                  : 'aspect-video w-full overflow-hidden rounded-2xl bg-black'
                              }
                            >
                              <iframe
                                src={getYouTubeEmbedUrl(video.youtubeId)}
                                title={video.title}
                                loading="lazy"
                                className="h-full w-full border-0"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                referrerPolicy="strict-origin-when-cross-origin"
                                allowFullScreen
                              />
                            </div>
                          </div>

                          <div className="flex flex-1 flex-col justify-between gap-3 p-5">
                            <div>
                              <span className="inline-block rounded-full bg-[#EAF4E8] px-2.5 py-1 text-[11px] font-bold text-[#92400E]">
                                {video.marketName}
                              </span>
                              <h3 className="mt-2 font-display text-lg font-extrabold leading-snug text-[#19251C]">
                                {video.title}
                              </h3>
                              {video.description && (
                                <p className="mt-1.5 text-sm leading-relaxed text-[#57534E]">
                                  {video.description}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center justify-between border-t border-[#F1EADF] pt-3 text-xs">
                              <span className="font-sans text-[#78716C]">
                                {isShort ? 'YouTube Short' : 'YouTube Video'}
                              </span>
                              <a
                                href={video.youtubeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-bold text-[#19251C] hover:text-[#075C25]"
                              >
                                Open on YouTube
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              </a>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
