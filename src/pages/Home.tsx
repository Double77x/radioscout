import { useEffect, useMemo, useState } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { isRecord } from "@/lib/utils";
import { ChartColumn, Heart, Star, TextAlignStart, Trash2 } from "lucide-react";
import { SEO } from "@/components/Seo";
import { AppShell } from "@/components/scout/AppShell";
import { HomeFilterSummary } from "@/components/scout/HomeFilterSummary";
import { HomeSearchResults } from "@/components/scout/HomeSearchResults";
import { HomeSectionTrigger } from "@/components/scout/HomeSectionTrigger";
import { ListeningStats } from "@/components/radio/ListeningStats";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { BestOfBritish } from "@/components/radio/BestOfBritish";
import { RadioHeader } from "@/components/radio/RadioHeader";
import { SavedStations } from "@/components/radio/SavedStations";
import { StationCard } from "@/components/radio/StationCard";
import { StationListSkeleton } from "@/components/radio/StationSkeleton";
import { Accordion, AccordionContent, AccordionItem } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useIsClient } from "@/hooks/use-is-client";
import { usePersistentString, usePersistentStrings } from "@/hooks/use-persistent-state";
import { togglePlay, usePlayer } from "@/hooks/use-player";
import { useOpenStationDetail } from "@/hooks/use-station-detail";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { isNative } from "@/lib/capacitor";
import { formatListeningTime, formatTags } from "@/lib/radio/format";
import { LANGUAGES_KEY } from "@/lib/radio/languages";
import { COUNTRIES_KEY, displayCountryName } from "@/lib/radio/countries";
import { normalizeMinBitrate, QUALITY_KEY, qualityLabel } from "@/lib/radio/quality";
import {
  useClearHistory,
  useFavourites,
  useHistory,
  useLatestTracks,
  useListeningStats,
  useServerStats,
  useStationSearch,
  useToggleFavourite,
  useTopStations,
} from "@/hooks/use-radio";
import type { Station } from "@/lib/radio/types";

const routeApi = getRouteApi("/");

const HOME_SECTIONS_KEY = "radioscout:home-sections";
const HOME_SECTIONS_DEFAULT = ["saved", "top", "british"];
const HOME_SECTION_IDS = new Set(["saved", "top", "british", "recent", "stats"]);
/** Hoisted: the persisted hook needs a referentially stable fallback. */
const LANGUAGES_FALLBACK: string[] = [];
const COUNTRIES_FALLBACK: string[] = [];
const QUALITY_FALLBACK = "0";
/** Quiet period before typed search text drives a directory query. */
const SEARCH_DEBOUNCE_MS = 200;

