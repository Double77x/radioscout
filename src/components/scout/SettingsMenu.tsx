import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { version as appVersion } from "../../../package.json";
import { Monitor, Moon, Settings as SettingsIcon, Sun } from "lucide-react";
import { useTheme } from "@/lib/theme";
import type { Flavor } from "@/lib/theme";
import { Logo } from "@/components/Logo";
import { RadioDataSection } from "@/components/scout/RadioDataSection";
import { SettingsSection } from "@/components/scout/SettingsSection";
import { LanguagePicker } from "@/components/radio/LanguagePicker";
import { LocationPicker } from "@/components/radio/LocationPicker";
import { NormalizeSwitch } from "@/components/radio/NormalizeSwitch";
import { CarRefreshSwitch } from "@/components/radio/CarRefreshSwitch";
import { AutoplaySwitch } from "@/components/radio/AutoplaySwitch";
import { TitlesSwitch } from "@/components/radio/TitlesSwitch";
import { SpectrumSwitch } from "@/components/radio/SpectrumSwitch";
import { QualityPicker } from "@/components/radio/QualityPicker";
import { SleepTimerPicker } from "@/components/radio/SleepTimerPicker";
import { useSleepCountdown } from "@/hooks/use-sleep-countdown";
import { useMediaQuery } from "@/hooks/use-media-query";
import { usePersistentString, usePersistentStrings } from "@/hooks/use-persistent-state";
import { LANGUAGES_KEY } from "@/lib/radio/languages";
import { COUNTRIES_KEY, displayCountryName } from "@/lib/radio/countries";
import { NORMALIZE_KEY, normalizeEnabled } from "@/lib/radio/normalize";
import { isNative } from "@/lib/capacitor";
import { registerBackHandler } from "@/lib/native-back";
import { normalizeMinBitrate, QUALITY_KEY, qualityLabel } from "@/lib/radio/quality";
import { SPECTRUM_WIDE_QUERY } from "@/lib/radio/visualiser";
import { Accordion } from "@/components/ui/accordion";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";

const THEME_OPTIONS = [
  { id: "system", label: "System", Icon: Monitor },
  { id: "light", label: "Light", Icon: Sun },
  { id: "dark", label: "Dark", Icon: Moon },
] as const;

/**
 * Flavour swatches (signature dark-mode primary per theme — illustrative,
 * not the computed token). Five across fits the flyout; names truncate
 * instead of wrapping on narrow screens.
 */
const FLAVOR_OPTIONS: readonly { id: Flavor; label: string; dot: string }[] = [
  { id: "default", label: "Default", dot: "#8adca6" },
  { id: "gruvbox", label: "Gruvbox", dot: "#b8bb26" },
  { id: "nord", label: "Nord", dot: "#88c0d0" },
  { id: "sunset", label: "Sunset", dot: "#ff7e5f" },
  { id: "catppuccin", label: "Catppuccin", dot: "#cba6f7" },
];

/** Stable fallbacks for the persisted hooks (referential stability matters). */
const WORLDWIDE_FALLBACK: string[] = [];
const ANY_QUALITY_FALLBACK = "0";
const LEVEL_OFF_FALLBACK = "0";