export default function HomePage() {
  const { q = "", tag = "all" } = routeApi.useSearch();
  const isClient = useIsClient();
  const openDetail = useOpenStationDetail();
  const [openSections, setOpenSections] = usePersistentStrings(HOME_SECTIONS_KEY, HOME_SECTIONS_DEFAULT);
  const visibleSections = openSections.filter((id) => HOME_SECTION_IDS.has(id));
  const [languages] = usePersistentStrings(LANGUAGES_KEY, LANGUAGES_FALLBACK);
  const [countries] = usePersistentStrings(COUNTRIES_KEY, COUNTRIES_FALLBACK);
  const [quality] = usePersistentString(QUALITY_KEY, QUALITY_FALLBACK);
  const minBitrate = normalizeMinBitrate(quality);
  const languageLabel = languages.length > 0 ? formatTags(languages.join(",")) : "";
  const countryLabel = countries.map((name) => displayCountryName(name)).join(", ");
  const qualitySetting = minBitrate > 0 ? qualityLabel(minBitrate) : "";
  const top = useTopStations("votes", languages, minBitrate, countries);
  // Typed search settles before it fetches: the URL still updates per
  // keystroke (shareable mid-word, cursor logic in RadioHeader untouched),
  // but a burst of keystrokes costs one directory round-trip, not one per
  // key. The hook returns the initial value immediately, so a direct
  // `/?q=` load searches at once; genre tags are discrete clicks and stay
  // immediate. Matches RadioHeader's hydration gate: the prerender has no
  // search state, so a direct load renders home sections until the client
  // takes over instead of mismatching the results branch (React #418).
  const debouncedQuery = useDebouncedValue(q.trim(), SEARCH_DEBOUNCE_MS);
  const filtering = isClient && (debouncedQuery !== "" || tag !== "all");
  const search = useStationSearch(
    {
      name: debouncedQuery || undefined,
      tag: tag === "all" ? undefined : tag,
      limit: 50,
      languages,
      countries,
      minBitrate: minBitrate || undefined,
    },
    filtering,
  );
  const favourites = useFavourites();
  const history = useHistory();
  const listening = useListeningStats();
  const stats = useServerStats();
  const toggleFavourite = useToggleFavourite();
  const clearHistory = useClearHistory();
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const player = usePlayer();

  const favouriteIds = useMemo(() => new Set(favourites.data.map((row) => row.stationuuid)), [favourites.data]);

  // Song line on Recently-played rows: desktop web only. Phones and the APK
  // never load it (one indexed read saved, no extra row height), and the
  // title rides the meta line after the vote count instead of wrapping.
  const showTrackLines = !isNative() && (globalThis.matchMedia?.("(min-width: 1024px)").matches ?? false);
  const historyUuids = useMemo(
    () => (showTrackLines ? history.data.map((row) => row.stationuuid) : []),
    [history.data, showTrackLines],
  );
  const latestTracks = useLatestTracks(historyUuids);

  // Cross-component signal from the command palette (`open-home-section`):
  // expand the section, then scroll it into view once the accordion paints.
  // A window event (not props) because the palette lives outside Home.
  useEffect(() => {
    const onOpenSection = (event: Event) => {
      const detail: unknown = event instanceof CustomEvent ? event.detail : undefined;
      const section = isRecord(detail) ? detail.section : undefined;
      if (typeof section !== "string" || !HOME_SECTION_IDS.has(section)) return;
      if (!openSections.includes(section)) setOpenSections([...openSections, section]);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          document.querySelector(`#home-section-${section}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      });
    };
    globalThis.addEventListener("open-home-section", onOpenSection);
    return () => {
      globalThis.removeEventListener("open-home-section", onOpenSection);
    };
  }, [openSections, setOpenSections]);

  const renderRow = (station: Station, key?: string, trackTitle?: string) => (
    <StationCard
      key={key ?? station.stationuuid}
      station={station}
      playing={player.station?.stationuuid === station.stationuuid && player.status === "playing"}
      favourited={favouriteIds.has(station.stationuuid)}
      trackTitle={trackTitle}
      onPlay={togglePlay}
      onToggleFavourite={(item) => {
        toggleFavourite.mutate(item);
      }}
      onOpenDetail={openDetail}
    />
  );

  return (
    <AppShell>
      <SEO
        title='RadioScout — free worldwide radio'
        description='RadioScout is a free worldwide radio player — top stations, genre search, favourites and history, on the web and Android.'
        keywords={["radio", "internet radio", "radio-browser", "free radio", "music", "pwa"]}
      />
      <main className='flex-1 pb-6'>
        <RadioHeader query={q} genre={tag} totalStations={stats.data?.stations} saved={favourites.data.length} />

        {filtering ? (
          <HomeSearchResults
            stations={search.data}
            languageLabel={languageLabel}
            countryLabel={countryLabel}
            renderRow={renderRow}
          />
        ) : (
          <>
            <Accordion multiple value={visibleSections} onValueChange={setOpenSections} className='px-4'>
              <AccordionItem value='saved' id='home-section-saved' className='border-0'>
                <HomeSectionTrigger
                  icon={<Star className='size-5' />}
                  tone='bg-scout-butter text-scout-coal'
                  title='Saved'
                  badge={
                    favourites.data.length > 0 ? <Badge variant='secondary'>{favourites.data.length}</Badge> : undefined
                  }
                />
                <AccordionContent>
                  <SavedStations />
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value='top' id='home-section-top' className='border-0'>
                <HomeSectionTrigger
                  icon={<Heart className='size-5' />}
                  tone='bg-scout-blush text-scout-coal'
                  title='Most loved'
                  badge={top.data ? <Badge variant='secondary'>{top.data.length}</Badge> : undefined}
                  detail={
                    <HomeFilterSummary
                      languageLabel={languageLabel}
                      countries={countries}
                      qualitySetting={qualitySetting}
                    />
                  }
                />
                <AccordionContent aria-busy={!top.data && !top.isError}>
                  {top.data ? (
                    <ul className='flex flex-col gap-2'>{top.data.map((station) => renderRow(station))}</ul>
                  ) : top.isError ? (
                    <p role='alert' className='text-sm text-muted-foreground'>
                      Couldn't reach the station directory. Check your connection and try again.
                    </p>
                  ) : (
                    <StationListSkeleton />
                  )}
                </AccordionContent>
              </AccordionItem>

              <BestOfBritish renderRow={renderRow} />

              {history.data.length > 0 ? (
                <AccordionItem value='recent' id='home-section-recent' className='border-0'>
                  <HomeSectionTrigger
                    icon={<TextAlignStart className='size-5' />}
                    tone='bg-scout-sky text-scout-coal'
                    title='Recently played'
                    badge={<Badge variant='secondary'>{Math.min(history.data.length, 10)}</Badge>}
                  />
                  <AccordionContent>
                    <ul className='flex flex-col gap-2'>
                      {history.data
                        .slice(0, 10)
                        .map((row) =>
                          renderRow(
                            row.snapshot,
                            `${row.id}-${row.played_at}`,
                            latestTracks.data?.get(row.stationuuid)?.title,
                          ),
                        )}
                    </ul>
                    <div className='mt-4 flex justify-center'>
                      <Button
                        type='button'
                        variant='ghost'
                        size='sm'
                        onClick={() => {
                          setConfirmClearHistory(true);
                        }}
                        className='min-w-36 rounded-full bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground'>
                        <Trash2 aria-hidden='true' />
                        Clear history
                      </Button>
                    </div>
                    <ConfirmDialog
                      open={confirmClearHistory}
                      onOpenChange={setConfirmClearHistory}
                      title='Clear history?'
                      description='This erases your recently played list and song history. Saved stations and listening stats stay put.'
                      confirmLabel='Clear'
                      pending={clearHistory.isPending}
                      onConfirm={() => {
                        clearHistory.mutate();
                        setConfirmClearHistory(false);
                      }}
                    />
                  </AccordionContent>
                </AccordionItem>
              ) : null}

              {listening.data.totalSeconds > 0 ? (
                <AccordionItem value='stats' id='home-section-stats' className='border-0'>
                  <HomeSectionTrigger
                    icon={<ChartColumn className='size-5' />}
                    tone='bg-scout-mint text-scout-coal'
                    title='Listening'
                    detail={
                      <span className='truncate text-xs font-medium text-muted-foreground'>
                        {formatListeningTime(listening.data.totalSeconds)}
                      </span>
                    }
                  />
                  <AccordionContent>
                    <ListeningStats />
                  </AccordionContent>
                </AccordionItem>
              ) : null}
            </Accordion>
          </>
        )}
      </main>
    </AppShell>
  );
}