/** Settings flyout: radio data plus style, one scroll view, no tabs. */
export function SettingsMenu({ variant = "tab" }: { variant?: "tab" | "logo" }) {
  const [open, setOpen] = useState(false);
  // Mirrors `open` for the back handler, which lives in a mount-once effect
  // and must not re-subscribe on every open/close.
  const openRef = useRef(false);
  // Cross-component signal from the command palette (`open-settings`):
  // open the flyout from anywhere. A window event (not props) because the
  // palette lives outside the shell that owns this menu. The same effect owns
  // the hardware-back claim: while the flyout is open it closes it instead of
  // letting the shell navigate or exit.
  useEffect(() => {
    const onOpenSettings = (): void => {
      openRef.current = true;
      setOpen(true);
    };
    globalThis.addEventListener("open-settings", onOpenSettings);
    const releaseBack = registerBackHandler(() => {
      if (!openRef.current) return false;
      openRef.current = false;
      setOpen(false);
      return true;
    });
    return () => {
      globalThis.removeEventListener("open-settings", onOpenSettings);
      releaseBack();
    };
  }, []);
  const { theme, setTheme, resolvedTheme, flavor, setFlavor } = useTheme();
  // Tab variant: anchor the flyout to the whole nav bar (screen-centred) and
  // open upward — the cog sits right of centre, so trigger-anchoring skews right.
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [navAnchor, setNavAnchor] = useState<HTMLElement | null>(null);
  // Accordion trigger summaries — the collapsed flyout still shows active filters.
  const [languages] = usePersistentStrings(LANGUAGES_KEY, WORLDWIDE_FALLBACK);
  const [countries] = usePersistentStrings(COUNTRIES_KEY, WORLDWIDE_FALLBACK);
  const [quality] = usePersistentString(QUALITY_KEY, ANY_QUALITY_FALLBACK);
  const [normalize] = usePersistentString(NORMALIZE_KEY, LEVEL_OFF_FALLBACK);
  // The spectrum card is gated here, at the wrapper: gating the switch alone
  // would leave its bordered card empty below laptop width.
  const spectrumWide = useMediaQuery(SPECTRUM_WIDE_QUERY);
  const sleepCountdown = useSleepCountdown();
  const audioSummary = `${normalizeEnabled(normalize) ? "On" : "Off"}${sleepCountdown ? ` · Sleep ${sleepCountdown}` : ""}`;
  const languageSummary =
    languages.length === 0
      ? "Worldwide"
      : languages.length === 1
        ? (languages[0] ?? "")
        : `${languages[0]} +${languages.length - 1}`;
  const locationSummary =
    countries.length === 0
      ? "Worldwide"
      : countries.length === 1
        ? displayCountryName(countries[0] ?? "")
        : `${displayCountryName(countries[0] ?? "")} +${countries.length - 1}`;
  const onOpenChange = (next: boolean) => {
    openRef.current = next;
    if (next && variant === "tab") setNavAnchor(triggerRef.current?.closest("nav") ?? null);
    setOpen(next);
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        ref={triggerRef}
        aria-label='Settings'
        className={
          variant === "logo"
            ? "group grid size-12 shrink-0 place-items-center rounded-2xl border border-white/10 bg-logo-tile shadow-sm transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            : "grid size-12 place-items-center rounded-full text-muted-foreground transition hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-open:bg-scout-ink data-open:text-scout-paper"
        }>
        {variant === "logo" ? (
          <Logo className='size-7 transition-transform duration-300 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-6' />
        ) : (
          <SettingsIcon className='size-5' />
        )}
      </PopoverTrigger>
      <PopoverContent
        align={variant === "tab" ? "center" : "start"}
        side={variant === "tab" ? "top" : undefined}
        anchor={variant === "tab" ? navAnchor : undefined}
        className='max-h-[calc(100dvh-10rem)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto p-3 scrollbar-gutter-stable'>
        <div className='px-2 pt-1'>
          <PopoverTitle>Settings</PopoverTitle>
          <PopoverDescription>Radio data, filters, audio and style.</PopoverDescription>
        </div>

        <Accordion className='mt-1'>
          <SettingsSection value='data' title='Data'>
            <p className='pb-2 text-xs text-muted-foreground'>
              Saved stations, history, song history, listening stats, volume, votes, languages, quality, audio leveling
              and theme in one JSON file — move it between browser and APK.
            </p>
            <RadioDataSection />
          </SettingsSection>

          <SettingsSection
            value='languages'
            title={<span>Languages</span>}
            summary={languageSummary}
            summaryClassName='capitalize'>
            <p className='pb-2 text-xs text-muted-foreground'>
              Filter search results and charts to these languages. Empty means worldwide.
            </p>
            <div className='rounded-2xl border border-border bg-card p-3'>
              <LanguagePicker />
            </div>
          </SettingsSection>

          <SettingsSection value='location' title={<span>Location</span>} summary={locationSummary}>
            <p className='pb-2 text-xs text-muted-foreground'>
              Filter search results and charts to stations in these countries. Empty means worldwide.
            </p>
            <div className='rounded-2xl border border-border bg-card p-3'>
              <LocationPicker />
            </div>
          </SettingsSection>

          <SettingsSection
            value='quality'
            title={<span>Quality</span>}
            summary={qualityLabel(normalizeMinBitrate(quality))}
            summaryClassName='normal-case'>
            <p className='pb-2 text-xs text-muted-foreground'>
              Minimum stream bitrate for search results and charts. Saved stations always show.
            </p>
            <QualityPicker />
          </SettingsSection>

          <SettingsSection
            value='audio'
            title={<span>Audio</span>}
            summary={audioSummary}
            summaryClassName='normal-case'>
            <div className='rounded-2xl border border-border bg-card p-3'>
              <NormalizeSwitch />
            </div>
            {isNative() ? (
              <>
                <div className='mt-2 rounded-2xl border border-border bg-card p-3'>
                  <CarRefreshSwitch />
                </div>
                <div className='mt-2 rounded-2xl border border-border bg-card p-3'>
                  <AutoplaySwitch />
                </div>
                <div className='mt-2 rounded-2xl border border-border bg-card p-3'>
                  <SleepTimerPicker />
                </div>
              </>
            ) : (
              <>
                <div className='mt-2 rounded-2xl border border-border bg-card p-3'>
                  <TitlesSwitch />
                </div>
                {spectrumWide && (
                  <div className='mt-2 rounded-2xl border border-border bg-card p-3'>
                    <SpectrumSwitch />
                  </div>
                )}
                <div className='mt-2 rounded-2xl border border-border bg-card p-3'>
                  <SleepTimerPicker />
                </div>
              </>
            )}
          </SettingsSection>
        </Accordion>

        <section aria-labelledby='settings-style-heading' className='mt-1'>
          <h2 id='settings-style-heading' className='px-2 py-3 text-sm font-semibold'>
            Style
          </h2>
          <SegmentedControl
            label='Appearance'
            options={THEME_OPTIONS.map(({ id, label, Icon }) => ({
              id,
              label: (
                <>
                  <Icon className='size-4' aria-hidden='true' />
                  {label}
                </>
              ),
            }))}
            value={theme === "light" || theme === "dark" ? theme : "system"}
            onChange={(id) => {
              setTheme(id);
            }}
            optionClassName='min-h-11 flex-col gap-0.5'
          />
          <p className='px-2 pt-1.5 text-xs text-muted-foreground'>
            {theme === "system" ? `Following your device (currently ${resolvedTheme})` : `Locked to ${theme} mode`}
          </p>
          <fieldset className='m-0 min-w-0 border-0 p-0'>
            <legend className='sr-only'>Colour theme</legend>
            <div className='mt-3 grid grid-cols-5 gap-2 px-2'>
              {FLAVOR_OPTIONS.map((option) => {
                const active = flavor === option.id;
                return (
                  <button
                    key={option.id}
                    type='button'
                    aria-pressed={active}
                    aria-label={`${option.label} theme`}
                    title={option.label}
                    onClick={() => {
                      setFlavor(option.id);
                    }}
                    className={cn(
                      "flex min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-xl border px-1 py-2.5 transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                      active
                        ? "border-primary bg-muted/60"
                        : "border-border bg-card text-muted-foreground hover:text-foreground",
                    )}>
                    <span
                      aria-hidden='true'
                      className='size-6 shrink-0 rounded-full border border-border'
                      style={{ backgroundColor: option.dot }}
                    />
                    <span className='w-full truncate text-center text-[11px] font-medium'>{option.label}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        </section>

        <p className='px-2 pt-3 pb-1 text-center text-xs text-muted-foreground'>
          RadioScout{" "}
          <Link
            to='/legal/changelog'
            onClick={() => {
              onOpenChange(false);
            }}
            aria-label={`Changelog for version v${appVersion}`}
            className='inline-flex min-h-6 min-w-6 items-center justify-center underline underline-offset-4 hover:text-foreground'>
            v{appVersion}
          </Link>{" "}
          · Built By ❤️ Dan
        </p>
      </PopoverContent>
    </Popover>
  );
}
